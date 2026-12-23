import type {
  SyncAvailability,
  SyncBlockedTopSitesV1,
  SyncCustomSearchEngineDataV1,
  SyncQuickLinksDataV1,
  SyncScopePreferences,
  SyncSnapshotV1,
} from './types.ts'

export const MAX_SYNC_WALLPAPER_BYTES = 20 * 1024 * 1024
export const MAX_SYNC_INLINE_IMAGE_BYTES = 2 * 1024 * 1024
export const MAX_SYNC_INLINE_IMAGES_BYTES = 8 * 1024 * 1024
export const MAX_SYNC_SNAPSHOT_BYTES = 10 * 1024 * 1024

export const JSON_BACKUP_SCOPE: Readonly<SyncScopePreferences> = {
  settings: true,
  quickLinks: true,
  notes: true,
  customSearchEngines: true,
  uiPreferences: true,
  blockedTopSites: true,
  wallpapers: false,
  onlineWallpaperUrl: true,
  userIcons: true,
}

export type SyncCatalogKey =
  | 'settings'
  | 'quickLinks'
  | 'notes'
  | 'customSearchEngines'
  | 'ui.language'
  | 'ui.colorMode'
  | 'searchHistory'
  | 'blockedTopSites'
  | 'onlineWallpaperUrl'
  | 'userIcons'
  | 'wallpaper.light'
  | 'wallpaper.dark'
  | 'faviconCache'
  | 'bookmarks'
  | 'onlineWallpaperCache'
  | 'permission.monet'
  | 'permission.favicon'
  | 'permission.wallpaper'

export interface CapturableQuickLink {
  id?: string
  url: string
  title: string
  favicon?: string
  faviconSource?: 'automatic' | 'user-selected'
  appId?: import('@/shared/builtinApps').BuiltInAppId
}

export interface CapturableQuickLinkGroup {
  id: string
  name: string
  items: CapturableQuickLink[]
}

export interface CaptureContext {
  settings: unknown
  quickLinks: {
    items: CapturableQuickLink[]
    folderViewOrder?: string[]
    groups?: CapturableQuickLinkGroup[]
  }
  customSearchEngines: {
    items: Array<{ id: string; name: string; url: string; icon?: string }>
  }
  ui: NonNullable<SyncSnapshotV1['ui']>
  scope: SyncScopePreferences
  blockedTopSites?: string[]
  notes?: { notes: import('@/shared/notes').NoteRecord[] }
}

export interface WallpaperAvailabilityContext {
  partial?: boolean
  failed?: boolean
  mediaType?: 'image' | 'video'
  selected: boolean
  size?: number
}

export interface AvailabilityContext {
  scope: SyncScopePreferences
  pendingPermissions?: ReadonlySet<'favicon' | 'monet' | 'wallpaper'>
  wallpapers?: {
    light?: WallpaperAvailabilityContext
    dark?: WallpaperAvailabilityContext
  }
}

const included = (): SyncAvailability => ({ state: 'included' })
const excludedByDesign = (reasonKey: string): SyncAvailability => ({
  state: 'excluded-by-design',
  reasonKey,
})
const excludedByUser = (reasonKey: string): SyncAvailability => ({
  state: 'excluded-by-user',
  reasonKey,
})

function wallpaperAvailability(
  variant: 'dark' | 'light',
  context: AvailabilityContext,
): SyncAvailability {
  const wallpaper = context.wallpapers?.[variant]
  if (wallpaper?.partial && context.scope.wallpapers)
    return { state: 'unsupported-resource', reasonKey: 'ext:sync.availability.wallpaperPartial' }
  if (wallpaper?.mediaType === 'video') {
    return { state: 'unsupported-resource', reasonKey: 'ext:sync.availability.wallpaperVideo' }
  }
  if (!context.scope.wallpapers || !wallpaper?.selected) {
    return excludedByUser('ext:sync.availability.wallpaperScopeDisabled')
  }
  if ((wallpaper.size ?? 0) > MAX_SYNC_WALLPAPER_BYTES) {
    return { state: 'too-large', reasonKey: 'ext:sync.availability.wallpaperTooLarge' }
  }
  if (wallpaper.failed) {
    return { state: 'failed', reasonKey: 'ext:sync.availability.wallpaperFailed' }
  }
  return included()
}

function permissionAvailability(
  permission: 'favicon' | 'monet' | 'wallpaper',
  context: AvailabilityContext,
): SyncAvailability {
  return context.pendingPermissions?.has(permission)
    ? { state: 'pending-permission', reasonKey: 'ext:sync.availability.pendingPermission' }
    : included()
}

const EXCLUDED_BY_DESIGN_REASONS: Partial<Record<SyncCatalogKey, string>> = {
  searchHistory: 'ext:sync.availability.searchHistoryLocal',
  faviconCache: 'ext:sync.availability.faviconCacheLocal',
  bookmarks: 'ext:sync.availability.bookmarksBrowserManaged',
  onlineWallpaperCache: 'ext:sync.availability.onlineWallpaperCacheLocal',
}

const SCOPE_AVAILABILITY_RULES: Partial<
  Record<SyncCatalogKey, { enabled: (scope: SyncScopePreferences) => boolean; reasonKey: string }>
> = {
  settings: {
    enabled: (scope) => scope.settings,
    reasonKey: 'ext:sync.availability.settingsScopeDisabled',
  },
  quickLinks: {
    enabled: (scope) => scope.quickLinks,
    reasonKey: 'ext:sync.availability.quickLinksScopeDisabled',
  },
  notes: {
    enabled: (scope) => scope.notes,
    reasonKey: 'ext:sync.availability.notesScopeDisabled',
  },
  customSearchEngines: {
    enabled: (scope) => scope.customSearchEngines,
    reasonKey: 'ext:sync.availability.searchEnginesScopeDisabled',
  },
  'ui.language': {
    enabled: (scope) => scope.uiPreferences,
    reasonKey: 'ext:sync.availability.uiScopeDisabled',
  },
  'ui.colorMode': {
    enabled: (scope) => scope.uiPreferences,
    reasonKey: 'ext:sync.availability.uiScopeDisabled',
  },
  blockedTopSites: {
    enabled: (scope) => scope.blockedTopSites,
    reasonKey: 'ext:sync.availability.blockedTopSitesScopeDisabled',
  },
  onlineWallpaperUrl: {
    enabled: (scope) => scope.onlineWallpaperUrl,
    reasonKey: 'ext:sync.availability.onlineWallpaperUrlScopeDisabled',
  },
  userIcons: {
    enabled: (scope) => scope.userIcons && (scope.quickLinks || scope.customSearchEngines),
    reasonKey: 'ext:sync.availability.userIconsScopeDisabled',
  },
}

export function getSyncAvailability(
  key: SyncCatalogKey,
  context: AvailabilityContext,
): SyncAvailability {
  const excludedReason = EXCLUDED_BY_DESIGN_REASONS[key]
  if (excludedReason) return excludedByDesign(excludedReason)
  const scopeRule = SCOPE_AVAILABILITY_RULES[key]
  if (scopeRule) {
    return scopeRule.enabled(context.scope) ? included() : excludedByUser(scopeRule.reasonKey)
  }
  if (key === 'wallpaper.light' || key === 'wallpaper.dark') {
    return wallpaperAvailability(key === 'wallpaper.light' ? 'light' : 'dark', context)
  }
  return permissionAvailability(
    key === 'permission.monet' ? 'monet' : key === 'permission.favicon' ? 'favicon' : 'wallpaper',
    context,
  )
}

export function toSyncQuickLinks(
  data: CaptureContext['quickLinks'],
  includeUserSelectedIcons: boolean,
): SyncQuickLinksDataV1 {
  const groups = data.groups?.length ? data.groups : []
  const sourceItems = groups.length ? groups.flatMap((group) => group.items) : data.items
  const seenIds = new Set<string>()
  const items: SyncQuickLinksDataV1['items'] = []

  for (const item of sourceItems) {
    if (!item.id) throw new Error('Quick Link is missing its stable ID')
    if (seenIds.has(item.id)) throw new Error(`Duplicate Quick Link ID: ${item.id}`)
    seenIds.add(item.id)
    items.push({
      id: item.id,
      url: item.url,
      title: item.title,
      ...(item.appId ? { appId: item.appId } : {}),
      ...(includeUserSelectedIcons && item.faviconSource === 'user-selected' && item.favicon
        ? { favicon: item.favicon }
        : {}),
    })
  }

  return {
    items,
    rootOrder: groups.length ? [] : data.items.map((item) => item.id!),
    groups: groups.map((group) => ({
      id: group.id,
      name: group.name,
      itemIds: group.items.map((item) => item.id!),
    })),
    ...(data.folderViewOrder ? { folderViewOrder: [...data.folderViewOrder] } : {}),
    groupOrder: groups.map((group) => group.id),
  }
}

export function toSyncCustomSearchEngines(
  data: CaptureContext['customSearchEngines'],
  includeUserIcons: boolean,
): SyncCustomSearchEngineDataV1 {
  return {
    items: data.items.map((item) => ({
      id: item.id,
      name: item.name,
      url: item.url,
      ...(includeUserIcons && item.icon ? { icon: item.icon } : {}),
    })),
    order: data.items.map((item) => item.id),
  }
}

export function toSyncBlockedTopSites(urls: readonly string[]): SyncBlockedTopSitesV1 {
  const normalized = new Set<string>()
  for (const value of urls) {
    try {
      const url = new URL(value)
      if (url.protocol !== 'http:' && url.protocol !== 'https:') continue
      url.hash = ''
      normalized.add(url.toString())
    } catch {}
  }
  return { urls: [...normalized].sort() }
}
