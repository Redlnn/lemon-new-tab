import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig, type Plugin } from 'vite'

import {
  createPlatformDefine,
  createSharedResolveAlias,
  createSharedVitePlugins,
  minifyThemeInitCode,
  PROJECT_ROOT,
  sharedCssConfig,
  WEB_BUILD_TARGET,
} from './scripts/viteShared.ts'

const WEB_OUT_DIR = fileURLToPath(new URL('./.output/web', import.meta.url))
const WEB_ENTRY_HTML = fileURLToPath(new URL('./web/index.html', import.meta.url))
const WEB_SW_TEMPLATE = fileURLToPath(new URL('./web/sw.js', import.meta.url))
const EXTENSION_ONLY_PUBLIC_ICONS = [
  'icon-16.png',
  'icon-24.png',
  'icon-32.png',
  'icon-48.png',
  'icon-96.png',
  'icon-128.png',
  'icon-256.png',
  'icon-512.png',
] as const

interface WebStartupPreloadAssets {
  entryJs: string | null
  preloadJs: string[]
  preloadCss: string[]
  offlineLocaleJs: string[]
}

function renderWebServiceWorker(
  buildId: string,
  precacheRels: string[],
  allowedAssetRels: string[],
): string {
  const template = readFileSync(WEB_SW_TEMPLATE, 'utf8')
  const buildToken = "'__LEMON_SW_BUILD_ID__'"
  const precacheToken = "['__LEMON_SW_PRECACHE_RELS__']"
  const allowedAssetsToken = "['__LEMON_SW_ALLOWED_ASSET_RELS__']"
  if (
    !template.includes(buildToken) ||
    !template.includes(precacheToken) ||
    !template.includes(allowedAssetsToken)
  ) {
    throw new Error('web/sw.js is missing build placeholder tokens')
  }
  return template
    .replace(buildToken, JSON.stringify(buildId))
    .replace(precacheToken, JSON.stringify(precacheRels))
    .replace(allowedAssetsToken, JSON.stringify(allowedAssetRels))
}

function collectAllowedAssetRels(outDir: string): string[] {
  const result: string[] = []
  const excludedTopLevel = new Set(['index.html', 'sw.js', '_locales', 'web'])
  const walk = (dir: string, relPrefix: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!relPrefix && excludedTopLevel.has(entry.name)) continue
      const fullPath = path.join(dir, entry.name)
      const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        walk(fullPath, relPath)
      } else if (entry.isFile()) {
        result.push(`./${relPath}`)
      }
    }
  }
  walk(outDir, '')
  return result.sort()
}

function webEntryAndPublicPlugin(): Plugin {
  let outDir = WEB_OUT_DIR
  let devBase = '/'
  let assetHrefPrefix = './'
  let startupAssets: WebStartupPreloadAssets = {
    entryJs: null,
    preloadJs: [],
    preloadCss: [],
    offlineLocaleJs: [],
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
          facadeModuleId: string | null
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
          facadeModuleId: item.facadeModuleId,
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

      // 收集启动期按语言动态加载的 dayjs 与翻译分包（newtab/settings/faq/web）供 SW 预缓存，确保任意语言离线可完整启动。
      const offlineLocaleJs = new Set<string>()
      for (const chunk of chunks.values()) {
        const id = chunk.facadeModuleId?.replace(/\\/g, '/') ?? ''
        if (
          /\/dayjs\/esm\/locale\/[^/]+\.js$/.test(id) ||
          /\/locales\/[^/]+\/(?:newtab|settings|faq|web)\.json$/.test(id)
        ) {
          offlineLocaleJs.add(chunk.fileName)
          for (const dep of chunk.imports) {
            if (!visitedJs.has(dep)) offlineLocaleJs.add(dep)
          }
        }
      }

      startupAssets = {
        entryJs: entryFileName,
        preloadJs: [...visitedJs].filter((file) => file !== entryFileName).sort(),
        preloadCss: [...collectedCss].sort(),
        offlineLocaleJs: [...offlineLocaleJs].filter((file) => !visitedJs.has(file)).sort(),
      }
    },
    closeBundle() {
      const builtThemeInit = path.join(outDir, 'theme-init.js')
      if (existsSync(builtThemeInit)) {
        writeFileSync(
          builtThemeInit,
          minifyThemeInitCode(readFileSync(builtThemeInit, 'utf8')),
          'utf8',
        )
      }
      for (const iconFile of EXTENSION_ONLY_PUBLIC_ICONS) {
        rmSync(path.join(outDir, iconFile), { force: true })
      }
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
        rmSync(nestedDir, { recursive: true, force: true })
        rmSync(path.join(outDir, '_locales'), { recursive: true, force: true })

        const rootStaticPrecache = [
          './theme-init.js',
          './icon-64.png',
          './favicon.png',
          './note-icon.png',
        ].filter((rel) => existsSync(path.join(outDir, rel.slice(2))))
        const precacheRels = [
          './',
          ...rootStaticPrecache,
          ...(startupAssets.entryJs ? [`./${startupAssets.entryJs}`] : []),
          ...startupAssets.preloadJs.map((file) => `./${file}`),
          ...startupAssets.preloadCss.map((file) => `./${file}`),
          ...startupAssets.offlineLocaleJs.map((file) => `./${file}`),
        ]
        const allowedAssetRels = collectAllowedAssetRels(outDir)
        const buildHash = createHash('sha256')
          .update(html)
          .update('\n')
          .update(precacheRels.join('\n'))
          .update('\n')
          .update(allowedAssetRels.join('\n'))
        // 非内容哈希命名的根静态文件（如 theme-init.js）纳入 buildId 计算，避免仅修改此类文件时 SW 不更新。
        for (const rel of rootStaticPrecache) {
          buildHash
            .update('\n')
            .update(rel)
            .update('\n')
            .update(readFileSync(path.join(outDir, rel.slice(2))))
        }
        const buildId = buildHash.digest('hex').slice(0, 12)
        const buildMetaTag = `    <meta name="lemon-build-id" content="${buildId}" />`
        if (html.includes('</head>')) {
          html = html.replace(/\s*<\/head>/, `\n${buildMetaTag}\n  </head>`)
        }
        writeFileSync(path.join(outDir, 'index.html'), html, 'utf8')
        writeFileSync(
          path.join(outDir, 'sw.js'),
          renderWebServiceWorker(buildId, precacheRels, allowedAssetRels),
          'utf8',
        )
      } else {
        rmSync(path.join(outDir, '_locales'), { recursive: true, force: true })
      }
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
  plugins: [...createSharedVitePlugins({ dts: false, platform: 'web' }), webEntryAndPublicPlugin()],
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
