// Bing 图片每日一更接口代理，提供跨域访问和缓存功能
// 用于 Cloudflare Workers，配合 Lemon New Tab 网页版（https://online.lemon.redlnn.top）使用
// 可通过环境变量 ALLOWED_ORIGINS（逗号分隔，或设为 *）覆盖默认允许来源

/**
 * @typedef {{ country?: string }} CloudflareIncomingProperties
 * @typedef {Request & { cf?: CloudflareIncomingProperties }} CloudflareRequest
 * @typedef {{ ALLOWED_ORIGINS?: string }} WorkerEnv
 * @typedef {{ waitUntil(promise: Promise<unknown>): void }} WorkerExecutionContext
 * @typedef {CacheStorage & { default: Cache }} CloudflareCacheStorage
 * @typedef {RequestInit & {
 *   cf?: {
 *     cacheEverything?: boolean
 *     cacheTtl?: number
 *     cacheTtlByStatus?: Record<string, number>
 *   }
 * }} CloudflareRequestInit
 * @typedef {{
 *   startdate?: unknown
 *   fullstartdate?: unknown
 *   enddate?: unknown
 *   url?: unknown
 *   urlbase?: unknown
 *   copyright?: unknown
 *   copyrightlink?: unknown
 *   title?: unknown
 * }} RawBingImage
 * @typedef {{ images?: unknown }} RawBingResponse
 */

const CACHE_TTL_SECONDS = 1800 // 30 分钟；必应每日一更，配合前端 30 分钟冷却已足够
const DEFAULT_MARKET = 'en-US'
const DEFAULT_ALLOWED_ORIGINS = ['https://online.lemon.redlnn.top']

const ALLOWED_PATHS = new Set(['/', '/bing', '/api/bing', '/HPImageArchive.aspx'])

// 收敛到必应真正提供本地化标题与壁纸的 11 个市场，避免落入标题固定为 "Info" 的 ROW 兜底区
const MARKET_ALIASES = new Map([
  ['zh-cn', 'zh-CN'],
  ['zh-tw', 'zh-CN'],
  ['zh-hk', 'zh-CN'],
  ['zh-mo', 'zh-CN'],
  ['zh-sg', 'zh-CN'],
  ['zh-hans', 'zh-CN'],
  ['zh-hant', 'zh-CN'],
  ['zh', 'zh-CN'],
  ['en-us', 'en-US'],
  ['en-gb', 'en-GB'],
  ['en-ca', 'en-CA'],
  ['en-in', 'en-IN'],
  ['en-au', 'en-US'],
  ['en-nz', 'en-US'],
  ['en', 'en-US'],
  ['ja-jp', 'ja-JP'],
  ['ja', 'ja-JP'],
  ['de-de', 'de-DE'],
  ['de-at', 'de-DE'],
  ['de-ch', 'de-DE'],
  ['de', 'de-DE'],
  ['fr-fr', 'fr-FR'],
  ['fr-ca', 'fr-FR'],
  ['fr-be', 'fr-FR'],
  ['fr-ch', 'fr-FR'],
  ['fr', 'fr-FR'],
  ['it-it', 'it-IT'],
  ['it-ch', 'it-IT'],
  ['it', 'it-IT'],
  ['es-es', 'es-ES'],
  ['es-mx', 'es-ES'],
  ['es-419', 'es-ES'],
  ['es', 'es-ES'],
  ['pt-br', 'pt-BR'],
  ['pt-pt', 'pt-BR'],
  ['pt', 'pt-BR'],
])

const COUNTRY_TO_MARKET = new Map([
  ['CN', 'zh-CN'],
  ['TW', 'zh-CN'],
  ['HK', 'zh-CN'],
  ['MO', 'zh-CN'],
  ['SG', 'zh-CN'],
  ['US', 'en-US'],
  ['GB', 'en-GB'],
  ['CA', 'en-CA'],
  ['IN', 'en-IN'],
  ['JP', 'ja-JP'],
  ['DE', 'de-DE'],
  ['AT', 'de-DE'],
  ['CH', 'de-DE'],
  ['FR', 'fr-FR'],
  ['BE', 'fr-FR'],
  ['IT', 'it-IT'],
  ['ES', 'es-ES'],
  ['BR', 'pt-BR'],
])

/**
 * @param {string | null} value
 * @param {number} min
 * @param {number} max
 * @param {number} fallback
 */
function parseIntInRange(value, min, max, fallback) {
  if (value === null || !/^\d+$/.test(value)) return fallback
  const parsed = Number(value)
  return parsed >= min && parsed <= max ? parsed : fallback
}

/**
 * @param {string | null} mktParam
 * @param {string | undefined} cfCountry
 * @returns {{ mkt: string, explicit: boolean }}
 */
function resolveMarket(mktParam, cfCountry) {
  const trimmed = mktParam?.trim()
  if (trimmed) {
    const normalized = trimmed.replaceAll('_', '-').toLowerCase()
    const exact = MARKET_ALIASES.get(normalized)
    if (exact) return { mkt: exact, explicit: true }

    const primaryLang = normalized.split('-')[0]
    const byLang = primaryLang ? MARKET_ALIASES.get(primaryLang) : undefined
    return { mkt: byLang ?? DEFAULT_MARKET, explicit: true }
  }

  const fromCountry = cfCountry ? COUNTRY_TO_MARKET.get(cfCountry.toUpperCase()) : undefined
  return { mkt: fromCountry ?? DEFAULT_MARKET, explicit: false }
}

/**
 * @param {Request} request
 * @param {WorkerEnv | undefined} env
 * @returns {{ allowed: boolean, headers: Record<string, string> }}
 */
function resolveCors(request, env) {
  const origin = request.headers.get('Origin')
  const rawAllowed = typeof env?.ALLOWED_ORIGINS === 'string' ? env.ALLOWED_ORIGINS.trim() : ''
  const allowList = rawAllowed
    ? rawAllowed
        .split(',')
        .map((item) => item.trim().replace(/\/+$/, ''))
        .filter(Boolean)
    : DEFAULT_ALLOWED_ORIGINS

  if (allowList.includes('*')) {
    return { allowed: true, headers: { 'Access-Control-Allow-Origin': '*' } }
  }

  // 直接浏览器访问/curl 测试不带 Origin，放行但不下发 ACAO
  if (!origin) {
    return { allowed: true, headers: { Vary: 'Origin' } }
  }

  if (allowList.includes(origin)) {
    return {
      allowed: true,
      headers: {
        'Access-Control-Allow-Origin': origin,
        Vary: 'Origin',
      },
    }
  }

  return { allowed: false, headers: { Vary: 'Origin' } }
}

/**
 * @param {unknown} value
 */
function sanitizeCopyrightLink(value) {
  if (typeof value !== 'string' || !value) return ''
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : ''
  } catch {
    return ''
  }
}

/**
 * @param {string | null} body
 * @param {number} status
 * @param {Record<string, string>} [extraHeaders]
 * @param {boolean} [isHead]
 */
function buildJsonResponse(body, status, extraHeaders = {}, isHead = false) {
  return new Response(isHead ? null : body, {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  })
}

export default {
  /**
   * @param {CloudflareRequest} request
   * @param {WorkerEnv} env
   * @param {WorkerExecutionContext} ctx
   */
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname
    if (!ALLOWED_PATHS.has(pathname)) {
      return buildJsonResponse(JSON.stringify({ error: 'Not Found' }), 404, {
        'Cache-Control': 'no-store',
      })
    }

    const cors = resolveCors(request, env)

    if (request.method === 'OPTIONS') {
      if (!cors.allowed) {
        return new Response(null, { status: 403, headers: cors.headers })
      }
      return new Response(null, {
        status: 204,
        headers: {
          ...cors.headers,
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
        },
      })
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return buildJsonResponse(JSON.stringify({ error: 'Method Not Allowed' }), 405, {
        Allow: 'GET, HEAD, OPTIONS',
        'Cache-Control': 'no-store',
        ...cors.headers,
      })
    }

    if (!cors.allowed) {
      return buildJsonResponse(JSON.stringify({ error: 'Origin Not Allowed' }), 403, {
        'Cache-Control': 'no-store',
        ...cors.headers,
      })
    }

    const isHead = request.method === 'HEAD'
    const idx = parseIntInRange(url.searchParams.get('idx'), 0, 7, 0)
    const n = parseIntInRange(url.searchParams.get('n'), 1, 8, 1)
    const { mkt, explicit } = resolveMarket(url.searchParams.get('mkt'), request.cf?.country)

    // 显式指定 mkt 允许共享缓存；按访客 IP 推断地区时响应头标记 private，避免中间代理跨区串缓存
    const clientCacheControl = explicit
      ? `public, max-age=${CACHE_TTL_SECONDS}, s-maxage=${CACHE_TTL_SECONDS}`
      : `private, max-age=${CACHE_TTL_SECONDS}`

    const cache = /** @type {CloudflareCacheStorage} */ (caches).default
    const cacheKeyUrl = new URL('/__bing_cache__', url.origin)
    cacheKeyUrl.searchParams.set('mkt', mkt)
    cacheKeyUrl.searchParams.set('idx', String(idx))
    cacheKeyUrl.searchParams.set('n', String(n))
    const cacheKey = new Request(cacheKeyUrl.toString(), { method: 'GET' })

    const cached = await cache.match(cacheKey)
    if (cached) {
      const body = isHead ? null : await cached.text()
      if (isHead && cached.body) ctx.waitUntil(cached.body.cancel().catch(() => {}))
      return buildJsonResponse(
        body,
        200,
        {
          ...cors.headers,
          'Cache-Control': clientCacheControl,
          'X-Bing-Market': mkt,
          'X-Cache': 'HIT',
        },
        isHead,
      )
    }

    const upstreamUrl = new URL('https://www.bing.com/HPImageArchive.aspx')
    upstreamUrl.searchParams.set('format', 'js')
    upstreamUrl.searchParams.set('idx', String(idx))
    upstreamUrl.searchParams.set('n', String(n))
    upstreamUrl.searchParams.set('mkt', mkt)

    /** @type {Response} */
    let upstreamResp
    try {
      /** @type {CloudflareRequestInit} */
      const fetchInit = {
        headers: {
          Accept: 'application/json',
          'Accept-Language': `${mkt},${mkt.split('-')[0]};q=0.9`,
          'User-Agent': 'Mozilla/5.0 (compatible; LemonNewTabBingProxy/1.0)',
        },
        signal: AbortSignal.timeout(8000),
        cf: {
          cacheEverything: true,
          cacheTtlByStatus: { '200-299': CACHE_TTL_SECONDS, '400-599': 0 },
        },
      }
      upstreamResp = await fetch(upstreamUrl.toString(), fetchInit)
    } catch {
      return buildJsonResponse(
        JSON.stringify({ error: 'Failed to reach Bing upstream' }),
        502,
        { ...cors.headers, 'Cache-Control': 'no-store' },
        isHead,
      )
    }

    if (!upstreamResp.ok) {
      if (upstreamResp.body) ctx.waitUntil(upstreamResp.body.cancel().catch(() => {}))
      return buildJsonResponse(
        JSON.stringify({ error: `Bing upstream returned HTTP ${upstreamResp.status}` }),
        502,
        { ...cors.headers, 'Cache-Control': 'no-store' },
        isHead,
      )
    }

    /** @type {RawBingResponse} */
    let raw
    try {
      raw = /** @type {RawBingResponse} */ (await upstreamResp.json())
    } catch {
      return buildJsonResponse(
        JSON.stringify({ error: 'Invalid JSON from Bing upstream' }),
        502,
        { ...cors.headers, 'Cache-Control': 'no-store' },
        isHead,
      )
    }

    const rawImages = Array.isArray(raw?.images) ? /** @type {RawBingImage[]} */ (raw.images) : []
    const images = rawImages
      .filter(
        (img) =>
          Boolean(img) &&
          typeof img.urlbase === 'string' &&
          img.urlbase.startsWith('/th?') &&
          typeof img.url === 'string' &&
          img.url.startsWith('/th?'),
      )
      .map((img) => ({
        startdate: typeof img.startdate === 'string' ? img.startdate : '',
        fullstartdate: typeof img.fullstartdate === 'string' ? img.fullstartdate : '',
        enddate: typeof img.enddate === 'string' ? img.enddate : '',
        url: /** @type {string} */ (img.url),
        urlbase: /** @type {string} */ (img.urlbase),
        copyright: typeof img.copyright === 'string' ? img.copyright : '',
        copyrightlink: sanitizeCopyrightLink(img.copyrightlink),
        title: typeof img.title === 'string' ? img.title : '',
      }))

    if (images.length === 0) {
      return buildJsonResponse(
        JSON.stringify({ error: 'Bing upstream returned no valid images' }),
        502,
        { ...cors.headers, 'Cache-Control': 'no-store' },
        isHead,
      )
    }

    const payload = JSON.stringify({ images })

    // 存入边缘缓存的副本不带具体 Origin，避免不同来源串头
    const cacheResponse = new Response(payload, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': `public, max-age=${CACHE_TTL_SECONDS}`,
      },
    })
    ctx.waitUntil(cache.put(cacheKey, cacheResponse).catch(() => {}))

    return buildJsonResponse(
      payload,
      200,
      {
        ...cors.headers,
        'Cache-Control': clientCacheControl,
        'X-Bing-Market': mkt,
        'X-Cache': 'MISS',
      },
      isHead,
    )
  },
}
