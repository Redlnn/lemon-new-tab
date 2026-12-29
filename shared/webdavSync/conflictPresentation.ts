import { isJsonObject } from '../json.ts'
import {
  normalizeSuggestionProviders,
  suggestionProviderNameKey,
} from '../searchSuggestionProviders.ts'
import type { SettingPath } from '../settings/paths.ts'

import { syncScopeLabelKey } from './domains.ts'
import type { JsonValue, SyncConflict, SyncSnapshotV1 } from './types.ts'

export type ConflictTranslator = {
  (key: string): string
  (key: string, options: Record<string, unknown>): string
}

export interface SyncConflictDisplayContext {
  customSearchEngines: Record<string, { name: string; url: string }>
  quickLinkGroups: Record<string, string>
  quickLinks: Record<string, { title: string; url: string }>
}

export interface SyncConflictPresentation {
  base: string
  local: string
  remote: string
  section: string
  title: string
}

// 同名字段直接使用配置路径，仅登记名称不同的例外。
const SETTING_TITLE_ALIASES: Partial<Record<SettingPath, string>> = {
  'theme.colorfulMode': 'theme.colorful.label',
  'theme.monetColor': 'theme.monet.label',
  'theme.monetScheme': 'theme.monet.scheme.label',
  'clock.colorfulNum': 'clock.colorful',
  'clock.size': 'clock.size.title',
  'clock.weight.time': 'clock.weight.title',
  'clock.weight.date': 'clock.weight.dateTitle',
  'clock.style.shadow': 'clock.shadow',
  'clock.style.blink': 'clock.blink',
  'clock.style.transparency': 'clock.transparency',
  'clock.style.invertColor.light': 'clock.invertColor.light',
  'clock.style.invertColor.night': 'clock.invertColor.dark',
  'search.expandAlways': 'search.alwaysExpandSearchBar',
  'search.showIconAlways': 'search.alwaysShowIcon',
  'search.suggestionsEnabled': 'search.searchSuggestions',
  'search.suggestionAPI': 'search.searchSuggestionProvider',
  'search.engine': 'search.defaultSearchEngine',
  'search.builtInEngineOrder': 'webdav:conflicts.fields.searchEngineOrder',
  'search.hiddenBuiltInEngines': 'search.restoreHiddenEngines',
  'search.openInNewTab': 'common.openInNewTab',
  'search.recordHistory': 'search.recordSearchHistory',
  'search.style.shadow': 'search.shadow',
  'search.style.border': 'search.border',
  'background.bgType': 'background.change',
  'background.dynamic.random': 'background.dynamicRandom',
  'background.dynamic.randomScope': 'background.dynamicRandomScope',
  'background.dynamic.fps': 'background.meadow.fps',
  'background.dynamic.navigationCloudSize': 'background.meadow.navigationCloudSize',
  'background.dynamic.autoNightTheme': 'background.dynamicAutoNightTheme',
  'background.dynamic.nightByTime': 'background.dynamicNightMode',
  'background.dynamic.disableEntrance': 'background.disableEntrance',
  'background.ocean.cloudSize': 'background.meadow.cloudSize',
  'background.ocean.cloudCover': 'background.meadow.cloudCover',
  'background.ocean.flow': 'background.meadow.flow',
  'background.ocean.waterCaustics': 'background.waterCaustics',
  'background.beach.waterCaustics': 'background.waterCaustics',
  'background.solid.light': 'background.library.solid',
  'background.solid.dark': 'background.library.solid',
  'background.mask.enabled': 'background.mask.enable',
  'background.mask.light': 'background.mask.color',
  'background.mask.night': 'background.mask.color',
  'background.pauseOnBlur': 'background.pauseWhenBlur',
  'background.bing.resolution': 'background.resolution',
  'background.online.cache.enabled': 'background.cache.label',
  'background.online.cache.duration': 'background.cache.duration',
  'background.online.cache.noExpires': 'background.cache.noExpires',
  'quickLinks.openInNewTab': 'common.openInNewTab',
  'quickLinks.paging': 'quickLinks.pagingMode',
  'quickLinks.useScroll': 'quickLinks.scrollMode',
  'quickLinks.folderView': 'quickLinks.groupDisplay',
  'quickLinks.hoverAnim': 'quickLinks.hoverAnim.label',
  'quickLinks.style.shadow': 'quickLinks.shadow',
  'quickLinks.style.border': 'quickLinks.border',
  'quickLinks.layout.rows': 'quickLinks.maxRows',
  'quickLinks.layout.columns': 'quickLinks.maxColumns',
  'quickLinks.title.show': 'quickLinks.showTitle',
  'quickLinks.title.extraWidth': 'quickLinks.titleExtraWidth',
  'quickLinks.title.whiteInLightMode': 'quickLinks.titleWhiteInLight',
  'dock.topSites': 'quickLinks.topSites',
  'dock.showCustomLinks': 'quickLinks.showCustomLinks',
  'dock.showOnSearchFocus': 'quickLinks.showOnSearchFocus',
  'dock.openInNewTab': 'common.openInNewTab',
  'dock.groupId': 'dock.displayGroup',
  'dock.gap': 'quickLinks.spacing.itemGapX',
  'dock.iconSize': 'quickLinks.iconSize',
  'dock.iconRatio': 'quickLinks.iconRatio',
  'dock.launchpad.enabled': 'dock.launchpad.show',
  'dock.launchpad.topSites': 'quickLinks.topSites',
  'dock.launchpad.openInNewTab': 'common.openInNewTab',
  'yiyan.customLines': 'ext:yiyan.customLinesLabel',
  'yiyan.style.shadow': 'ext:yiyan.shadow',
  'yiyan.style.invertColor.light': 'clock.invertColor.light',
  'yiyan.style.invertColor.night': 'clock.invertColor.dark',
  'perf.dockScale': 'perf.dock.scale',
  'perf.searchBar.launchAnim': 'search.launchAnim',
  'layout.mainPosition.type': 'layout.mainPosition.label',
  'layout.mainPosition.value': 'layout.mainPosition.label',
  'layout.actionBtnPosition': 'layout.actionBtn.label',
  'layout.actionBtnBorderRadius': 'layout.actionBtn.borderRadius',
  'layout.showWidgetsBtn': 'newtab:builtinApps.actionBtnEntry',
  'layout.hiddenTrayApps': 'newtab:builtinApps.traySwitch',
  'layout.trayAppOrder': 'webdav:conflicts.fields.trayAppOrder',
  'bookmark.direction': 'ext:bookmark.direction.title',
  'bookmark.defaultSortMode': 'ext:bookmark.defaultSort',
  'bookmark.rightClickToOpen': 'common.rightClickToOpen',
  disableSettingsScrollRestore: 'other.disableSettingsScrollRestore',
  faviconCacheEnabled: 'other.faviconCache.label',
  'dock.launchpad.iconSize': 'quickLinks.iconSize',
  'dock.launchpad.rightClickToOpen': 'common.rightClickToOpen',
  'perf.dockEnterAnim': 'perf.dock.enterAnim',
}

function settingTitleKey(path: string): string {
  if (/^perf\.[^.]+\.(transparency|blurIntensity)$/.test(path))
    return 'perf.' + path.slice(path.lastIndexOf('.') + 1)
  const aliased = SETTING_TITLE_ALIASES[path as SettingPath]
  if (aliased) return aliased
  if (path.endsWith('.enabled')) return 'newtab:common.enable'
  if (path.startsWith('yiyan.') || path.startsWith('bookmark.')) return `ext:${path}`
  return path
}

const SETTING_SECTION_KEYS: Record<string, string> = {
  background: 'background.title',
  bookmark: 'bookmark.title',
  clock: 'clock.title',
  dock: 'dock.title',
  faviconCacheEnabled: 'other.title',
  disableSettingsScrollRestore: 'other.title',
  layout: 'layout.title',
  perf: 'perf.title',
  quickLinks: 'quickLinks.title',
  search: 'search.title',
  theme: 'theme.title',
  yiyan: 'yiyan.title',
}

const EMPTY_CONTEXT: SyncConflictDisplayContext = {
  customSearchEngines: {},
  quickLinkGroups: {},
  quickLinks: {},
}

export function createSyncConflictDisplayContext(
  snapshots: readonly SyncSnapshotV1[],
): SyncConflictDisplayContext {
  const context: SyncConflictDisplayContext = {
    customSearchEngines: {},
    quickLinkGroups: {},
    quickLinks: {},
  }
  for (const snapshot of snapshots) {
    for (const item of snapshot.quickLinks?.items ?? []) {
      context.quickLinks[item.id] = { title: item.title, url: item.url }
    }
    for (const group of snapshot.quickLinks?.groups ?? []) {
      context.quickLinkGroups[group.id] = group.name
    }
    for (const engine of snapshot.customSearchEngines?.items ?? []) {
      context.customSearchEngines[engine.id] = { name: engine.name, url: engine.url }
    }
  }
  return context
}

export function presentSyncConflict(
  conflict: SyncConflict,
  context: SyncConflictDisplayContext = EMPTY_CONTEXT,
  t: ConflictTranslator,
): SyncConflictPresentation {
  return {
    section: displaySection(conflict, t),
    title: displayTitle(conflict, context, t),
    base: displayValue(conflict.base, conflict, context, t, 'base'),
    local: displayValue(conflict.local, conflict, context, t, 'local'),
    remote: displayValue(conflict.remote, conflict, context, t, 'remote'),
  }
}

function displaySection(conflict: Pick<SyncConflict, 'category' | 'path'>, t: ConflictTranslator) {
  if (conflict.path.startsWith('settings.')) {
    const parent = conflict.path.slice('settings.'.length).split('.', 1)[0]!
    return t(SETTING_SECTION_KEYS[parent] ?? 'webdav:conflicts.categories.settings')
  }
  return displaySyncCategory(conflict.category, t)
}

export function displaySyncDifference(
  input: Pick<SyncConflict, 'category' | 'path'> & { value?: JsonValue },
  context: SyncConflictDisplayContext = EMPTY_CONTEXT,
  t: ConflictTranslator,
): { title: string; value: string } {
  const conflict = { ...input, id: '', kind: 'field', canKeepBoth: false } as SyncConflict
  return {
    title: displayTitle(conflict, context, t),
    value: displayValue(input.value, conflict, context, t),
  }
}

function displayTitle(
  conflict: Pick<SyncConflict, 'category' | 'path' | 'base' | 'local' | 'remote'>,
  context: SyncConflictDisplayContext,
  t: ConflictTranslator,
): string {
  const { path } = conflict
  if (path.startsWith('settings.')) {
    const key = settingTitleKey(path.slice('settings.'.length))
    const title = t(key)
    return title === key ? t('webdav:conflicts.categories.settings') : title
  }
  if (path === 'optional.onlineWallpaperUrl') return t('webdav:scope.onlineWallpaperUrl')
  if (path.startsWith('scope.')) return displayScopeLabel(path.slice('scope.'.length), t)
  if (path === 'scope') return t('webdav:scope.title')
  if (path === 'ui.language') return t('other.language')
  if (path === 'ui.colorMode') return t('webdav:conflicts.fields.colorMode')
  if (path === 'ui') return t('webdav:conflicts.categories.ui')
  if (path.startsWith('quickLinks.items.')) return quickLinkTitle(conflict, context, t)
  if (path.startsWith('quickLinks.groups.')) return quickLinkGroupTitle(conflict, context, t)
  if (path.startsWith('quickLinks.location.')) return t('webdav:conflicts.fields.linkGroup')
  if (path === 'quickLinks.rootOrder') return t('webdav:conflicts.fields.linkOrder')
  if (path === 'quickLinks.folderViewOrder') return t('webdav:conflicts.fields.folderViewOrder')
  if (path === 'quickLinks.groupOrder') return t('webdav:conflicts.fields.groupOrder')
  if (path === 'quickLinks') return t('quickLinks.title')
  if (path.startsWith('customSearchEngines.items.')) return searchEngineTitle(conflict, context, t)
  if (path === 'customSearchEngines.order') return t('webdav:conflicts.fields.searchEngineOrder')
  if (path === 'customSearchEngines') return t('webdav:conflicts.categories.search-engines')
  if (path.startsWith('notes')) return t('webdav:scope.notes')
  if (path === 'optional.blockedTopSites') return t('webdav:conflicts.categories.blocked-top-sites')
  if (path.startsWith('optional.wallpapers.rotation')) return t('background.library.rotation')
  for (const variant of ['light', 'dark'] as const) {
    if (!path.startsWith(`optional.wallpapers.${variant}`)) continue
    const group = t(
      `webdav:conflicts.fields.${variant === 'light' ? 'wallpaperLight' : 'wallpaperDark'}`,
    )
    const field = path.endsWith('.order')
      ? 'wallpaperOrder'
      : path.endsWith('.fixedId')
        ? 'wallpaperFixed'
        : ''
    return field ? `${group} · ${t(`webdav:conflicts.fields.${field}`)}` : group
  }
  if (path.startsWith('optional.wallpapers')) return t('webdav:conflicts.fields.wallpaper')
  return displaySyncCategory(conflict.category, t)
}

export function displaySyncCategory(
  category: SyncConflict['category'],
  t: ConflictTranslator,
): string {
  if (category === 'quick-links') return t('quickLinks.title')
  if (category === 'notes') return t('webdav:scope.notes')
  if (category === 'scope') return t('webdav:scope.title')
  if (category === 'wallpaper') return t('webdav:conflicts.fields.wallpaper')
  return t(`webdav:conflicts.categories.${category}`)
}

export function displayScopeLabel(key: string, t: ConflictTranslator): string {
  return t(syncScopeLabelKey(key))
}

function quickLinkTitle(
  conflict: Pick<SyncConflict, 'path' | 'base' | 'local' | 'remote'>,
  context: SyncConflictDisplayContext,
  t: ConflictTranslator,
): string {
  const [id, field] = conflict.path.slice('quickLinks.items.'.length).split('.', 2)
  const item = id ? context.quickLinks[id] : undefined
  const label = item?.title || stringField(conflict, 'title')
  if (!field) return withName(t('webdav:conflicts.fields.quickLink'), label)
  const fieldLabel =
    field === 'url'
      ? t('webdav:conflicts.fields.linkUrl')
      : field.startsWith('favicon')
        ? t('webdav:conflicts.fields.linkIcon')
        : t('webdav:conflicts.fields.linkTitle')
  return withName(fieldLabel, label)
}

function quickLinkGroupTitle(
  conflict: Pick<SyncConflict, 'path' | 'base' | 'local' | 'remote'>,
  context: SyncConflictDisplayContext,
  t: ConflictTranslator,
): string {
  const [id, field] = conflict.path.slice('quickLinks.groups.'.length).split('.', 2)
  const name = (id ? context.quickLinkGroups[id] : undefined) || stringField(conflict, 'name')
  if (field === 'itemIds') return withName(t('webdav:conflicts.fields.linkOrder'), name)
  if (field === 'name') return withName(t('webdav:conflicts.fields.groupName'), name)
  return withName(t('webdav:conflicts.fields.quickLinkGroup'), name)
}

function searchEngineTitle(
  conflict: Pick<SyncConflict, 'path' | 'base' | 'local' | 'remote'>,
  context: SyncConflictDisplayContext,
  t: ConflictTranslator,
): string {
  const [id, field] = conflict.path.slice('customSearchEngines.items.'.length).split('.', 2)
  const engine = id ? context.customSearchEngines[id] : undefined
  const name = engine?.name || stringField(conflict, 'name')
  if (!field) return withName(t('webdav:conflicts.fields.customSearchEngine'), name)
  const fieldLabel =
    field === 'url'
      ? t('webdav:conflicts.fields.searchEngineUrl')
      : field.startsWith('icon')
        ? t('webdav:conflicts.fields.searchEngineIcon')
        : t('webdav:conflicts.fields.searchEngineName')
  return withName(fieldLabel, name)
}

function displayValue(
  value: JsonValue | undefined,
  conflict: Pick<SyncConflict, 'category' | 'path'>,
  context: SyncConflictDisplayContext,
  t: ConflictTranslator,
  side?: 'base' | 'local' | 'remote',
): string {
  if (value === undefined)
    return t(side === 'base' ? 'webdav:conflicts.values.noBaseline' : 'webdav:conflicts.deleted')
  if (conflict.path === 'settings.search.suggestionProviders' && Array.isArray(value)) {
    const names = normalizeSuggestionProviders(
      value.filter((id): id is string => typeof id === 'string'),
    ).map((id) => t(suggestionProviderNameKey(id)))
    return names.length ? names.join('、') : t('search.noSuggestionProviders')
  }
  if (conflict.path === 'settings.dock.groupId' && typeof value === 'string') {
    if (value === '') return t('dock.noExpandedGroup')
    return (
      context.quickLinkGroups[value] ??
      t(
        value === 'default'
          ? 'newtab:quickLinks.groups.default'
          : 'webdav:conflicts.values.unknownGroup',
      )
    )
  }
  if (conflict.path === 'settings.quickLinks.folderView' && typeof value === 'boolean')
    return t(value ? 'quickLinks.folders' : 'quickLinks.tabs')
  if (isOrderPath(conflict.path)) return t('webdav:conflicts.values.orderChanged')
  if (isIconPath(conflict.path)) {
    return t(value ? 'webdav:conflicts.values.customIcon' : 'webdav:conflicts.values.noCustomIcon')
  }
  if (conflict.path === 'optional.onlineWallpaperUrl' || conflict.path.endsWith('.url')) {
    return typeof value === 'string' ? displayUrl(value) : t('webdav:conflicts.values.changed')
  }
  if (conflict.path.startsWith('quickLinks.location.'))
    return displayQuickLinkLocation(value, context, t)
  if (conflict.path === 'quickLinks') return displayQuickLinks(value, t)
  if (conflict.path.startsWith('quickLinks.items.')) return displayQuickLink(value, t)
  if (conflict.path.startsWith('quickLinks.groups.')) return displayQuickLinkGroup(value, t)
  if (conflict.path === 'customSearchEngines') return displaySearchEngines(value, t)
  if (conflict.path.startsWith('customSearchEngines.items.')) return displaySearchEngine(value, t)
  if (conflict.path === 'optional.blockedTopSites') return displayBlockedSites(value, t)
  if (conflict.path.startsWith('optional.wallpapers')) return displayWallpapers(value, t)
  if (conflict.path === 'ui') return displayUi(value, t)
  if (conflict.path === 'scope') return displayScope(value, t)
  if (conflict.path === 'settings')
    return t('webdav:conflicts.values.settingCount', { count: leafCount(value) })
  if (conflict.path === 'ui.language') return displayLanguage(value)
  if (conflict.path === 'ui.colorMode') return displayColorMode(value, t)
  if (conflict.path === 'settings.theme.monetScheme') return displayMonetScheme(value, t)
  if (conflict.path === 'settings.quickLinks.hoverAnim') return displayQuickLinksHoverAnim(value, t)
  if (conflict.path === 'settings.background.bgType') return displayBackgroundType(value, t)
  if (conflict.path === 'settings.background.dynamic.randomScope')
    return displayDynamicRandomScope(value, t)
  if (typeof value === 'boolean')
    return t(value ? 'webdav:conflicts.values.enabled' : 'webdav:conflicts.values.disabled')
  if (typeof value === 'string' || typeof value === 'number') return shorten(String(value))
  if (Array.isArray(value)) return t('webdav:conflicts.values.itemCount', { count: value.length })
  return t('webdav:conflicts.values.changed')
}

function displayQuickLinks(value: JsonValue, t: ConflictTranslator): string {
  if (!isJsonObject(value)) return t('webdav:conflicts.values.changed')
  const items = Array.isArray(value.items) ? value.items.length : 0
  const groups = Array.isArray(value.groups) ? value.groups.length : 0
  return t('webdav:conflicts.values.quickLinksSummary', { groups, items })
}

function displayQuickLink(value: JsonValue, t: ConflictTranslator): string {
  if (!isJsonObject(value)) return displayPrimitive(value, t)
  const title =
    typeof value.title === 'string' ? value.title : t('webdav:conflicts.values.untitled')
  const url = typeof value.url === 'string' ? ` · ${displayUrl(value.url)}` : ''
  return `${shorten(title)}${url}`
}

function displayQuickLinkGroup(value: JsonValue, t: ConflictTranslator): string {
  if (!isJsonObject(value)) return displayPrimitive(value, t)
  const name =
    typeof value.name === 'string' ? shorten(value.name) : t('webdav:conflicts.values.untitled')
  const count = Array.isArray(value.itemIds) ? value.itemIds.length : 0
  return t('webdav:conflicts.values.groupSummary', { count, name })
}

function displaySearchEngines(value: JsonValue, t: ConflictTranslator): string {
  if (!isJsonObject(value)) return t('webdav:conflicts.values.changed')
  const count = Array.isArray(value.items) ? value.items.length : 0
  return t('webdav:conflicts.values.searchEnginesSummary', { count })
}

function displaySearchEngine(value: JsonValue, t: ConflictTranslator): string {
  if (!isJsonObject(value)) return displayPrimitive(value, t)
  const name = typeof value.name === 'string' ? value.name : t('webdav:conflicts.values.untitled')
  const url = typeof value.url === 'string' ? ` · ${displayUrl(value.url)}` : ''
  return `${shorten(name)}${url}`
}

function displayQuickLinkLocation(
  value: JsonValue,
  context: SyncConflictDisplayContext,
  t: ConflictTranslator,
): string {
  if (value === 'root') return t('webdav:conflicts.values.rootGroup')
  if (typeof value === 'string') {
    return t('webdav:conflicts.values.group', {
      name: shorten(context.quickLinkGroups[value] ?? t('webdav:conflicts.values.unknownGroup')),
    })
  }
  return t('webdav:conflicts.values.changed')
}

function displayBlockedSites(value: JsonValue, t: ConflictTranslator): string {
  const urls = isJsonObject(value) && Array.isArray(value.urls) ? value.urls : []
  return t('webdav:conflicts.values.itemCount', { count: urls.length })
}

function displayWallpapers(value: JsonValue, t: ConflictTranslator): string {
  if (typeof value === 'boolean')
    return t(value ? 'webdav:conflicts.values.enabled' : 'webdav:conflicts.values.disabled')
  if (value === 'random' || value === 'ordered') return t(`background.library.${value}`)
  if (typeof value === 'string') return value.slice(0, 8)
  if (Array.isArray(value))
    return value.map((item) => (typeof item === 'string' ? item.slice(0, 8) : '')).join(' → ')
  if (isJsonObject(value) && typeof value.assetId === 'string')
    return `${value.mimeType} · ${(Number(value.size) / 1024 / 1024).toFixed(2)} MB · ${String(value.sha256).slice(0, 8)}`
  if (!isJsonObject(value)) return t('webdav:conflicts.values.changed')
  const count = Array.isArray(value.items)
    ? value.items.length
    : [value.light, value.dark].reduce<number>(
        (sum, group) =>
          sum + (isJsonObject(group) && Array.isArray(group.items) ? group.items.length : 0),
        0,
      )
  return t('webdav:conflicts.values.wallpaperCount', { count })
}

function displayUi(value: JsonValue, t: ConflictTranslator): string {
  if (!isJsonObject(value)) return t('webdav:conflicts.values.changed')
  const values = [
    value.language === undefined ? undefined : displayLanguage(value.language),
    value.colorMode === undefined ? undefined : displayColorMode(value.colorMode, t),
  ].filter((item): item is string => Boolean(item))
  return values.join(' · ') || t('webdav:conflicts.values.changed')
}

function displayScope(value: JsonValue, t: ConflictTranslator): string {
  if (!isJsonObject(value)) return t('webdav:conflicts.values.changed')
  const enabled = Object.values(value).filter((item) => item === true).length
  return t('webdav:conflicts.values.enabledScopeCount', { count: enabled })
}

function displayPrimitive(value: JsonValue, t: ConflictTranslator): string {
  if (typeof value === 'boolean')
    return t(value ? 'webdav:conflicts.values.enabled' : 'webdav:conflicts.values.disabled')
  if (typeof value === 'string' || typeof value === 'number') return shorten(String(value))
  return t('webdav:conflicts.values.changed')
}

function displayColorMode(value: JsonValue, t: ConflictTranslator): string {
  const keys: Record<string, string> = {
    auto: 'theme.mode.system',
    dark: 'theme.mode.alwaysOn',
    light: 'theme.mode.alwaysOff',
  }
  return typeof value === 'string' && keys[value] ? t(keys[value]) : displayPrimitive(value, t)
}

function displayMonetScheme(value: JsonValue, t: ConflictTranslator): string {
  const keys: Record<string, string> = {
    'tonal-spot': 'theme.monet.scheme.tonalSpot',
    neutral: 'theme.monet.scheme.neutral',
    vibrant: 'theme.monet.scheme.vibrant',
    expressive: 'theme.monet.scheme.expressive',
  }
  return typeof value === 'string' && keys[value] ? t(keys[value]) : displayPrimitive(value, t)
}

function displayQuickLinksHoverAnim(value: JsonValue, t: ConflictTranslator): string {
  const keys: Record<string, string> = {
    none: 'quickLinks.hoverAnim.none',
    scale: 'quickLinks.hoverAnim.scale',
    float: 'quickLinks.hoverAnim.float',
  }
  return typeof value === 'string' && keys[value] ? t(keys[value]) : displayPrimitive(value, t)
}

function displayBackgroundType(value: JsonValue, t: ConflictTranslator): string {
  const keys: Record<string, string> = {
    none: 'background.library.solid',
    bing: 'background.bingFrom',
    local: 'background.type.local',
    online: 'background.type.online',
    meadow: 'background.meadow.name',
    beach: 'background.beach.name',
    ocean: 'background.ocean.name',
    map: 'background.map.name',
    cosmos: 'background.cosmos.name',
    rain: 'background.rain.name',
    aura: 'background.aura.name',
  }
  return typeof value === 'string' && keys[value] ? t(keys[value]) : displayPrimitive(value, t)
}

function displayDynamicRandomScope(value: JsonValue, t: ConflictTranslator): string {
  const keys: Record<string, string> = {
    all: 'background.dynamicFilter.all',
    illustrated: 'background.dynamicFilter.illustrated',
    ambient: 'background.dynamicFilter.ambient',
  }
  return typeof value === 'string' && keys[value] ? t(keys[value]) : displayPrimitive(value, t)
}

let cachedLanguageNames: { locale: string; display: Intl.DisplayNames } | undefined

function displayLanguage(value: JsonValue): string {
  if (typeof value !== 'string') return String(value)
  const locale = navigator.language
  if (cachedLanguageNames?.locale !== locale) {
    cachedLanguageNames = {
      locale,
      display: new Intl.DisplayNames([locale], { type: 'language' }),
    }
  }
  return cachedLanguageNames.display.of(value) ?? value
}

function stringField(
  conflict: Pick<SyncConflict, 'base' | 'local' | 'remote'>,
  field: string,
): string | undefined {
  for (const value of [conflict.local, conflict.remote, conflict.base]) {
    if (isJsonObject(value) && typeof value[field] === 'string') return value[field]
  }
  return undefined
}

function isOrderPath(path: string): boolean {
  return (
    path.endsWith('.itemIds') ||
    path.endsWith('.order') ||
    path === 'quickLinks.folderViewOrder' ||
    path === 'quickLinks.rootOrder' ||
    path === 'quickLinks.groupOrder' ||
    path.endsWith('.builtInEngineOrder') ||
    path.endsWith('.hiddenBuiltInEngines') ||
    path.endsWith('.trayAppOrder')
  )
}

function isIconPath(path: string): boolean {
  return path.includes('.favicon') || path.includes('.iconHash') || path.endsWith('.icon')
}

function leafCount(value: JsonValue): number {
  if (Array.isArray(value)) return value.length
  if (!isJsonObject(value)) return 1
  return Object.values(value).reduce<number>((count, item) => count + leafCount(item), 0)
}

function withName(label: string, name: string | undefined): string {
  return name ? `${label} · ${shorten(name)}` : label
}

function displayUrl(value: string): string {
  try {
    const url = new URL(value)
    return shorten(`${url.host}${url.pathname}`)
  } catch {
    return shorten(value)
  }
}

function shorten(value: string): string {
  return value.length > 120 ? `${value.slice(0, 117)}…` : value
}
