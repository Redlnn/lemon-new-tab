import type { Component } from 'vue'

import type {
  LocalSyncStateV1,
  SyncScopePreferences,
  SyncSnapshotV1,
} from '@/shared/webdavSync/types'

export type PlatformKind = 'extension' | 'web'

export interface PlatformCapabilities {
  readonly platform: PlatformKind
  readonly bookmarks: boolean
  readonly topSites: boolean
  readonly browserHistory: boolean
  readonly remoteFavicons: boolean
  readonly remoteImages: boolean
  readonly yiyan: boolean
  readonly webdavSync: boolean
  readonly retiredCloudSync: boolean
  readonly openInNewWindow: boolean
  readonly openInIncognito: boolean
  readonly extensionUpdate: boolean
  readonly permissions: boolean
  readonly faviconCacheHint: boolean
}

export type PlatformFeatureKey = Exclude<keyof PlatformCapabilities, 'platform'>

export type StorageKey = `local:${string}` | `session:${string}`

export interface DefineStorageItemOptions<T> {
  fallback: T
  version?: number
  migrations?: Record<number, (oldValue: never) => unknown | Promise<unknown>>
}

export interface PlatformStorageItem<T> {
  readonly key: StorageKey
  getValue(): Promise<T>
  setValue(value: T): Promise<void>
  /** 若底层支持，在单个读写事务内原子执行读-改-写，避免无 Web Locks 时的跨标签页丢写。 */
  updateValue?(updater: (current: T) => T): Promise<{ value: T; skipped?: boolean }>
  getMeta(): Promise<Record<string, unknown>>
  watch(callback: (newValue: T, oldValue: T) => void): () => void
}

export interface TopSiteItem {
  url: string
  title?: string
  favicon?: string
}

export interface BrowserHistoryItem {
  url?: string
  title?: string
  lastVisitTime?: number
}

export interface BrowserBookmarkItem {
  url?: string
  title?: string
  dateAdded?: number
}

export type BookmarkCreateResult =
  | { status: 'existing' }
  | { status: 'created'; folderTitle: string | null }
  | { status: 'unavailable' }

export type ExtensionUpdateNoticeType = 'prompt' | 'toast' | null

export type IncognitoOpenResult = 'opened' | 'permission-denied' | 'unavailable'

export type OpenUrlMode = 'current-tab' | 'new-tab' | 'background-tab' | 'new-window'

export type SyncNotificationCategory = 'conflict' | 'corrupted' | 'server'

export type SyncApplyResumeCheck = { action: 'resume' } | { action: 'skip' } | { action: 'discard' }

export interface PlatformSyncPendingApply {
  operationId: string
  revisionId: string
  origin: 'sync' | 'import'
  scope: SyncScopePreferences
  snapshot: SyncSnapshotV1
}

export interface PlatformAsyncComponents {
  readonly bookmarkBtn: Component | null
  readonly yiyan: Component | null
  readonly bookmarkDialog: Component | null
  readonly permissionDialog: Component | null
  readonly syncRetirementDialog: Component | null
  readonly bookmarkSidebarSettings: Component | null
  readonly yiyanSettings: Component | null
  readonly webdavSyncSettings: Component | null
  readonly aboutExtensionPromoCard: Component | null
  readonly webFaqLimitationsItem: Component | null
}

export type PlatformLocalSyncState = LocalSyncStateV1
