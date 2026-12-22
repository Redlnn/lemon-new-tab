const BUILD_ID = '__LEMON_SW_BUILD_ID__'
const SHELL_URL_REL = './'
const PRECACHE_RELS = ['__LEMON_SW_PRECACHE_RELS__']
const MAX_RUNTIME_ENTRIES = 160
const NAVIGATION_TIMEOUT_MS = 3000

const sw = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self))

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

/** @param {URL} url */
function isHashedAsset(url) {
  const scope = getScopeUrl()
  return url.origin === scope.origin && url.pathname.startsWith(`${scope.pathname}assets/`)
}

/** @param {URL} url */
function isRootStaticFile(url) {
  const scope = getScopeUrl()
  if (url.origin !== scope.origin) return false
  const rel = url.pathname.slice(scope.pathname.length)
  if (!rel || rel.includes('/') || rel === 'sw.js') return false
  return /\.(?:js|png|svg|ico|webp|avif|webmanifest)$/i.test(rel)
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
  if (!isBaseCacheable(res)) return false
  const contentType = (res.headers.get('content-type') || '').toLowerCase()
  return !contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')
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

/** @param {Cache} cache */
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

sw.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(getCurrentCacheName())
      const shellUrl = resolveScopedUrl(SHELL_URL_REL)
      const shellRes = await fetch(new Request(shellUrl, { cache: 'reload' }))
      if (!isCacheableHtmlResponse(shellRes)) {
        throw new Error(`Failed to precache app shell: ${shellRes.status}`)
      }
      await cache.put(shellUrl, await normalizeNavigationResponse(shellRes))

      await Promise.all(
        PRECACHE_RELS.filter((rel) => rel !== SHELL_URL_REL).map(async (rel) => {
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
      // 存在已打开标签页时保留最近 1 个旧缓存，避免旧页按需懒加载旧哈希分包时 404。
      const keepNewestLegacy =
        windowClients.length > 0 ? legacyCaches[legacyCaches.length - 1] : null
      await Promise.all(
        legacyCaches.filter((k) => k !== keepNewestLegacy).map((k) => caches.delete(k)),
      )
    })(),
  )
})

sw.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || request.headers.has('range')) return

  const url = new URL(request.url)
  if (!isSameScope(url)) return
  if (url.pathname === new URL('./sw.js', sw.registration.scope).pathname) return

  const currentCacheName = getCurrentCacheName()

  if (request.mode === 'navigate' && isAppNavigation(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(currentCacheName)
        const shellUrl = resolveScopedUrl(SHELL_URL_REL)
        const cached = (await cache.match(shellUrl)) ?? (await caches.match(shellUrl))

        const networkTask = (async () => {
          const res = await fetch(shellUrl, { cache: 'no-cache' })
          if (!isCacheableHtmlResponse(res)) return null
          const clean = await normalizeNavigationResponse(res)
          await cache.put(shellUrl, clean.clone()).catch(() => {})
          return clean
        })().catch(() => null)

        if (!cached) {
          const fresh = await networkTask
          return fresh ?? fetch(request)
        }

        let timeoutId
        const fresh = await Promise.race([
          networkTask,
          new Promise((resolve) => {
            timeoutId = setTimeout(() => resolve(null), NAVIGATION_TIMEOUT_MS)
          }),
        ])
        clearTimeout(timeoutId)
        if (fresh) return fresh
        event.waitUntil(networkTask)
        return cached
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
            fetch(new Request(request, { cache: 'no-cache' }))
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
