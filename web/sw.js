const BUILD_ID = '__LEMON_SW_BUILD_ID__'
const SHELL_URL_REL = './'
const PRECACHE_RELS = ['__LEMON_SW_PRECACHE_RELS__']
/** @type {Record<string, string[]>} */
const LOCALE_PRECACHE_MAP = { __LEMON_SW_LOCALE_PRECACHE_MAP__: [] }
const ALLOWED_ASSET_RELS = ['__LEMON_SW_ALLOWED_ASSET_RELS__']
const MAX_RUNTIME_ENTRIES = 220

const sw = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self))

/** @type {Set<string> | null} */
let cachedAllowedAssetUrls = null

function getScopeUrl() {
  return new URL(sw.registration.scope)
}

function getCachePrefix() {
  return `lemon-web-${encodeURIComponent(getScopeUrl().pathname)}-`
}

function getCurrentCacheName() {
  return `${getCachePrefix()}${BUILD_ID}`
}

/** @param {string} rel */
function resolveScopedUrl(rel) {
  return new URL(rel, sw.registration.scope).href
}

function getAllowedAssetUrls() {
  if (!cachedAllowedAssetUrls) {
    cachedAllowedAssetUrls = new Set(ALLOWED_ASSET_RELS.map(resolveScopedUrl))
  }
  return cachedAllowedAssetUrls
}

/** @param {URL} url */
function isSameScope(url) {
  const scope = getScopeUrl()
  return url.origin === scope.origin && url.pathname.startsWith(scope.pathname)
}

/** @param {URL} url */
function isAppNavigation(url) {
  const scope = getScopeUrl()
  if (url.origin !== scope.origin) return false
  return url.pathname === scope.pathname || url.pathname === `${scope.pathname}index.html`
}

/** @param {Response} res */
function isNoStoreResponse(res) {
  const cacheControl = (res.headers.get('cache-control') || '').toLowerCase()
  return /\bno-store\b/.test(cacheControl)
}

/** @param {Response} res */
function isBaseCacheable(res) {
  return Boolean(res && res.ok && (res.type === 'basic' || res.type === 'default'))
}

/** @param {Response} res */
function isCacheableHtmlResponse(res) {
  if (!isBaseCacheable(res)) return false
  const contentType = (res.headers.get('content-type') || '').toLowerCase()
  return contentType.includes('text/html')
}

/** @param {Response} res */
function isCacheableStaticAssetResponse(res) {
  if (!isBaseCacheable(res) || isNoStoreResponse(res)) return false
  const contentType = (res.headers.get('content-type') || '').toLowerCase()
  return !contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')
}

/** @param {Response} res */
async function matchesCurrentBuildHtml(res) {
  try {
    const html = await res.clone().text()
    return html.includes(`<meta name="lemon-build-id" content="${BUILD_ID}"`)
  } catch {
    return false
  }
}

/** @param {Response} res */
async function normalizeNavigationResponse(res) {
  if (!res.redirected) return res
  return new Response(await res.arrayBuffer(), {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers,
  })
}

/** @param {string} raw */
function resolveLocaleBucket(raw) {
  const normalized = raw.toLowerCase().replace(/_/g, '-')
  if (LOCALE_PRECACHE_MAP[normalized]) return normalized
  if (normalized === 'zh-mo') return 'zh-hk'
  if (normalized === 'zh' || normalized === 'zh-sg' || normalized.startsWith('zh-hans')) {
    return 'zh-cn'
  }
  if (normalized.startsWith('zh-hant')) return 'zh-tw'
  if (normalized.startsWith('ja')) return 'ja'
  if (normalized === 'tr' || normalized.startsWith('tr-')) return 'tr-tr'
  const base = normalized.split('-')[0]
  if (base && LOCALE_PRECACHE_MAP[base]) return base
  return null
}

function getInstallLocaleRels() {
  const langs =
    Array.isArray(sw.navigator?.languages) && sw.navigator.languages.length > 0
      ? sw.navigator.languages
      : sw.navigator?.language
        ? [sw.navigator.language]
        : ['en']
  for (const lang of langs) {
    const bucket = resolveLocaleBucket(lang)
    if (bucket && LOCALE_PRECACHE_MAP[bucket]) return LOCALE_PRECACHE_MAP[bucket]
  }
  return LOCALE_PRECACHE_MAP.en || []
}

function getInstallPrecacheRels() {
  return [...new Set([...PRECACHE_RELS, ...getInstallLocaleRels()])]
}

/** @param {Cache} cache */
async function trimCacheIfNeeded(cache) {
  const keys = await cache.keys()
  let remaining = keys.length
  if (remaining <= MAX_RUNTIME_ENTRIES) return
  const precacheSet = new Set(getInstallPrecacheRels().map(resolveScopedUrl))
  for (const req of keys) {
    if (precacheSet.has(req.url)) continue
    if (await cache.delete(req)) {
      remaining -= 1
      if (remaining <= MAX_RUNTIME_ENTRIES) break
    }
  }
}

sw.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(getCurrentCacheName())
      const shellUrl = resolveScopedUrl(SHELL_URL_REL)
      const shellRes = await fetch(new Request(shellUrl, { cache: 'reload' }))
      if (!isCacheableHtmlResponse(shellRes)) {
        throw new Error(`Failed to precache app shell: ${shellRes.status}`)
      }
      if (!(await matchesCurrentBuildHtml(shellRes))) {
        throw new Error(`App shell build mismatch for ${BUILD_ID}`)
      }
      await cache.put(shellUrl, await normalizeNavigationResponse(shellRes))

      const installRels = getInstallPrecacheRels()
      await Promise.all(
        installRels
          .filter((rel) => rel !== SHELL_URL_REL)
          .map(async (rel) => {
            const url = resolveScopedUrl(rel)
            const req = rel.startsWith('./assets/') ? url : new Request(url, { cache: 'reload' })
            const res = await fetch(req)
            if (!isCacheableStaticAssetResponse(res)) {
              throw new Error(`Failed to precache ${rel}: ${res.status}`)
            }
            await cache.put(url, res)
          }),
      )
      await sw.skipWaiting()
    })(),
  )
})

sw.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cachePrefix = getCachePrefix()
      const currentCache = getCurrentCacheName()
      const keys = await caches.keys()
      const legacyCaches = keys.filter((k) => k.startsWith(cachePrefix) && k !== currentCache)
      const windowClients = await sw.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      })
      // 存在已打开标签页时保留最近 1 个旧缓存，避免旧页按需加载已缓存旧分包时失效。
      const keepNewestLegacy =
        windowClients.length > 0 ? legacyCaches[legacyCaches.length - 1] : null
      await Promise.all(
        legacyCaches.filter((k) => k !== keepNewestLegacy).map((k) => caches.delete(k)),
      )
      // 仅在存在旧缓存（即版本升级而非首次安装）时通知已打开的窗口：新版已就绪。
      if (legacyCaches.length > 0) {
        for (const client of windowClients) {
          client.postMessage({ type: 'lemon-sw-updated', buildId: BUILD_ID })
        }
      }
    })(),
  )
})

sw.addEventListener('message', (event) => {
  if (event.data?.type === 'lemon-sw-query-build-id' && event.source) {
    event.source.postMessage({ type: 'lemon-sw-build-id', buildId: BUILD_ID })
  }
})

sw.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || request.headers.has('range')) return

  const url = new URL(request.url)
  if (!isSameScope(url)) return
  if (url.pathname === new URL('./sw.js', sw.registration.scope).pathname) return

  const currentCacheName = getCurrentCacheName()

  // Cache-First 导航：离线秒开；新版本由后台 SW install 原子切换，不覆写旧入口。
  if (request.mode === 'navigate' && isAppNavigation(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(currentCacheName)
        const shellUrl = resolveScopedUrl(SHELL_URL_REL)
        const cached = await cache.match(shellUrl)
        if (cached) return cached

        const res = await fetch(shellUrl, { cache: 'no-cache' })
        if (!isCacheableHtmlResponse(res)) return res
        const clean = await normalizeNavigationResponse(res)
        if (await matchesCurrentBuildHtml(clean)) {
          event.waitUntil(cache.put(shellUrl, clean.clone()).catch(() => {}))
        }
        return clean
      })(),
    )
    return
  }

  // 仅缓存当前构建产物白名单内的静态资源，同源其他路径或用户自定义资源一律透传网络。
  if (getAllowedAssetUrls().has(url.href)) {
    event.respondWith(
      (async () => {
        const currentCache = await caches.open(currentCacheName)
        const cached = await currentCache.match(request)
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
  }
})
