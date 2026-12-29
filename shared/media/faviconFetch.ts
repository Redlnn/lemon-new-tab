// shared/media/faviconFetch.ts
import { fetchChromiumNativeFavicon, hasAllHostPermission } from '@platform/features'
import { defineStorageItem } from '@platform/storage'

import { IS_CHROMIUM } from '@/shared/env'
import { CAP_REMOTE_FAVICONS } from '@/shared/platform/capabilities'
import { createSerialQueue } from '@/shared/serialQueue'

import { getBuiltinFavicon } from './builtinFavicons'
import {
  clearFaviconCacheEntries,
  FAVICON_CACHE_MAX_ENTRIES,
  FAVICON_CACHE_TTL,
  getAllFaviconCacheEntries,
  getFaviconCacheEntry,
  pruneFaviconCacheEntries,
  setFaviconCacheEntries,
  setFaviconCacheEntry,
  type FaviconCacheEntry,
} from './faviconCache'
import { createFaviconRequests } from './faviconRequests'
import { blobToDataURL } from './imageSource'

// 图标缓存开关（默认关闭）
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
    .filter(([, entry]) => entry.persistent)
    .map(([origin, { data, type, fetchedAt }]) => [origin, { data, type, fetchedAt }] as const)
  if (!entries.length) return
  await queueL2Mutation(async () => {
    if (!_cacheEnabled || generation !== cacheGeneration) return
    await setFaviconCacheEntries(entries)
  })
  if (_cacheEnabled && generation === cacheGeneration) schedulePersistentCleanup(generation)
}

/** 由 newtab main.ts 在设置加载后调用以初始化缓存行为，并在设置变更时再次调用。 */
export function setFaviconCacheEnabled(enabled: boolean): void {
  const effectiveEnabled = CAP_REMOTE_FAVICONS && enabled
  if (_cacheEnabled === effectiveEnabled) return
  _cacheEnabled = effectiveEnabled
  cacheGeneration += 1
  cancelScheduledCleanup()
  if (effectiveEnabled) void persistL1Cache(cacheGeneration)
}

export function isFaviconCacheHydrating(): boolean {
  return faviconHydrationTask !== null
}

/**
 * 在 UI 挂载前将持久缓存一次性提升到 L1，避免每个图标分别等待 IndexedDB 后逐个出现。
 * 读取期间若缓存开关或 generation 变化，则直接丢弃本次结果。
 */
export async function hydrateFaviconCache(enabled: boolean): Promise<void> {
  const effectiveEnabled = CAP_REMOTE_FAVICONS && enabled
  setFaviconCacheEnabled(effectiveEnabled)
  if (!effectiveEnabled) return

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

/** 清空 favicon 的内存缓存、持久化缓存与会话失败记录。 */
export async function clearFaviconCache(): Promise<void> {
  cacheGeneration += 1
  cancelScheduledCleanup()
  lastCleanupAt = 0
  pendingFetches.clear()
  l1Cache.clear()
  await Promise.all([queueL2Mutation(clearFaviconCacheEntries), clearFaviconFailures()])
}

export const FAVICON_FETCH_TIMEOUT_MS = 5_000

interface ProbeResult {
  data: string | null
  retryable: boolean
}

interface PageLinkIconResult extends ProbeResult {
  fallbackUrls: string[]
  networkError?: boolean
}

interface L1CacheEntry extends FaviconCacheEntry {
  persistent: boolean
}

interface ResolvedFavicon {
  data: string
  type: FaviconCacheEntry['type']
  persist: boolean
}

const RETRYABLE_HTTP_STATUSES = new Set([401, 403, 408, 429])

function isRetryableHttpStatus(status: number): boolean {
  return status >= 500 || RETRYABLE_HTTP_STATUSES.has(status)
}

function cancelResponseBody(resp: Response): void {
  void resp.body?.cancel().catch(() => {})
}

// L1 内存缓存（带 LRU 驱逐）；persistent=false 表示来自 Chromium /_favicon/ 的临时条目，不落盘 L2。
const L1_MAX_SIZE = FAVICON_CACHE_MAX_ENTRIES
const l1Cache = new Map<string, L1CacheEntry>()

// 去重：防止对同一 origin 发起多个并发请求
const pendingFetches = new Map<string, Promise<string | null>>()
const requestOriginProbe = createFaviconRequests<ProbeResult>(FAVICON_FETCH_TIMEOUT_MS)

async function probeOrigin(
  origin: string,
  generation: number,
  strategy: 'direct' | 'image',
): Promise<ProbeResult> {
  return (
    (await requestOriginProbe(`${generation}:${strategy}:${origin}`, (signal) =>
      strategy === 'direct'
        ? fetchViaDirectUrls(origin, signal)
        : probeViaImageElement(origin, signal),
    )) ?? { data: null, retryable: true }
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
const FAVICON_FAILURE_CACHE_MAX_ENTRIES = FAVICON_CACHE_MAX_ENTRIES
const faviconFailureStorage = defineStorageItem<string[]>('session:faviconFetchFailures', {
  fallback: [],
})
const failedFaviconKeys = new Set<string>()
let faviconFailureHydrationTask: Promise<void> | null = null
const queueFaviconFailureWrite = createSerialQueue()
// 近期超时或受限（如 403/401/429/5xx/断流）的站点短时退避，避免翻页、拖拽或打开弹窗时反复等待并闪烁空白，同时允许稍后恢复重试。
const RETRYABLE_FAILURE_COOLDOWN_MS = 60_000
const retryableFailureUntil = new Map<string, number>()

function isInFailureCooldown(key: string): boolean {
  const until = retryableFailureUntil.get(key)
  if (until === undefined) return false
  if (Date.now() < until) return true
  retryableFailureUntil.delete(key)
  return false
}

// 常见 favicon 路径
const COMMON_FAVICON_PATHS = [
  '/favicon.ico',
  '/favicon.png',
  '/favicon.svg',
  '/favicon.webp',
  '/apple-touch-icon.png',
] as const

const PAGE_LINK_ICON_SCAN_LIMIT = 256 * 1024
const HTML_ATTR_RE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g

/** 写入 L1 缓存，超过上限时驱逐最旧条目。 */
function l1Set(key: string, entry: FaviconCacheEntry, persistent = true): void {
  l1Cache.delete(key)
  l1Cache.set(key, { ...entry, persistent })
  while (l1Cache.size > L1_MAX_SIZE) {
    const oldestKey = l1Cache.keys().next().value
    if (oldestKey === undefined) break
    l1Cache.delete(oldestKey)
  }
}

function l1Get(key: string): L1CacheEntry | undefined {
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
  persist = true,
): Promise<void> {
  if (generation !== cacheGeneration) return
  clearFaviconFailureForOrigin(origin)
  l1Set(origin, entry, persist)
  if (!persist || !_cacheEnabled) return

  await queueL2Mutation(async () => {
    if (!_cacheEnabled || generation !== cacheGeneration) return
    await setFaviconCacheEntry(origin, entry)
  })
  if (_cacheEnabled && generation === cacheGeneration) schedulePersistentCleanup(generation)
}

async function fetchResponseAsDataUrl(
  url: string | URL,
  options?: { signal?: AbortSignal; requireImageContentType?: boolean },
): Promise<ProbeResult> {
  try {
    const resp = await fetch(url, options?.signal ? { signal: options.signal } : undefined)
    if (!resp.ok) {
      cancelResponseBody(resp)
      return { data: null, retryable: isRetryableHttpStatus(resp.status) }
    }
    const contentType = resp.headers.get('content-type') ?? ''
    const isInvalidContentType = options?.requireImageContentType
      ? !contentType.startsWith('image/')
      : contentType.startsWith('text/') || contentType.includes('html')
    if (isInvalidContentType) {
      cancelResponseBody(resp)
      return { data: null, retryable: false }
    }
    const blob = await resp.blob()
    const data = blob.size > 0 ? await blobToDataURL(blob) : null
    return { data, retryable: false }
  } catch {
    return { data: null, retryable: true }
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

function isOriginRootUrl(pageUrl: string, origin: string): boolean {
  try {
    const { origin: parsedOrigin, pathname, search } = new URL(pageUrl)
    return parsedOrigin === origin && pathname === '/' && !search
  } catch {
    return true
  }
}

function faviconFailureKey(origin: string, cacheEnabled = _cacheEnabled): string {
  // 开关会改变抓取策略；切换后允许对同一站点重新尝试。
  return `${cacheEnabled ? 'aggressive' : 'default'}:${origin}`
}

function hydrateFaviconFailures(): Promise<void> {
  if (!faviconFailureHydrationTask) {
    const task = faviconFailureStorage
      .getValue()
      .then((keys) => {
        if (faviconFailureHydrationTask !== task) return
        for (const key of keys.slice(-FAVICON_FAILURE_CACHE_MAX_ENTRIES)) {
          failedFaviconKeys.add(key)
        }
      })
      .catch(() => {})
    faviconFailureHydrationTask = task
  }
  return faviconFailureHydrationTask
}

function hasActiveFailure(origin: string): boolean {
  const key = faviconFailureKey(origin)
  return failedFaviconKeys.has(key) || isInFailureCooldown(key)
}

function persistFaviconFailures(): Promise<void> {
  const keys = [...failedFaviconKeys]
  return queueFaviconFailureWrite(() => faviconFailureStorage.setValue(keys)).catch(() => {})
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

  void persistFaviconFailures()
}

async function clearFaviconFailures(): Promise<void> {
  faviconFailureHydrationTask = Promise.resolve()
  failedFaviconKeys.clear()
  retryableFailureUntil.clear()
  await persistFaviconFailures()
}

function clearFaviconFailureForOrigin(origin: string): void {
  let changed = false
  for (const cacheEnabled of [false, true]) {
    const key = faviconFailureKey(origin, cacheEnabled)
    retryableFailureUntil.delete(key)
    if (failedFaviconKeys.delete(key)) changed = true
  }
  if (changed) void persistFaviconFailures()
}

async function isOriginFetchSkipped(origin: string): Promise<boolean> {
  await hydrateFaviconFailures()
  return hasActiveFailure(origin)
}

/** 标记图片加载失败，避免同一会话内继续请求该站点。 */
export function markFaviconFetchFailed(pageUrl: string): void {
  if (!CAP_REMOTE_FAVICONS) return
  const origin = toOrigin(pageUrl)
  if (origin) rememberFaviconFailure(origin)
}

/** 同步检查当前会话内是否已确认该站点无可用图标（含近期超时/受限退避），避免切换视图时短暂空白闪烁。 */
export function isKnownFaviconFailure(pageUrl: string): boolean {
  if (!CAP_REMOTE_FAVICONS) return false
  const origin = toOrigin(pageUrl)
  return origin ? hasActiveFailure(origin) : false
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

/** 给定图标 URL，尝试获取其内容并转换为 base64 数据 URL。失败时返回是否可重试。 */
async function fetchIconAsDataUrl(iconUrl: string): Promise<ProbeResult> {
  if (iconUrl.startsWith('data:')) return { data: iconUrl, retryable: false }
  return fetchResponseAsDataUrl(iconUrl, {
    signal: AbortSignal.timeout(FAVICON_FETCH_TIMEOUT_MS),
    requireImageContentType: true,
  })
}

/** 在给定 HTML 片段中扫描 <link> 标签，尝试获取其中声明的 favicon 图标。会跳过已尝试过的 URL。 */
async function tryFetchIconFromDiscoveredLinkTags(
  baseUrl: string,
  html: string,
  state: {
    processedIndex: number
    attemptedIconUrls: Set<string>
    fallbackUrls: string[]
    retryable: boolean
  },
): Promise<string | null> {
  const linkTagRe = /<link\b[^>]*>/gi
  linkTagRe.lastIndex = state.processedIndex

  const fluidIconCandidates: string[] = []
  const appleTouchCandidates: string[] = []
  const svgCandidates: string[] = []
  const genericFallbackCandidates: string[] = []

  let match: RegExpExecArray | null
  while ((match = linkTagRe.exec(html)) !== null) {
    state.processedIndex = linkTagRe.lastIndex

    const attrs = parseHtmlAttributes(match[0])
    const rel = attrs.rel?.toLowerCase() ?? ''
    const href = attrs.href?.trim() ?? ''
    if (!rel || !href) continue

    let iconUrl: string
    try {
      const u = new URL(href, baseUrl)
      if (!['http:', 'https:', 'data:', 'blob:'].includes(u.protocol)) continue
      iconUrl = u.toString()
    } catch {
      continue
    }

    if (state.attemptedIconUrls.has(iconUrl)) continue
    state.attemptedIconUrls.add(iconUrl)

    if (rel.includes('fluid-icon')) {
      fluidIconCandidates.push(iconUrl)
    } else if (rel.includes('apple-touch-icon')) {
      appleTouchCandidates.push(iconUrl)
    } else if (rel.includes('icon')) {
      if (iconUrl.toLowerCase().endsWith('.svg')) svgCandidates.push(iconUrl)
      else genericFallbackCandidates.push(iconUrl)
    }
  }

  for (const iconUrl of [
    ...fluidIconCandidates,
    ...appleTouchCandidates,
    ...svgCandidates,
    ...genericFallbackCandidates,
  ]) {
    const { data, retryable } = await fetchIconAsDataUrl(iconUrl)
    if (data) return data
    if (retryable) {
      state.retryable = true
      if (iconUrl.startsWith('http://') || iconUrl.startsWith('https://')) {
        state.fallbackUrls.push(iconUrl)
      }
    }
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

/** 使用 Chromium 内部 favicon API 读取浏览器本地图标；子路径未命中时回退站点根路径。 */
async function fetchViaChromeFaviconApi(
  pageUrl: string,
  origin?: string | null,
): Promise<string | null> {
  const blob =
    (await fetchChromiumNativeFavicon(pageUrl)) ??
    (origin && !isOriginRootUrl(pageUrl, origin)
      ? await fetchChromiumNativeFavicon(`${origin}/`)
      : null)
  if (!blob) return null
  return blobToDataURL(blob).catch(() => null)
}

async function raceCommonPaths(
  origin: string,
  signal: AbortSignal,
  probe: (url: string, signal: AbortSignal) => Promise<ProbeResult>,
): Promise<ProbeResult> {
  if (signal.aborted) return { data: null, retryable: true }
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal.addEventListener('abort', abort, { once: true })
  let sawRetryable = false
  try {
    const data = await Promise.any(
      COMMON_FAVICON_PATHS.map(async (path) => {
        const result = await probe(origin + path, controller.signal)
        if (result.data) return result.data
        if (result.retryable && !controller.signal.aborted) sawRetryable = true
        throw new Error('probe failed')
      }),
    )
    return { data, retryable: false }
  } catch {
    return { data: null, retryable: sawRetryable || signal.aborted }
  } finally {
    signal.removeEventListener('abort', abort)
    abort()
  }
}

/** 策略 B：尝试常见的 favicon 路径并获取 base64，需要泛域名主机权限。 */
function fetchViaDirectUrls(origin: string, signal: AbortSignal): Promise<ProbeResult> {
  return raceCommonPaths(origin, signal, (url, probeSignal) =>
    fetchResponseAsDataUrl(url, { signal: probeSignal }),
  )
}

async function fetchPageLinkIconFromUrl(
  targetUrl: string,
  attemptedIconUrls: Set<string>,
): Promise<PageLinkIconResult> {
  const state = {
    processedIndex: 0,
    attemptedIconUrls,
    fallbackUrls: [] as string[],
    retryable: false,
  }

  // 只扫描前一小段 HTML / head，避免为找 favicon 读取整页内容。
  try {
    const resp = await fetch(targetUrl, { signal: AbortSignal.timeout(FAVICON_FETCH_TIMEOUT_MS) })
    if (!resp.ok) {
      cancelResponseBody(resp)
      return { data: null, fallbackUrls: [], retryable: isRetryableHttpStatus(resp.status) }
    }
    const contentType = resp.headers.get('content-type') ?? ''
    if (!contentType.includes('html') && !contentType.startsWith('text/')) {
      cancelResponseBody(resp)
      return { data: null, fallbackUrls: [], retryable: false }
    }

    const reader = resp.body?.getReader()
    if (!reader) return { data: null, fallbackUrls: [], retryable: false }

    const baseUrl = resp.url || targetUrl
    const decoder = new TextDecoder()
    let html = ''

    try {
      while (html.length < PAGE_LINK_ICON_SCAN_LIMIT) {
        const { value, done } = await reader.read()
        if (done) break

        html += decoder.decode(value, { stream: true })

        const data = await tryFetchIconFromDiscoveredLinkTags(baseUrl, html, state)
        if (data) return { data, fallbackUrls: [], retryable: false }

        if (/<\/head>/i.test(html)) break
      }

      html += decoder.decode()
      const data = await tryFetchIconFromDiscoveredLinkTags(baseUrl, html, state)
      return {
        data,
        fallbackUrls: data ? [] : state.fallbackUrls,
        retryable: data ? false : state.retryable,
      }
    } finally {
      try {
        await reader.cancel()
      } catch {}
    }
  } catch {
    return { data: null, fallbackUrls: state.fallbackUrls, retryable: true, networkError: true }
  }
}

/** 策略 A：通过读取目标页面的 <link rel="icon"> 标签获取 favicon；子路径返回 403/404 等非图标响应时回退站点根路径。
 * 需要授予泛域名主机权限（允许访问任意域名）。 */
async function fetchViaPageLinkIcon(pageUrl: string, origin: string): Promise<PageLinkIconResult> {
  const attemptedIconUrls = new Set<string>()
  const first = await fetchPageLinkIconFromUrl(pageUrl, attemptedIconUrls)
  if (first.data || first.networkError || isOriginRootUrl(pageUrl, origin)) return first

  const root = await fetchPageLinkIconFromUrl(`${origin}/`, attemptedIconUrls)
  if (root.data) return root

  return {
    data: null,
    fallbackUrls: [...first.fallbackUrls, ...root.fallbackUrls],
    retryable: first.retryable || root.retryable,
  }
}

async function probeImageCandidates(urls: readonly string[]): Promise<ProbeResult> {
  const signal = AbortSignal.timeout(FAVICON_FETCH_TIMEOUT_MS)
  for (const url of urls) {
    if (signal.aborted) break
    if (await loadImageElement(url, signal, { clearOnSuccess: true })) {
      return { data: url, retryable: false }
    }
  }
  return { data: null, retryable: signal.aborted }
}

/** 策略 C：通过 Image 元素探测常见路径（无需 CORS，仅返回 URL）。 */
function probeViaImageElement(origin: string, signal: AbortSignal): Promise<ProbeResult> {
  return raceCommonPaths(origin, signal, async (url, probeSignal) => ({
    data: (await loadImageElement(url, probeSignal, { clearOnSuccess: true })) ? url : null,
    retryable: false,
  }))
}

/**
 * 获取 pageUrl 的 favicon：优先内置图标，其次查 L1/L2 缓存；过期条目先返回旧值再后台刷新。
 * 返回 base64 数据 URL、图片 URL 或 null。
 */
export async function fetchFaviconWithCache(pageUrl: string): Promise<string | null> {
  const builtin = getBuiltinFavicon(pageUrl)
  if (builtin) return builtin
  if (!CAP_REMOTE_FAVICONS) return null

  // 启动预热期间的所有消费者共用同一个批量读取，避免退化为逐条 IndexedDB 查询。
  if (faviconHydrationTask) await faviconHydrationTask

  const origin = toOrigin(pageUrl)
  if (!origin) return null

  const l1 = l1Get(origin)
  if (l1) {
    if (!isFreshFaviconEntry(l1)) refreshInBackground(pageUrl, origin)
    return l1.data
  }

  if (_cacheEnabled) {
    const generationAtRead = cacheGeneration
    const l2 = await getFaviconCacheEntry(origin)
    if (_cacheEnabled && generationAtRead === cacheGeneration && l2) {
      l1Set(origin, l2)
      if (!isFreshFaviconEntry(l2)) refreshInBackground(pageUrl, origin)
      return l2.data
    }
  }

  if (await isOriginFetchSkipped(origin)) return null
  return await doFetch(pageUrl, origin)
}

/** 后台异步刷新（不等待结果） */
function refreshInBackground(pageUrl: string, origin: string): void {
  void isOriginFetchSkipped(origin)
    .then((skipped) => (skipped ? null : doFetch(pageUrl, origin)))
    .catch(() => {})
}

/** 对指定 origin 执行完整抓取（已去重）。 */
async function doFetch(pageUrl: string, origin: string): Promise<string | null> {
  // 去重处理
  const existing = pendingFetches.get(origin)
  if (existing) return existing

  const generationAtStart = cacheGeneration
  const cacheEnabledAtStart = _cacheEnabled

  const promise = withFetchSlot(async (): Promise<string | null> => {
    let retryableFailure = false
    const recordProbe = (result: ProbeResult): string | null => {
      retryableFailure ||= result.retryable
      return result.data
    }

    const resolveIcon = async (): Promise<ResolvedFavicon | null> => {
      const isHttpOrigin = origin.startsWith('http://') || origin.startsWith('https://')
      const preferChromeFaviconApi = (!cacheEnabledAtStart || !isHttpOrigin) && IS_CHROMIUM

      // 缓存关闭或非 http(s) 内部协议时，优先复用浏览器本地图标接口（仅存 L1，不落盘 L2）。
      if (preferChromeFaviconApi) {
        const native = await fetchViaChromeFaviconApi(pageUrl, isHttpOrigin ? origin : null)
        if (native) return { data: native, type: 'base64', persist: false }
      }

      // 非 http(s) 协议（如 chrome://、file://）不执行网络与 Image 探测，避免触发安全拦截报错。
      if (!isHttpOrigin) return null

      // Chromium 内部接口未命中真实图标或其他浏览器时，再检查泛域名权限并回退探测。
      const hasHostPerm = await hasAllHostPermission()
      let linkFallbackUrls: string[] = []

      if (cacheEnabledAtStart && !hasHostPerm) {
        retryableFailure = true
      }

      if (hasHostPerm) {
        // 策略 A：读取页面声明的 icon 链接（子路径返回 403/404 时回退站点根路径）
        const linkResult = await fetchViaPageLinkIcon(pageUrl, origin)
        const linkData = recordProbe(linkResult)
        if (linkData) return { data: linkData, type: 'base64', persist: true }
        linkFallbackUrls = linkResult.fallbackUrls

        // 策略 B：常见直接路径抓取
        const directData = recordProbe(await probeOrigin(origin, generationAtStart, 'direct'))
        if (directData) return { data: directData, type: 'base64', persist: true }
      }

      // 策略 C：通过 Image 探测（先试策略 A 因 403 等受限未抓成 base64 的图标链接，再探常见路径）
      if (linkFallbackUrls.length > 0) {
        const candidateUrl = recordProbe(await probeImageCandidates(linkFallbackUrls))
        if (candidateUrl) return { data: candidateUrl, type: 'url', persist: true }
      }
      const imageUrl = recordProbe(await probeOrigin(origin, generationAtStart, 'image'))
      if (imageUrl) return { data: imageUrl, type: 'url', persist: true }

      // 开启缓存时，远端探测全部失败后在 Chromium 上兜底复用浏览器本地图标（仅写 L1，不进 L2）。
      if (!preferChromeFaviconApi && IS_CHROMIUM) {
        const native = await fetchViaChromeFaviconApi(pageUrl, origin)
        if (native) return { data: native, type: 'base64', persist: false }
      }

      return null
    }

    const resolved = await resolveIcon()

    if (resolved && generationAtStart === cacheGeneration) {
      const { data, type, persist } = resolved
      await writeFaviconCacheEntry(
        origin,
        { data, type, fetchedAt: Date.now() },
        generationAtStart,
        persist,
      )
    } else if (!resolved && generationAtStart === cacheGeneration) {
      if (retryableFailure) {
        retryableFailureUntil.set(
          faviconFailureKey(origin, cacheEnabledAtStart),
          Date.now() + RETRYABLE_FAILURE_COOLDOWN_MS,
        )
      } else {
        rememberFaviconFailure(origin, cacheEnabledAtStart)
      }
    }

    return resolved?.data ?? null
  })

  pendingFetches.set(origin, promise)
  try {
    return await promise
  } finally {
    if (pendingFetches.get(origin) === promise) pendingFetches.delete(origin)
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
  if (!CAP_REMOTE_FAVICONS) return null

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
        const { data } = await fetchResponseAsDataUrl(targetUrl, {
          signal: AbortSignal.timeout(FAVICON_FETCH_TIMEOUT_MS),
        })
        return data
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
  if (!CAP_REMOTE_FAVICONS) return null

  const origin = toOrigin(pageUrl)
  if (!origin) return null
  return l1Cache.get(origin)?.data ?? null
}
