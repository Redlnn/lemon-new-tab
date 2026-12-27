import {
  SEARCH_SUGGESTION_PROVIDER_IDS,
  type SearchSuggestionProviderId,
} from '../../../../shared/searchSuggestionProviders.ts'

export const MAX_SEARCH_SUGGESTIONS = 10
const DEFAULT_BOOKMARKS_LIMIT = 2
const DEFAULT_BROWSER_HISTORY_LIMIT = 3

function parseHttpUrl(raw?: string): string | null {
  if (!raw) return null
  try {
    const url = new URL(raw)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

export type SuggestionAction = 'copy' | 'navigate' | 'search'

export interface SearchSuggestion {
  provider: SearchSuggestionProviderId
  action: SuggestionAction
  text: string
  url?: string
  inputText?: string
  copyText?: string
}

export type SuggestionProvider = (
  remaining: number,
) => Iterable<SearchSuggestion> | Promise<Iterable<SearchSuggestion>>

/** 按需生成本地候选，由收集器在去重后满额时停止遍历。 */
export function* websiteSuggestions(
  provider: 'quick-links' | 'top-sites',
  items: readonly { title?: string; url: string }[],
  query: string,
): Generator<SearchSuggestion> {
  const normalizedQuery = query.toLocaleLowerCase()
  for (const item of items) {
    if (`${item.title ?? ''} ${item.url}`.toLocaleLowerCase().includes(normalizedQuery))
      yield { provider, action: 'navigate', text: item.title || item.url, url: item.url }
  }
}

export function* searchHistorySuggestions(
  histories: readonly string[],
  query: string,
): Generator<SearchSuggestion> {
  const normalizedQuery = query.toLocaleLowerCase()
  for (const text of histories) {
    if (text.toLocaleLowerCase().includes(normalizedQuery))
      yield { provider: 'search-history', action: 'search', text }
  }
}

/** 按优先级逐个获取；名额计算在去重后进行，满额时不触碰后续提供器。 */
export async function collectSuggestions({
  enabled,
  providers,
  signal,
  browserHistoryLimit = DEFAULT_BROWSER_HISTORY_LIMIT,
  onUpdate,
  onError,
}: {
  enabled: readonly SearchSuggestionProviderId[]
  providers: Partial<Record<SearchSuggestionProviderId, SuggestionProvider>>
  signal: AbortSignal
  browserHistoryLimit?: number
  onUpdate: (items: SearchSuggestion[]) => void
  onError?: (provider: SearchSuggestionProviderId, error: unknown) => void
}): Promise<void> {
  const items: SearchSuggestion[] = []
  const seen = new Set<string>()
  for (const id of SEARCH_SUGGESTION_PROVIDER_IDS) {
    if (signal.aborted || items.length >= MAX_SEARCH_SUGGESTIONS) return
    const provider = providers[id]
    if (!enabled.includes(id) || !provider) continue
    try {
      const result = provider(MAX_SEARCH_SUGGESTIONS - items.length)
      const candidates = result instanceof Promise ? await result : result
      if (signal.aborted) return
      let added = 0
      const providerLimit =
        id === 'bookmarks'
          ? DEFAULT_BOOKMARKS_LIMIT
          : id === 'browser-history'
            ? browserHistoryLimit
            : Infinity
      for (const item of candidates) {
        if (items.length >= MAX_SEARCH_SUGGESTIONS || added >= providerLimit) break
        let targetUrl = item.url
        if (targetUrl) {
          try {
            targetUrl = new URL(targetUrl).href
          } catch {
            /* 保留现有自定义链接行为。 */
          }
        }
        const key =
          item.action === 'navigate'
            ? `url:${targetUrl}`
            : item.action === 'search'
              ? `text:${item.text.trim().toLocaleLowerCase()}`
              : `copy:${item.copyText}`
        if (!item.text.trim() || seen.has(key)) continue
        seen.add(key)
        items.push(item)
        added++
        if (items.length >= MAX_SEARCH_SUGGESTIONS || added >= providerLimit) break
      }
      onUpdate(items.slice())
    } catch (error) {
      if (signal.aborted) return
      onError?.(id, error)
    }
  }
}

export function bookmarkSuggestions(
  bookmarks: readonly { url?: string; title?: string; dateAdded?: number }[],
  query: string,
): SearchSuggestion[] {
  const normalizedQuery = query.trim().toLocaleLowerCase()
  // 留出冗余名额，防止前几条与快速导航或最常访问重复被去重后空缺。
  const bucketLimit = DEFAULT_BOOKMARKS_LIMIT * 4
  type RankedBookmark = { tier: 0 | 1 | 2; url: string; title: string; dateAdded: number }
  const bestByUrl = new Map<string, RankedBookmark>()

  for (const item of bookmarks) {
    const href = parseHttpUrl(item.url)
    if (!href) continue
    const title = item.title?.trim() || ''
    const titleLower = title.toLocaleLowerCase()
    const tier: 0 | 1 | 2 =
      normalizedQuery && titleLower.startsWith(normalizedQuery)
        ? 0
        : normalizedQuery && titleLower.includes(normalizedQuery)
          ? 1
          : 2
    const dateAdded = item.dateAdded ?? 0
    const prev = bestByUrl.get(href)
    if (prev && (prev.tier < tier || (prev.tier === tier && prev.dateAdded >= dateAdded))) continue
    bestByUrl.set(href, { tier, url: href, title: title || href, dateAdded })
  }

  const buckets: [RankedBookmark[], RankedBookmark[], RankedBookmark[]] = [[], [], []]
  const insertTop = (bucket: RankedBookmark[], entry: RankedBookmark) => {
    let pos = bucket.length
    while (pos > 0 && entry.dateAdded > bucket[pos - 1]!.dateAdded) {
      pos--
    }
    if (pos >= bucketLimit) return
    bucket.splice(pos, 0, entry)
    if (bucket.length > bucketLimit) bucket.pop()
  }

  for (const entry of bestByUrl.values()) {
    insertTop(buckets[entry.tier]!, entry)
  }

  const result: SearchSuggestion[] = []
  for (const bucket of buckets) {
    for (const entry of bucket) {
      result.push({
        provider: 'bookmarks',
        action: 'navigate',
        text: entry.title,
        url: entry.url,
        inputText: entry.url,
      })
    }
  }
  return result
}

export function* browserHistorySuggestions(
  history: readonly { url?: string; title?: string; lastVisitTime?: number }[],
): Generator<SearchSuggestion> {
  const ordered = [...history].sort((a, b) => (b.lastVisitTime ?? 0) - (a.lastVisitTime ?? 0))
  for (const item of ordered) {
    const href = parseHttpUrl(item.url)
    if (!href) continue
    yield {
      provider: 'browser-history',
      action: 'navigate',
      text: item.title?.trim() || href,
      url: href,
      inputText: href,
    }
  }
}
