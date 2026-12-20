import { createHash } from 'node:crypto'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig, type Plugin } from 'vite'

import {
  createPlatformDefine,
  createSharedResolveAlias,
  createSharedVitePlugins,
  PROJECT_ROOT,
  sharedCssConfig,
  WEB_BUILD_TARGET,
} from './scripts/viteShared.ts'

const WEB_OUT_DIR = fileURLToPath(new URL('./.output/web', import.meta.url))
const WEB_ENTRY_HTML = fileURLToPath(new URL('./web/index.html', import.meta.url))

interface WebStartupPreloadAssets {
  entryJs: string | null
  preloadJs: string[]
  preloadCss: string[]
}

function createWebServiceWorkerSource(buildId: string, precacheRels: string[]): string {
  return `const BUILD_ID = ${JSON.stringify(buildId)}
const SHELL_URL_REL = './'
const PRECACHE_RELS = ${JSON.stringify(precacheRels)}
const MAX_RUNTIME_ENTRIES = 160

function getScopeUrl() {
  return new URL(self.registration.scope)
}

function getCachePrefix() {
  return \`lemon-web-\${encodeURIComponent(getScopeUrl().pathname)}-\`
}

function getCurrentCacheName() {
  return \`\${getCachePrefix()}\${BUILD_ID}\`
}

function resolveScopedUrl(rel) {
  return new URL(rel, self.registration.scope).href
}

function isSameScope(url) {
  const scope = getScopeUrl()
  return url.origin === scope.origin && url.pathname.startsWith(scope.pathname)
}

function isAppNavigation(url) {
  const scope = getScopeUrl()
  if (url.origin !== scope.origin) return false
  return url.pathname === scope.pathname || url.pathname === \`\${scope.pathname}index.html\`
}

function isHashedAsset(url) {
  const scope = getScopeUrl()
  return url.origin === scope.origin && url.pathname.startsWith(\`\${scope.pathname}assets/\`)
}

function isRootStaticFile(url) {
  const scope = getScopeUrl()
  if (url.origin !== scope.origin) return false
  const rel = url.pathname.slice(scope.pathname.length)
  if (!rel || rel.includes('/') || rel === 'sw.js') return false
  return /\\.(?:js|png|svg|ico|webp|avif|webmanifest)$/i.test(rel)
}

function isBaseCacheable(res) {
  return Boolean(res && res.ok && (res.type === 'basic' || res.type === 'default'))
}

function isCacheableHtmlResponse(res) {
  if (!isBaseCacheable(res)) return false
  const contentType = (res.headers.get('content-type') || '').toLowerCase()
  return contentType.includes('text/html')
}

function isCacheableStaticAssetResponse(res) {
  if (!isBaseCacheable(res)) return false
  const contentType = (res.headers.get('content-type') || '').toLowerCase()
  return !contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')
}

async function normalizeNavigationResponse(res) {
  if (!res.redirected) return res
  return new Response(await res.arrayBuffer(), {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers,
  })
}

async function trimCacheIfNeeded(cache) {
  const keys = await cache.keys()
  let remaining = keys.length
  if (remaining <= MAX_RUNTIME_ENTRIES) return
  const precacheSet = new Set(PRECACHE_RELS.map(resolveScopedUrl))
  for (const req of keys) {
    if (precacheSet.has(req.url)) continue
    if (await cache.delete(req)) {
      remaining -= 1
      if (remaining <= MAX_RUNTIME_ENTRIES) break
    }
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(getCurrentCacheName())
      const shellUrl = resolveScopedUrl(SHELL_URL_REL)
      const shellRes = await fetch(new Request(shellUrl, { cache: 'reload' }))
      if (!isCacheableHtmlResponse(shellRes)) {
        throw new Error(\`Failed to precache app shell: \${shellRes.status}\`)
      }
      await cache.put(shellUrl, await normalizeNavigationResponse(shellRes))

      await Promise.all(
        PRECACHE_RELS.filter((rel) => rel !== SHELL_URL_REL).map(async (rel) => {
          const url = resolveScopedUrl(rel)
          const req = rel.startsWith('./assets/') ? url : new Request(url, { cache: 'reload' })
          const res = await fetch(req)
          if (!isCacheableStaticAssetResponse(res)) {
            throw new Error(\`Failed to precache \${rel}: \${res.status}\`)
          }
          await cache.put(url, res)
        }),
      )
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cachePrefix = getCachePrefix()
      const currentCache = getCurrentCacheName()
      const keys = await caches.keys()
      const legacyCaches = keys.filter((k) => k.startsWith(cachePrefix) && k !== currentCache)
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      })
      // 存在已打开标签页时保留最近 1 个旧缓存，避免旧页按需懒加载旧哈希分包时 404。
      const keepNewestLegacy =
        windowClients.length > 0 ? legacyCaches[legacyCaches.length - 1] : null
      await Promise.all(
        legacyCaches.filter((k) => k !== keepNewestLegacy).map((k) => caches.delete(k)),
      )
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || request.headers.has('range')) return

  const url = new URL(request.url)
  if (!isSameScope(url)) return
  if (url.pathname === new URL('./sw.js', self.registration.scope).pathname) return

  const currentCacheName = getCurrentCacheName()

  if (request.mode === 'navigate' && isAppNavigation(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(currentCacheName)
        const shellUrl = resolveScopedUrl(SHELL_URL_REL)
        const cached = await cache.match(shellUrl)
        if (cached) return cached
        const res = await fetch(request)
        if (isCacheableHtmlResponse(res)) {
          const copy = res.clone()
          event.waitUntil(
            normalizeNavigationResponse(copy)
              .then((clean) => cache.put(shellUrl, clean))
              .catch(() => {}),
          )
        }
        return res
      })(),
    )
    return
  }

  if (isHashedAsset(url)) {
    event.respondWith(
      (async () => {
        const currentCache = await caches.open(currentCacheName)
        const cached = (await currentCache.match(request)) ?? (await caches.match(request))
        if (cached) return cached
        const res = await fetch(request)
        if (isCacheableStaticAssetResponse(res)) {
          const copy = res.clone()
          event.waitUntil(
            currentCache
              .put(request, copy)
              .then(() => trimCacheIfNeeded(currentCache))
              .catch(() => {}),
          )
        }
        return res
      })(),
    )
    return
  }

  if (isRootStaticFile(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(currentCacheName)
        const cached = await cache.match(request)
        if (cached) {
          event.waitUntil(
            fetch(request)
              .then((res) =>
                isCacheableStaticAssetResponse(res) ? cache.put(request, res) : undefined,
              )
              .catch(() => {}),
          )
          return cached
        }
        const res = await fetch(request)
        if (isCacheableStaticAssetResponse(res)) {
          event.waitUntil(cache.put(request, res.clone()).catch(() => {}))
        }
        return res
      })(),
    )
  }
})
`
}

function webEntryAndPublicPlugin(): Plugin {
  let outDir = WEB_OUT_DIR
  let devBase = '/'
  let assetHrefPrefix = './'
  let startupAssets: WebStartupPreloadAssets = {
    entryJs: null,
    preloadJs: [],
    preloadCss: [],
  }
  return {
    name: 'lemon-web-entry-and-public',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir)
      const rawBase = config.base || '/'
      if (rawBase === './' || rawBase === '.') {
        devBase = '/'
        assetHrefPrefix = './'
      } else if (/^https?:\/\//i.test(rawBase)) {
        const normalizedUrl = rawBase.endsWith('/') ? rawBase : `${rawBase}/`
        devBase = new URL(normalizedUrl).pathname
        assetHrefPrefix = normalizedUrl
      } else {
        const leading = rawBase.startsWith('/') ? rawBase : `/${rawBase}`
        devBase = leading.endsWith('/') ? leading : `${leading}/`
        assetHrefPrefix = devBase
      }
    },
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const rawUrl = req.url ?? '/'
        const queryIndex = rawUrl.indexOf('?')
        const pathname = queryIndex >= 0 ? rawUrl.slice(0, queryIndex) : rawUrl
        const search = queryIndex >= 0 ? rawUrl.slice(queryIndex) : ''
        const bareBase = devBase !== '/' ? devBase.slice(0, -1) : null
        if (
          pathname === '/' ||
          pathname === '/index.html' ||
          pathname === devBase ||
          pathname === `${devBase}index.html` ||
          (bareBase !== null && pathname === bareBase)
        ) {
          req.url = `${devBase}web/index.html${search}`
        }
        next()
      })
    },
    generateBundle(_options, bundle) {
      const chunks = new Map<
        string,
        {
          fileName: string
          isEntry: boolean
          imports: string[]
          dynamicImports: string[]
          importedCss: Set<string>
        }
      >()
      let entryFileName: string | null = null
      for (const item of Object.values(bundle)) {
        if (item.type !== 'chunk') continue
        const viteMeta = (item as { viteMetadata?: { importedCss?: Set<string> } }).viteMetadata
        chunks.set(item.fileName, {
          fileName: item.fileName,
          isEntry: item.isEntry,
          imports: item.imports,
          dynamicImports: item.dynamicImports,
          importedCss: new Set(viteMeta?.importedCss ?? []),
        })
        if (item.isEntry) entryFileName = item.fileName
      }
      if (!entryFileName) return

      const entryChunk = chunks.get(entryFileName)
      if (!entryChunk) return

      const visitedJs = new Set<string>()
      const collectedCss = new Set<string>()
      const walkStatic = (fileName: string) => {
        if (visitedJs.has(fileName)) return
        const chunk = chunks.get(fileName)
        if (!chunk) return
        visitedJs.add(fileName)
        for (const css of chunk.importedCss) collectedCss.add(css)
        for (const dep of chunk.imports) walkStatic(dep)
      }

      // init.ts 顶层并行拉取的所有启动依赖都属于首屏关键路径，收集其静态传递依赖用于预加载与预缓存。
      walkStatic(entryChunk.fileName)
      for (const startupDynamicDep of entryChunk.dynamicImports) {
        walkStatic(startupDynamicDep)
      }

      startupAssets = {
        entryJs: entryFileName,
        preloadJs: [...visitedJs].filter((file) => file !== entryFileName).sort(),
        preloadCss: [...collectedCss].sort(),
      }
    },
    closeBundle() {
      const nestedDir = path.join(outDir, 'web')
      const nestedHtml = path.join(nestedDir, 'index.html')
      if (existsSync(nestedHtml)) {
        let html = readFileSync(nestedHtml, 'utf8').replace(/\b(src|href)="\.\.\//g, '$1="./')
        const preloadTags = [
          ...startupAssets.preloadCss.map((file) => {
            const href = `${assetHrefPrefix}${file}`
            return {
              href,
              tag: `    <link rel="preload" as="style" crossorigin href="${href}" />`,
            }
          }),
          ...startupAssets.preloadJs.map((file) => {
            const href = `${assetHrefPrefix}${file}`
            return {
              href,
              tag: `    <link rel="modulepreload" crossorigin href="${href}" />`,
            }
          }),
        ]
          .filter(({ href }) => !html.includes(`href="${href}"`))
          .map(({ tag }) => tag)
        if (preloadTags.length > 0 && html.includes('</head>')) {
          html = html.replace(/\s*<\/head>/, `\n${preloadTags.join('\n')}\n  </head>`)
        }
        writeFileSync(path.join(outDir, 'index.html'), html, 'utf8')
        rmSync(nestedDir, { recursive: true, force: true })

        const precacheRels = [
          './',
          './theme-init.js',
          './icon-64.png',
          ...(startupAssets.entryJs ? [`./${startupAssets.entryJs}`] : []),
          ...startupAssets.preloadJs.map((file) => `./${file}`),
          ...startupAssets.preloadCss.map((file) => `./${file}`),
        ]
        const buildId = createHash('sha256')
          .update(html)
          .update('\n')
          .update(precacheRels.join('\n'))
          .digest('hex')
          .slice(0, 12)
        writeFileSync(
          path.join(outDir, 'sw.js'),
          createWebServiceWorkerSource(buildId, precacheRels),
          'utf8',
        )
      }
      rmSync(path.join(outDir, '_locales'), { recursive: true, force: true })
    },
  }
}

export default defineConfig({
  root: PROJECT_ROOT,
  base: process.env.VITE_BASE ?? './',
  publicDir: fileURLToPath(new URL('./public', import.meta.url)),
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
  plugins: [...createSharedVitePlugins({ dts: false }), webEntryAndPublicPlugin()],
  define: createPlatformDefine('web'),
  build: {
    outDir: WEB_OUT_DIR,
    emptyOutDir: true,
    target: WEB_BUILD_TARGET,
    sourcemap: false,
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      input: {
        index: WEB_ENTRY_HTML,
      },
    },
  },
  resolve: {
    alias: createSharedResolveAlias('web'),
  },
  css: sharedCssConfig,
})
