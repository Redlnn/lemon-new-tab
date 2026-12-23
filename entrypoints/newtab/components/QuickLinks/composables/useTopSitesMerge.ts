import { CAP_TOP_SITES } from '@/shared/platform/capabilities'
import type { TopSiteItem } from '@/shared/platform/types'

import { useQuickLinksStore } from '@/shared/quickLinks'
import { useSettingsStore } from '@/shared/settings'
import { normalizeUrlForDedup } from '@/shared/url'

import { rawTopSites } from '../utils/topSites'

import { filterDisplayedQuickLinks } from './quickLinkDisplayItems'

const EMPTY_TOP_SITES = computed<TopSiteItem[]>(() => [])

export interface TopSitesMergeOptions {
  quickLinks: readonly { url: string }[]
  limit?: number
}

const WWW_RE = /^www\./

function getFallbackTitle(url: string): string {
  try {
    let host = new URL(url).hostname
    host = host.replace(WWW_RE, '')
    if (host.split('.').length <= 2) {
      host = host.charAt(0).toUpperCase() + host.slice(1)
    }
    return host
  } catch {
    return url
  }
}

export function mergeTopSites(
  topSites: TopSiteItem[],
  options: TopSitesMergeOptions,
): TopSiteItem[] {
  if (!CAP_TOP_SITES) return []
  // 构建 URL Set 用于快速去重
  const { quickLinks, limit = Infinity } = options
  if (!limit || !topSites.length) return []
  const quickLinkUrlsSet = new Set<string>()
  for (let i = 0, len = quickLinks.length; i < len; i++) {
    quickLinkUrlsSet.add(normalizeUrlForDedup(quickLinks[i]!.url))
  }

  const dedup: TopSiteItem[] = []
  for (let i = 0, len = topSites.length; i < len; i++) {
    const site = topSites[i]
    if (!site?.url || quickLinkUrlsSet.has(normalizeUrlForDedup(site.url))) continue
    const rawTitle = site.title
    // 仅当 title 为空或全空白时才计算 fallback
    const title = rawTitle?.trim() ? rawTitle : getFallbackTitle(site.url)
    dedup.push({ ...site, title })
    if (dedup.length >= limit) break
  }
  return dedup
}

export function useQuickLinkTopSites(enabled: () => boolean, showCustomLinks?: () => boolean) {
  if (!CAP_TOP_SITES) return EMPTY_TOP_SITES
  const settings = useSettingsStore()
  const links = useQuickLinksStore()
  return computed(() => {
    if (!enabled()) return []
    const { grouping, folderView, topSitesFolder } = settings.quickLinks
    return mergeTopSites(rawTopSites.value, {
      quickLinks: !grouping
        ? filterDisplayedQuickLinks(links.items, showCustomLinks?.() ?? true)
        : folderView && !topSitesFolder
          ? links.items
          : [],
    })
  })
}
