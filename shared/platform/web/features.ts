import type {
  BookmarkCreateResult,
  BrowserBookmarkItem,
  BrowserHistoryItem,
  ExtensionUpdateNoticeType,
  TopSiteItem,
} from '../types'

export async function warmBookmarkCache(): Promise<void> {}

export const createBrowserBookmark: (
  title: string,
  url: string,
) => Promise<BookmarkCreateResult> = async () => ({ status: 'unavailable' })

export async function fetchPlatformTopSites(): Promise<TopSiteItem[]> {
  return []
}

export const searchBrowserBookmarks: (
  query: string,
) => Promise<BrowserBookmarkItem[]> = async () => []

export const subscribeBookmarkChanges: (onChange: () => void) => () => void = () => () => {}

export const searchBrowserHistory: (
  text: string,
  maxResults?: number,
) => Promise<BrowserHistoryItem[]> = async () => []

export async function hasAllHostPermission(): Promise<boolean> {
  return false
}

export const hasHostPermission: (origins: string[]) => Promise<boolean> = async () => false

export async function hasHistoryPermission(): Promise<boolean> {
  return false
}

export async function requestHistoryPermission(): Promise<boolean> {
  return false
}

export const subscribePermissionChanges: (
  onAdded: (permissions?: string[]) => void,
  onRemoved: (permissions?: string[]) => void,
) => () => void = () => () => {}

export const fetchChromiumNativeFavicon: (pageUrl: string) => Promise<Blob | null> = async () =>
  null

export async function requestExtensionUpdateNotice(): Promise<ExtensionUpdateNoticeType> {
  return null
}

export const subscribeExtensionUpdateAvailable: (onAvailable: () => void) => () => void =
  () => () => {}

export async function getRetiredCloudSnapshot(): Promise<Record<string, unknown>> {
  return {}
}

export async function clearRetiredCloudStorage(): Promise<void> {}

export async function clearRetiredLocalSyncMeta(): Promise<void> {}
