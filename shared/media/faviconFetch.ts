// shared/media/faviconFetch.ts
import { browser, storage } from '#imports'

import { IS_CHROMIUM } from '@/shared/env'
import { createSerialQueue } from '@/shared/serialQueue'

import { getBuiltinFavicon } from './builtinFavicons'
import {
  clearFaviconCacheEntries,
  FAVICON_CACHE_TTL,
  getAllFaviconCacheEntries,
  getFaviconCacheEntry,
  pruneFaviconCacheEntries,
  setFaviconCacheEntries,
  setFaviconCacheEntry,
  type FaviconCacheEntry,
} from './faviconCache'
import { createFaviconRequests } from './faviconRequests'

// ---------------------------------------------------------------------------
// 图标缓存总开关（由设置控制，默认关闭）
// ---------------------------------------------------------------------------
let _cacheEnabled = false
let cacheGeneration = 0
let cleanupTimer: ReturnType<typeof setTimeout> | null = null
const queueL2Mutation = createSerialQueue()
let faviconHydrationTask: Promise<unknown> | null = null
let lastCleanupAt = 0
const PERSISTENT_CLEANUP_INTERVAL = 10_000

function cancelScheduledCleanup(): void {
  if (cleanupTimer) clearTimeout(cleanupTimer)
  cleanupTimer = null
}

function schedulePersistentCleanup(generation: number): void {
  if (cleanupTimer) return
  cleanupTimer = setTimeout(
    () => {
      cleanupTimer = null
      void queueL2Mutation(async () => {
        if (!_cacheEnabled || generation !== cacheGeneration) return
        await pruneFaviconCacheEntries()
        lastCleanupAt = Date.now()
      })
    },
    Math.max(250, PERSISTENT_CLEANUP_INTERVAL - (Date.now() - lastCleanupAt)),
  )
}

async function persistL1Cache(generation: number): Promise<void> {
  const entries = [...l1Cache.entries()]
  if (!entries.length) return
  await queueL2Mutation(async () => {
    if (!_cacheEnabled || generation !== cacheGeneration) return
    await setFaviconCacheEntries(entries)
  })
  if (_cacheEnabled && generation === cacheGeneration) schedulePersistentCleanup(generation)
}

/** 由 newtab main.ts 在设置加载后调用以初始化缓存行为，并在设置变更时再次调用。 */
export function setFaviconCacheEnabled(enabled: boolean): void {
  if (_cacheEnabled === enabled) return
  _cacheEnabled = enabled
  cacheGeneration += 1
  cancelScheduledCleanup()
  if (enabled) void persistL1Cache(cacheGeneration)
}

/**
 * 在 UI 挂载前将持久缓存一次性提升到 L1，避免每个图标分别等待 IndexedDB 后逐个出现。
 * 读取期间若缓存开关或 generation 变化，则直接丢弃本次结果。
 */
export async function hydrateFaviconCache(enabled: boolean): Promise<void> {
  setFaviconCacheEnabled(enabled)
  if (!enabled) return

  const generationAtStart = cacheGeneration
  const entriesTask = getAllFaviconCacheEntries()
  faviconHydrationTask = entriesTask
  try {
    const entries = await entriesTask
    if (!_cacheEnabled || generationAtStart !== cacheGeneration) return
    lastCleanupAt = Date.now()

    entries.sort((a, b) => a[1].fetchedAt - b[1].fetchedAt)
    for (const [origin, entry] of entries) l1Set(origin, entry)
  } finally {
    if (faviconHydrationTask === entriesTask) faviconHydrationTask = null
  }
}

/** 清空 favicon 的内存缓存与持久化缓存。 */
export async function clearFaviconCache(): Promise<void> {
  cacheGeneration += 1
  cancelScheduledCleanup()
  lastCleanupAt = 0
  pendingFetches.clear()
  l1Cache.clear()
  await queueL2Mutation(clearFaviconCacheEntries)
}

// ---------------------------------------------------------------------------
// L1 内存缓存（会话生命周期），带简单 LRU 驱逐策略
// ---------------------------------------------------------------------------
const L1_MAX_SIZE = 200
const l1Cache = new Map<string, FaviconCacheEntry>()

// 去重：防止对同一 origin 发起多个并发请求
const pendingFetches = new Map<string, Promise<string | null>>()
const requestOriginProbe = createFaviconRequests<string | null>(5000)

function probeOrigin(origin: string, generation: number, strategy: 'direct' | 'image') {
  return requestOriginProbe(`${generation}:${strategy}:${origin}`, (signal) =>
    strategy === 'direct'
      ? fetchViaDirectUrls(origin, signal)
      : probeViaImageElement(origin, signal),
  )
}

let activeFetches = 0
const fetchWaiters = new Set<() => void>()

/** 限制完整站点探测任务；站点内部的候选优先级和并行策略保持不变。 */
async function withFetchSlot<T>(task: () => Promise<T>): Promise<T> {
  if (activeFetches >= 4) await new Promise<void>((resolve) => fetchWaiters.add(resolve))
  else activeFetches++
  try {
    return await task()
  } finally {
    const next = fetchWaiters.values().next().value
    if (next) {
      fetchWaiters.delete(next)
      next()
    } else activeFetches--
  }
}

// 同一浏览器会话内已确认无图标的站点直接回落，避免重复探测。
const FAVICON_FAILURE_CACHE_MAX_ENTRIES = 200
const faviconFailureStorage = storage.defineItem<string[]>('session:faviconFetchFailures', {
  fallback: [],
})
const failedFaviconKeys = new Set<string>()
let faviconFailureHydrationTask: Promise<void> | null = null
const queueFaviconFailureWrite = createSerialQueue()

// ---------------------------------------------------------------------------
// 常见 favicon 路径（策略 B/D 共用）
// ---------------------------------------------------------------------------
const COMMON_FAVICON_PATHS = [
  '/favicon.ico',
  '/favicon.png',
  '/favicon.svg',
  '/favicon.webp',
  '/apple-touch-icon.png',
] as const

const PAGE_LINK_ICON_SCAN_LIMIT = 256 * 1024
const LINK_TAG_RE = /<link\b[^>]*>/gi
const HTML_ATTR_RE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g

// ---------------------------------------------------------------------------
// L1 缓存 LRU 辅助
// ---------------------------------------------------------------------------
/** 写入 L1 缓存，超过上限时驱逐最旧条目。 */
function l1Set(key: string, entry: FaviconCacheEntry): void {
  l1Cache.delete(key)
  l1Cache.set(key, entry)
  while (l1Cache.size > L1_MAX_SIZE) {
    const oldestKey = l1Cache.keys().next().value
    if (oldestKey === undefined) break
    l1Cache.delete(oldestKey)
  }
}

function l1Get(key: string): FaviconCacheEntry | undefined {
  const entry = l1Cache.get(key)
  if (!entry) return undefined
  l1Cache.delete(key)
  l1Cache.set(key, entry)
  return entry
}

function isFreshFaviconEntry(entry: FaviconCacheEntry): boolean {
  return Date.now() - entry.fetchedAt <= FAVICON_CACHE_TTL
}

async function writeFaviconCacheEntry(
  origin: string,
  entry: FaviconCacheEntry,
  generation: number,
): Promise<void> {
  if (generation !== cacheGeneration) return
  l1Set(origin, entry)
  if (!_cacheEnabled) return

  await queueL2Mutation(async () => {
    if (!_cacheEnabled || generation !== cacheGeneration) return
    await setFaviconCacheEntry(origin, entry)
  })
  if (_cacheEnabled && generation === cacheGeneration) schedulePersistentCleanup(generation)
}

// ---------------------------------------------------------------------------
// 辅助函数
// ---------------------------------------------------------------------------

/** 将 Blob 转换为 base64 数据 URL */
export function blobToDataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('Failed to read blob as data URL'))
    }
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

function hasAllHostPermission(): Promise<boolean> {
  return browser.permissions.contains({ origins: ['*://*/*'] }).catch(() => false)
}

async function fetchResponseAsDataUrl(
  url: string | URL,
  options?: { signal?: AbortSignal; requireImageContentType?: boolean },
): Promise<string | null> {
  try {
    const resp = await fetch(url, options?.signal ? { signal: options.signal } : undefined)
    if (!resp.ok) return null
    const contentType = resp.headers.get('content-type') ?? ''
    if (options?.requireImageContentType) {
      if (!contentType.startsWith('image/')) return null
    } else if (contentType.startsWith('text/') || contentType.includes('html')) {
      return null
    }
    const blob = await resp.blob()
    return blob.size > 0 ? await blobToDataURL(blob) : null
  } catch {
    return null
  }
}

/** 从任意 URL 字符串中提取规范化的 origin（例如 https://example.com）。若解析失败则返回 null。 */
function toOrigin(url: string): string | null {
  try {
    const { origin } = new URL(url)
    return origin === 'null' ? null : origin
  } catch {
    return null
  }
}

function faviconFailureKey(origin: string, cacheEnabled = _cacheEnabled): string {
  // 开关会改变抓取策略；切换后允许对同一站点重新尝试。
  return `${cacheEnabled ? 'aggressive' : 'default'}:${origin}`
}

function hydrateFaviconFailures(): Promise<void> {
  if (!faviconFailureHydrationTask) {
    faviconFailureHydrationTask = faviconFailureStorage
      .getValue()
      .then((keys) => {
        for (const key of keys.slice(-FAVICON_FAILURE_CACHE_MAX_ENTRIES)) {
          failedFaviconKeys.add(key)
        }
      })
      .catch(() => {})
  }
  return faviconFailureHydrationTask
}

function rememberFaviconFailure(origin: string, cacheEnabled = _cacheEnabled): void {
  const key = faviconFailureKey(origin, cacheEnabled)
  if (failedFaviconKeys.has(key)) return

  failedFaviconKeys.add(key)
  while (failedFaviconKeys.size > FAVICON_FAILURE_CACHE_MAX_ENTRIES) {
    const oldestKey = failedFaviconKeys.keys().next().value
    if (oldestKey === undefined) break
    failedFaviconKeys.delete(oldestKey)
  }

  const keys = [...failedFaviconKeys]
  void queueFaviconFailureWrite(() => faviconFailureStorage.setValue(keys)).catch(() => {})
}

/** 标记图片加载失败，避免同一会话内继续请求该站点。 */
export function markFaviconFetchFailed(pageUrl: string): void {
  const origin = toOrigin(pageUrl)
  if (origin) rememberFaviconFailure(origin)
}

/** 从 <link> 标签字符串中解析出属性键值对。 */
function parseHtmlAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  const source = tag.replace(/^<link\b/i, '').replace(/\/?\s*>$/, '')

  for (const match of source.matchAll(HTML_ATTR_RE)) {
    const name = match[1]?.toLowerCase()
    if (!name) continue
    attrs[name] = (match[2] ?? match[3] ?? match[4] ?? '').trim()
  }

  return attrs
}

/** 给定图标 URL，尝试获取其内容并转换为 base64 数据 URL。失败时返回 null。 */
async function fetchIconAsDataUrl(iconUrl: string): Promise<string | null> {
  if (iconUrl.startsWith('data:')) return iconUrl
  return fetchResponseAsDataUrl(iconUrl, {
    signal: AbortSignal.timeout(5000),
    requireImageContentType: true,
  })
}

/** 在给定 HTML 片段中扫描 <link> 标签，尝试获取其中声明的 favicon 图标。会跳过已尝试过的 URL。 */
async function tryFetchIconFromDiscoveredLinkTags(
  pageUrl: string,
  html: string,
  state: { processedIndex: number; attemptedIconUrls: Set<string> },
): Promise<string | null> {
  LINK_TAG_RE.lastIndex = state.processedIndex

  const fluidIconCandidates: string[] = []
  const appleTouchCandidates: string[] = []
  const genericIconCandidates: string[] = []

  let match: RegExpExecArray | null
  while ((match = LINK_TAG_RE.exec(html)) !== null) {
    state.processedIndex = LINK_TAG_RE.lastIndex

    const linkTag = match[0]
    const attrs = parseHtmlAttributes(linkTag)
    const rel = attrs.rel?.toLowerCase() ?? ''
    const href = attrs.href?.trim() ?? ''
    if (!rel || !href) continue

    let iconUrl: string | null = null
    try {
      const u = new URL(href, pageUrl)
      if (!['http:', 'https:', 'data:', 'blob:'].includes(u.protocol)) continue
      iconUrl = u.toString()
    } catch {
      continue
    }

    if (!iconUrl || state.attemptedIconUrls.has(iconUrl)) continue
    state.attemptedIconUrls.add(iconUrl)

    if (rel.includes('fluid-icon')) {
      fluidIconCandidates.push(iconUrl)
      continue
    }

    if (rel.includes('apple-touch-icon')) {
      appleTouchCandidates.push(iconUrl)
      continue
    }

    if (rel.includes('icon')) {
      genericIconCandidates.push(iconUrl)
    }
  }

  for (const candidateGroup of [fluidIconCandidates, appleTouchCandidates]) {
    for (const iconUrl of candidateGroup) {
      const data = await fetchIconAsDataUrl(iconUrl)
      if (data) return data
    }
  }

  const svgCandidates = genericIconCandidates.filter((str) => str.toLowerCase().endsWith('.svg'))
  const genericFallbackCandidates =
    svgCandidates.length > 0
      ? genericIconCandidates.filter((str) => !str.toLowerCase().endsWith('.svg'))
      : genericIconCandidates

  for (const iconUrl of svgCandidates) {
    const data = await fetchIconAsDataUrl(iconUrl)
    if (data) return data
  }

  for (const iconUrl of genericFallbackCandidates) {
    const data = await fetchIconAsDataUrl(iconUrl)
    if (data) return data
  }

  return null
}

/** 通过 HTMLImageElement 加载或试探给定 URL 是否可用，支持 AbortSignal 中断与可选 decode。 */
export function loadImageElement(
  src: string,
  signal: AbortSignal,
  options?: { decode?: boolean; clearOnSuccess?: boolean },
): Promise<boolean> {
  return new Promise((resolve) => {
    const image = new Image()
    let settled = false

    const finish = (success: boolean) => {
      if (settled) return
      settled = true
      signal.removeEventListener('abort', onAbort)
      image.onload = null
      image.onerror = null
      if (!success || options?.clearOnSuccess) image.src = ''
      resolve(success)
    }

    const onAbort = () => finish(false)
    if (signal.aborted) return onAbort()
    signal.addEventListener('abort', onAbort, { once: true })
    image.onload = () => {
      if (!options?.decode) {
        finish(true)
        return
      }
      try {
        const decodeTask = image.decode?.()
        if (!decodeTask) {
          finish(true)
          return
        }
        void decodeTask.catch(() => {}).then(() => finish(true))
      } catch {
        finish(true)
      }
    }
    image.onerror = () => finish(false)
    image.src = src
  })
}

// ---------------------------------------------------------------------------
// 获取策略
// ---------------------------------------------------------------------------

/** 使用 Chromium 内部 favicon API 快速读取浏览器已有图标。 */
async function fetchViaChromeFaviconApi(pageUrl: string): Promise<string | null> {
  try {
    const apiUrl = new URL(chrome.runtime.getURL('/_favicon/'))
    apiUrl.searchParams.set('pageUrl', pageUrl)
    apiUrl.searchParams.set('size', '128')
    const resp = await fetch(apiUrl.toString())
    if (!resp.ok) return null
    const blob = await resp.blob()
    if (blob.size === 0) return null
    return blobToDataURL(blob)
  } catch {
    return null
  }
}

async function probeCommonPaths(
  origin: string,
  signal: AbortSignal,
  probe: (url: string, signal: AbortSignal) => Promise<string | null>,
): Promise<string | null> {
  if (signal.aborted) return null
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal.addEventListener('abort', abort, { once: true })
  try {
    return await Promise.any(
      COMMON_FAVICON_PATHS.map(async (path) => {
        const result = await probe(origin + path, controller.signal)
        if (result) return result
        throw new Error('probe failed')
      }),
    )
  } catch {
    return null
  } finally {
    signal.removeEventListener('abort', abort)
    abort()
  }
}

/** 策略 B：尝试常见的 favicon 路径并获取 base64，需要泛域名主机权限。 */
function fetchViaDirectUrls(origin: string, signal: AbortSignal): Promise<string | null> {
  return probeCommonPaths(origin, signal, (url, probeSignal) =>
    fetchResponseAsDataUrl(url, { signal: probeSignal }),
  )
}

/** 策略 A：通过读取目标页面的 <link rel="icon"> 标签获取 favicon
 * 需要授予泛域名主机权限（允许访问任意域名）。 */
async function fetchViaPageLinkIcon(pageUrl: string): Promise<string | null> {
  // 只扫描前一小段 HTML / head，避免为找 favicon 读取整页内容。
  try {
    const resp = await fetch(pageUrl, { signal: AbortSignal.timeout(5000) })
    if (!resp.ok) return null
    const contentType = resp.headers.get('content-type') ?? ''
    if (!contentType.includes('html') && !contentType.startsWith('text/')) return null

    const reader = resp.body?.getReader()
    if (!reader) return null

    const decoder = new TextDecoder()
    let html = ''
    const state = {
      processedIndex: 0,
      attemptedIconUrls: new Set<string>(),
    }

    try {
      while (html.length < PAGE_LINK_ICON_SCAN_LIMIT) {
        const { value, done } = await reader.read()
        if (done) break

        html += decoder.decode(value, { stream: true })

        const data = await tryFetchIconFromDiscoveredLinkTags(pageUrl, html, state)
        if (data) return data

        if (/<\/head>/i.test(html)) break
      }

      html += decoder.decode()
      return await tryFetchIconFromDiscoveredLinkTags(pageUrl, html, state)
    } finally {
      try {
        await reader.cancel()
      } catch {}
    }
  } catch {
    return null
  }
}

/** 策略 C：通过 Image 元素探测常见路径（无需 CORS，仅返回 URL）。 */
function probeViaImageElement(origin: string, signal: AbortSignal): Promise<string | null> {
  return probeCommonPaths(origin, signal, async (url, probeSignal) =>
    (await loadImageElement(url, probeSignal, { clearOnSuccess: true })) ? url : null,
  )
}

// ---------------------------------------------------------------------------
// 主要对外接口
// ---------------------------------------------------------------------------

/**
 * 返回 pageUrl 的 favicon，优先使用内置站点图标，否则查询 L1（内存）→ L2（持久化）缓存。
 * 若命中但已过期，会在后台异步刷新并更新缓存；函数会立即返回当前（可能已过期或默认的）值，避免阻塞 UI。
 *
 * 返回值为 base64 数据 URL 或普通 URL（可通过前缀 'data:' 判断）。
 * 若完全不可用则返回 null（调用方应展示兜底图标）。
 */
export async function fetchFaviconWithCache(
  pageUrl: string,
  allowChromiumNativeFallback = false,
): Promise<string | null> {
  const builtin = getBuiltinFavicon(pageUrl)
  if (builtin) return builtin

  // 启动预热期间的所有消费者共用同一个批量读取，避免退化为逐条 IndexedDB 查询。
  if (faviconHydrationTask) await faviconHydrationTask

  const origin = toOrigin(pageUrl)
  if (!origin) return null

  await hydrateFaviconFailures()
  if (failedFaviconKeys.has(faviconFailureKey(origin))) {
    return allowChromiumNativeFallback && _cacheEnabled && IS_CHROMIUM
      ? fetchViaChromeFaviconApi(pageUrl)
      : null
  }

  const l1 = l1Get(origin)
  if (l1) {
    if (isFreshFaviconEntry(l1)) return l1.data
    refreshInBackground(pageUrl, origin)
    return l1.data
  }

  if (_cacheEnabled) {
    const generationAtRead = cacheGeneration
    const l2 = await getFaviconCacheEntry(origin)
    if (_cacheEnabled && generationAtRead === cacheGeneration && l2) {
      l1Set(origin, l2)
      if (isFreshFaviconEntry(l2)) return l2.data
      refreshInBackground(pageUrl, origin)
      return l2.data
    }
  }

  return await doFetch(pageUrl, origin, allowChromiumNativeFallback)
}

/** 后台异步刷新（不等待结果） */
function refreshInBackground(pageUrl: string, origin: string): void {
  doFetch(pageUrl, origin).catch(() => {})
}

/** 对指定 origin 执行完整抓取（已去重）。 */
async function doFetch(
  pageUrl: string,
  origin: string,
  allowChromiumNativeFallback = false,
): Promise<string | null> {
  // 去重处理
  const pendingKey = `${origin}:${allowChromiumNativeFallback}`
  const existing = pendingFetches.get(pendingKey)
  if (existing) return existing

  const generationAtStart = cacheGeneration
  const cacheEnabledAtStart = _cacheEnabled

  const promise = withFetchSlot(async (): Promise<string | null> => {
    let data: string | null = null
    let type: 'base64' | 'url' = 'base64'
    let usedChromiumNativeFallback = false
    let probeTimedOut = false

    // 缓存关闭时优先复用浏览器已经拥有的图标，避免每次新标签页都重新发起网络请求。
    if (!_cacheEnabled && IS_CHROMIUM) {
      data = await fetchViaChromeFaviconApi(pageUrl)
    }

    // Chromium 内部接口失败或其他浏览器才需要检查泛域名权限。
    const hasHostPerm = data ? false : await hasAllHostPermission()

    // 策略 A：读取页面声明的 icon 链接（需要主机权限）
    if (!data && hasHostPerm) {
      data = await fetchViaPageLinkIcon(pageUrl)
    }

    // 策略 B：常见直接路径抓取（需要主机权限，适用于所有浏览器）
    if (!data && hasHostPerm) {
      const result = await probeOrigin(origin, generationAtStart, 'direct')
      probeTimedOut = result === undefined
      data = result ?? null
    }

    // 策略 C：通过 Image 探测（无需 CORS，仅返回 URL）
    if (!data) {
      const result = await probeOrigin(origin, generationAtStart, 'image')
      probeTimedOut ||= result === undefined
      data = result ?? null
      if (data) type = 'url'
    }

    // 缓存开启时，所有常规策略都失败且未启用标题首字母兜底，才使用 Chromium
    // 自带的图标。该结果只用于当前展示，不能写入任意一级缓存。
    if (!data && cacheEnabledAtStart && allowChromiumNativeFallback && IS_CHROMIUM) {
      data = await fetchViaChromeFaviconApi(pageUrl)
      usedChromiumNativeFallback = Boolean(data)
    }

    if (data && !usedChromiumNativeFallback && generationAtStart === cacheGeneration) {
      const entry: FaviconCacheEntry = { data, type, fetchedAt: Date.now() }
      await writeFaviconCacheEntry(origin, entry, generationAtStart)
    } else if (!data && !probeTimedOut && generationAtStart === cacheGeneration) {
      rememberFaviconFailure(origin, cacheEnabledAtStart)
    }

    return data
  })

  pendingFetches.set(pendingKey, promise)
  try {
    return await promise
  } finally {
    if (pendingFetches.get(pendingKey) === promise) pendingFetches.delete(pendingKey)
  }
}

/**
 * 内置站点图标直接返回本地资源 URL；其他已知 favicon 写入 L1/L2 缓存。
 * 若已有未过期条目则不做任何修改。
 * 只会存进 base64，获取失败则不会缓存。
 * 目前用处：
 * - 注入浏览器提供的 favicon（例如 Firefox 的 topSites 可能为 base64）。
 * - Popup 在获取到 favicon 图片的有效 URL 后，尝试抓取并升级为 base64（需要主机权限）。
 */
export async function warmFaviconCache(
  pageUrl: string,
  faviconData: string,
  type: FaviconCacheEntry['type'] = 'url',
): Promise<string | null> {
  const builtin = getBuiltinFavicon(pageUrl)
  if (builtin) return builtin

  if (!_cacheEnabled) return null
  const origin = toOrigin(pageUrl)
  if (!origin) return null
  const generationAtStart = cacheGeneration

  const l1 = l1Cache.get(origin)
  if (l1 && isFreshFaviconEntry(l1)) return null
  const l2 = await getFaviconCacheEntry(origin)
  if (!_cacheEnabled || generationAtStart !== cacheGeneration) return null
  if (l2 && isFreshFaviconEntry(l2)) {
    // L2 命中但 L1 未命中 → 提升到 L1 避免下次重复 IDB 读取
    l1Set(origin, l2)
    return null
  }

  // 决定最终要写入缓存的数据：优先尝试将 URL 转为 base64（需要泛域名主机权限）
  let finalData = faviconData
  let finalType: FaviconCacheEntry['type'] = type

  // 已经是 base64 数据则直接使用
  if (type === 'base64' || faviconData.startsWith('data:')) {
    finalType = 'base64'
  } else if (await hasAllHostPermission()) {
    // 对于 URL 类型，优先尝试抓取传入的 faviconData（它通常是具体图片的 URL），
    // 将其转换为 base64 后再存储。不要调用 fetchViaDirectUrls 去尝试常见路径。
    const fetched = await withFetchSlot(async () => {
      try {
        const targetUrl = new URL(faviconData, pageUrl)
        return await fetchResponseAsDataUrl(targetUrl, { signal: AbortSignal.timeout(5000) })
      } catch {
        return null
      }
    })
    if (fetched) {
      finalData = fetched
      finalType = 'base64'
    }
  }

  if (generationAtStart === cacheGeneration) {
    const entry: FaviconCacheEntry = { data: finalData, type: finalType, fetchedAt: Date.now() }
    await writeFaviconCacheEntry(origin, entry, generationAtStart)
  }
  if (finalType === 'base64') return finalData
  return null
}

/**
 * 同步返回内置站点图标或 L1 内存缓存，均未命中时返回 null。
 * 不检查过期时间，仅供「避免翻页闪烁」等需要快速同步取值的场景使用。
 */
export function peekFaviconFromL1(pageUrl: string): string | null {
  const builtin = getBuiltinFavicon(pageUrl)
  if (builtin) return builtin

  const origin = toOrigin(pageUrl)
  if (!origin) return null
  return l1Cache.get(origin)?.data ?? null
}
