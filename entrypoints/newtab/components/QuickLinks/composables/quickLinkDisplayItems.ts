import type { TopSites } from 'webextension-polyfill'

import type { QuickLink, QuickLinkGroup } from '@/shared/quickLinks'

export interface QuickLinkItemPresentation {
  linkTarget: '_blank' | '_self'
  linkRel?: 'noopener noreferrer'
  iconTitleGap: string
  showPinnedIcon: boolean
  iconBorder: boolean
  showTitle: boolean
  titleWidth: string
  iconClass: string
  pinIconClass: string
}

export interface QuickLinkDisplayItem {
  id?: string
  url: string
  title: string
  favicon?: string
  icon?: QuickLink['icon']
  appId?: QuickLink['appId']
  isPinned: boolean
  originalIndex: number
  groupId?: string
}

export function pinnedDisplayItem(
  { id, url, title, favicon, icon, appId }: QuickLink,
  originalIndex: number,
  groupId?: string,
): QuickLinkDisplayItem {
  return { id, url, title, favicon, icon, appId, isPinned: true, originalIndex, groupId }
}

function isDisplayedQuickLink(item: Pick<QuickLink, 'appId'>, showCustomLinks: boolean) {
  return showCustomLinks || Boolean(item.appId)
}

export function filterDisplayedQuickLinks<T extends Pick<QuickLink, 'appId'>>(
  items: readonly T[],
  showCustomLinks: boolean,
): readonly T[] {
  return showCustomLinks
    ? items
    : items.filter((item) => isDisplayedQuickLink(item, showCustomLinks))
}

export function buildPinnedDisplayItems(
  quickLinks: readonly QuickLink[],
  showCustomLinks = true,
): QuickLinkDisplayItem[] {
  const result: QuickLinkDisplayItem[] = []
  for (let i = 0; i < quickLinks.length; i++) {
    const item = quickLinks[i]!
    if (!isDisplayedQuickLink(item, showCustomLinks)) continue
    result.push(pinnedDisplayItem(item, i))
  }
  return result
}

function topSiteDisplayItem(
  { url, title, favicon }: TopSites.MostVisitedURL,
  originalIndex: number,
  groupId?: string,
): QuickLinkDisplayItem {
  return { url, title: title || '', favicon, isPinned: false, originalIndex, groupId }
}

export function buildQuickLinkDisplayItems(
  quickLinks: readonly QuickLink[],
  topSites: TopSites.MostVisitedURL[],
  start = 0,
  end = quickLinks.length + topSites.length,
): QuickLinkDisplayItem[] {
  const result: QuickLinkDisplayItem[] = []
  const pinnedEnd = Math.min(end, quickLinks.length)
  const topEnd = Math.min(end - quickLinks.length, topSites.length)

  for (let i = start; i < pinnedEnd; i++) result.push(pinnedDisplayItem(quickLinks[i]!, i))
  for (let i = Math.max(0, start - quickLinks.length); i < topEnd; i++) {
    result.push(topSiteDisplayItem(topSites[i]!, i))
  }
  return result
}

export function buildQuickLinkGroupItems(group: QuickLinkGroup) {
  return group.items.map((item, i) => pinnedDisplayItem(item, i, group.id))
}

export function buildTopSiteDisplayItems(topSites: TopSites.MostVisitedURL[], groupId?: string) {
  return topSites.map((item, i) => topSiteDisplayItem(item, i, groupId))
}

export function withSortableIndexes<T extends QuickLinkDisplayItem>(items: T[]) {
  const sortableStoreIndexes: number[] = []
  const nextItems = items.map((item): T & { sortableIndex?: number } => {
    if (!item.isPinned) return item
    const sortableIndex = sortableStoreIndexes.length
    sortableStoreIndexes.push(item.originalIndex)
    return { ...item, sortableIndex }
  })
  return { items: nextItems, sortableStoreIndexes }
}
