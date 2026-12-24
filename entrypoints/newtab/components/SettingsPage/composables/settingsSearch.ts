import type { TFunction } from 'i18next'

import { isChinese } from '@/shared/i18n'
import {
  CAP_BROWSER_HISTORY,
  CAP_REMOTE_FAVICONS,
  CAP_RETIRED_CLOUD_SYNC,
  CAP_TOP_SITES,
  CAP_YIYAN,
  IS_WEB,
  isFeatureAvailable,
} from '@/shared/platform/capabilities'
import {
  SEARCH_SUGGESTION_PROVIDER_IDS,
  suggestionProviderNameKey,
} from '@/shared/searchSuggestionProviders'
import { isSuggestionProviderAvailable } from '@/shared/settings'
import { SYNC_SCOPE_KEYS, syncScopeLabelKey } from '@/shared/webdavSync/domains'

import { isHasTouchDevice } from '@newtab/shared/touch'

import {
  isSettingsPageDisabled,
  SETTINGS_PAGES,
  type SettingsPageKey,
} from './SettingsAsyncViews'

type TitleSource = string | readonly string[] | ((t: TFunction) => string)
type KeysSource = readonly string[] | (() => readonly string[])

export interface SettingsSearchEntry {
  id: string
  page: SettingsPageKey
  section?: string
  title: TitleSource
  descKeys?: KeysSource
  available?: () => boolean
  fallbackIds?: readonly string[]
}

export interface SettingsSearchMatch {
  id: string
  page: SettingsPageKey
  pageTitle: string
  sectionTitle: string
  title: string
  matchedDesc: string
  fallbackIds: readonly string[]
}

export interface HighlightSegment {
  text: string
  matched: boolean
}

const THEME_COLOR_KEYS = [
  'theme.color.classic.ink',
  'theme.color.classic.ochre',
  'theme.color.classic.crimson',
  'theme.color.classic.orangeRed',
  'theme.color.classic.yamabuki',
  'theme.color.classic.yellowGreen',
  'theme.color.classic.teal',
  'theme.color.classic.antBlue',
  'theme.color.classic.lapisBlue',
  'theme.color.classic.bellflower',
  'theme.color.acgn.miku',
  'theme.color.acgn.luo',
  'theme.color.acgn.mygo',
  'theme.color.acgn.aveMujica',
  'theme.color.acgn.bocchi',
  'theme.color.acgn.kessoku',
  'theme.color.acgn.togeari',
] as const

const WEBDAV_SCOPE_DESC_KEYS = [
  'webdav:scope.summary',
  ...SYNC_SCOPE_KEYS.map((key) => `webdav:${syncScopeLabelKey(key)}`),
] as const

function getAvailableSuggestionProviderKeys(): readonly string[] {
  return SEARCH_SUGGESTION_PROVIDER_IDS.filter(isSuggestionProviderAvailable).map((id) =>
    IS_WEB && id === 'search-history'
      ? 'web:settings.search.providers.searchHistory'
      : `settings:${suggestionProviderNameKey(id)}`,
  )
}

export const SETTINGS_SEARCH_ENTRIES: readonly SettingsSearchEntry[] = [
  // --- Theme ---
  {
    id: 'theme.colorMode',
    page: 'theme',
    section: 'theme.mode.dark',
    title: 'theme.mode.dark',
    descKeys: [
      'theme.mode.system',
      'theme.mode.alwaysOn',
      'theme.mode.alwaysOff',
      'theme.mode.light',
    ],
  },
  {
    id: 'theme.monetColor',
    page: 'theme',
    section: 'appearance',
    title: 'theme.monet.label',
    descKeys: ['theme.monet.desc'],
  },
  {
    id: 'theme.monetScheme',
    page: 'theme',
    section: 'appearance',
    title: 'theme.monet.scheme.label',
    descKeys: [
      'theme.monet.scheme.tonalSpot',
      'theme.monet.scheme.neutral',
      'theme.monet.scheme.vibrant',
      'theme.monet.scheme.expressive',
    ],
    fallbackIds: ['theme.monetColor'],
  },
  {
    id: 'theme.primaryColor',
    page: 'theme',
    section: 'appearance',
    title: 'theme.primaryColor',
    descKeys: THEME_COLOR_KEYS,
  },
  {
    id: 'theme.colorfulMode',
    page: 'theme',
    section: 'appearance',
    title: 'theme.colorful.label',
    descKeys: ['theme.colorful.desc'],
  },
  {
    id: 'theme.clockColorful',
    page: 'theme',
    section: 'display',
    title: 'clock.colorful',
  },
  {
    id: 'theme.clockGradient',
    page: 'theme',
    section: 'display',
    title: 'clock.gradient',
    fallbackIds: ['theme.clockColorful'],
  },
  {
    id: 'theme.quickLinksWhiteInLight',
    page: 'theme',
    section: 'display',
    title: ['quickLinks.title', 'quickLinks.titleWhiteInLight'],
  },
  {
    id: 'theme.clockInvert.light',
    page: 'theme',
    section: 'display',
    title: ['clock.title', 'clock.invertColor.light'],
  },
  {
    id: 'theme.clockInvert.night',
    page: 'theme',
    section: 'display',
    title: ['clock.title', 'clock.invertColor.dark'],
  },
  {
    id: 'theme.yiyanInvert.light',
    page: 'theme',
    section: 'display',
    title: ['yiyan.title', 'clock.invertColor.light'],
    available: () => CAP_YIYAN,
  },
  {
    id: 'theme.yiyanInvert.night',
    page: 'theme',
    section: 'display',
    title: ['yiyan.title', 'clock.invertColor.dark'],
    available: () => CAP_YIYAN,
  },

  // --- Layout ---
  {
    id: 'layout.mainPositionType',
    page: 'layout',
    section: 'position',
    title: 'layout.mainPosition.label',
    descKeys: [
      'layout.mainPosition.center',
      'layout.mainPosition.dvh',
      'layout.mainPosition.px',
      'layout.mainPosition.bottomDvh',
      'layout.mainPosition.bottomPx',
      'layout.mainPosition.bottomNote',
    ],
  },
  {
    id: 'layout.mainPositionValue',
    page: 'layout',
    section: 'position',
    title: 'layout.mainPosition.dvhValue',
    descKeys: [
      'layout.mainPosition.pxValue',
      'layout.mainPosition.bottomDvhValue',
      'layout.mainPosition.bottomPxValue',
    ],
    fallbackIds: ['layout.mainPositionType'],
  },
  {
    id: 'layout.actionBtnPosition',
    page: 'layout',
    section: 'position',
    title: 'layout.actionBtn.label',
    descKeys: [
      'layout.actionBtn.topLeft',
      'layout.actionBtn.topRight',
      'layout.actionBtn.bottomLeft',
      'layout.actionBtn.bottomRight',
    ],
  },
  {
    id: 'layout.minimalModeOnDoubleClick',
    page: 'layout',
    section: 'behavior',
    title: 'layout.minimalModeOnDoubleClick',
  },
  {
    id: 'layout.idleHide',
    page: 'layout',
    section: 'behavior',
    title: 'theme.idleHide',
  },
  {
    id: 'layout.keepClockVisibleOnIdle',
    page: 'layout',
    section: 'behavior',
    title: 'theme.keepClockVisibleOnIdle',
  },
  {
    id: 'layout.searchBorderRadius',
    page: 'layout',
    section: 'radius',
    title: 'search.borderRadius',
  },
  {
    id: 'layout.quickLinksIconBorderRadius',
    page: 'layout',
    section: 'radius',
    title: 'layout.quickLinksIconBorderRadius',
    fallbackIds: ['layout.searchBorderRadius'],
  },
  {
    id: 'layout.dockBorderRadius',
    page: 'layout',
    section: 'radius',
    title: 'layout.dockBorderRadius',
    fallbackIds: ['layout.searchBorderRadius'],
  },
  {
    id: 'layout.actionBtnBorderRadius',
    page: 'layout',
    section: 'radius',
    title: 'layout.actionBtn.borderRadius',
  },
  {
    id: 'layout.yiyanBorderRadius',
    page: 'layout',
    section: 'radius',
    title: 'ext:yiyan.borderRadius',
    available: () => CAP_YIYAN,
  },
  {
    id: 'layout.globalBorderRadius',
    page: 'layout',
    section: 'radius',
    title: 'layout.globalBorderRadius',
  },

  // --- Clock ---
  {
    id: 'clock.enabled',
    page: 'clock',
    section: 'display',
    title: ['clock.title', 'newtab:common.enable'],
  },
  {
    id: 'clock.newStyle',
    page: 'clock',
    section: 'display',
    title: 'clock.newStyle',
    descKeys: ['clock.newStyleDesc'],
    fallbackIds: ['clock.enabled'],
  },
  {
    id: 'clock.hour12',
    page: 'clock',
    section: 'display',
    title: 'clock.hour12',
    fallbackIds: ['clock.enabled'],
  },
  {
    id: 'clock.showDate',
    page: 'clock',
    section: 'display',
    title: 'clock.showDate',
    fallbackIds: ['clock.enabled'],
  },
  {
    id: 'clock.showLunar',
    page: 'clock',
    section: 'display',
    title: 'clock.showLunar',
    available: () => isChinese.value,
    fallbackIds: ['clock.showDate', 'clock.enabled'],
  },
  {
    id: 'clock.showSeconds',
    page: 'clock',
    section: 'display',
    title: 'clock.showSeconds',
    descKeys: ['clock.secondsTip'],
    fallbackIds: ['clock.enabled'],
  },
  {
    id: 'clock.meridiemShow',
    page: 'clock',
    section: 'display',
    title: 'clock.meridiem.show',
    fallbackIds: ['clock.enabled'],
  },
  {
    id: 'clock.meridiemFollowSize',
    page: 'clock',
    section: 'display',
    title: 'clock.meridiem.followSize',
    fallbackIds: ['clock.enabled'],
  },
  {
    id: 'clock.size',
    page: 'clock',
    section: 'appearance',
    title: 'clock.size.title',
    fallbackIds: ['clock.enabled'],
  },
  {
    id: 'clock.dateSize',
    page: 'clock',
    section: 'appearance',
    title: 'clock.dateSize',
    fallbackIds: ['clock.enabled'],
  },
  {
    id: 'clock.dateGap',
    page: 'clock',
    section: 'appearance',
    title: 'clock.dateGap',
    fallbackIds: ['clock.enabled'],
  },
  {
    id: 'clock.transparency',
    page: 'clock',
    section: 'appearance',
    title: 'clock.transparency',
    fallbackIds: ['clock.enabled'],
  },
  {
    id: 'clock.weightTime',
    page: 'clock',
    section: 'appearance',
    title: 'clock.weight.title',
    descKeys: [
      'clock.weight.normal',
      'clock.weight.medium',
      'clock.weight.bold',
      'clock.weight.extraBold',
      'clock.weight.heavy',
      'clock.weight.black',
    ],
    fallbackIds: ['clock.enabled'],
  },
  {
    id: 'clock.weightDate',
    page: 'clock',
    section: 'appearance',
    title: 'clock.weight.dateTitle',
    fallbackIds: ['clock.enabled'],
  },
  {
    id: 'clock.colorfulNum',
    page: 'clock',
    section: 'appearance',
    title: 'clock.colorful',
    fallbackIds: ['clock.enabled'],
  },
  {
    id: 'clock.gradient',
    page: 'clock',
    section: 'appearance',
    title: 'clock.gradient',
    fallbackIds: ['clock.colorfulNum', 'clock.enabled'],
  },
  {
    id: 'clock.shadow',
    page: 'clock',
    section: 'appearance',
    title: 'clock.shadow',
    fallbackIds: ['clock.enabled'],
  },
  {
    id: 'clock.blink',
    page: 'clock',
    section: 'appearance',
    title: 'clock.blink',
    descKeys: ['clock.blinkingTip'],
    fallbackIds: ['clock.enabled'],
  },

  // --- Search ---
  {
    id: 'search.enabled',
    page: 'search',
    section: 'general',
    title: ['search.title', 'newtab:common.enable'],
  },
  {
    id: 'search.defaultSearchEngine',
    page: 'search',
    section: 'general',
    title: 'search.defaultSearchEngine',
    descKeys: ['newtab:customSearchEngine.title', 'search.restoreHiddenEngines'],
    fallbackIds: ['search.enabled'],
  },
  {
    id: 'search.recordHistory',
    page: 'search',
    section: 'behavior',
    title: 'search.recordSearchHistory',
    fallbackIds: ['search.enabled'],
  },
  {
    id: 'search.openInNewTab',
    page: 'search',
    section: 'behavior',
    title: 'common.openInNewTab',
    fallbackIds: ['search.enabled'],
  },
  {
    id: 'search.suggestionsEnabled',
    page: 'search',
    section: 'behavior',
    title: 'search.searchSuggestions',
    fallbackIds: ['search.enabled'],
  },
  {
    id: 'search.suggestionProviders',
    page: 'search',
    section: 'behavior',
    title: 'search.suggestionProviders',
    descKeys: getAvailableSuggestionProviderKeys,
    fallbackIds: ['search.suggestionsEnabled', 'search.enabled'],
  },
  {
    id: 'search.browserHistoryLimit',
    page: 'search',
    section: 'behavior',
    title: 'search.browserHistoryLimit',
    descKeys: ['search.historyPermissionDescription'],
    available: () => CAP_BROWSER_HISTORY,
    fallbackIds: ['search.suggestionProviders', 'search.suggestionsEnabled', 'search.enabled'],
  },
  {
    id: 'search.suggestionAPI',
    page: 'search',
    section: 'behavior',
    title: 'search.searchSuggestionProvider',
    fallbackIds: ['search.suggestionProviders', 'search.suggestionsEnabled', 'search.enabled'],
  },
  {
    id: 'search.expandAlways',
    page: 'search',
    section: 'appearance',
    title: 'search.alwaysExpandSearchBar',
    fallbackIds: ['search.enabled'],
  },
  {
    id: 'search.launchAnim',
    page: 'search',
    section: 'appearance',
    title: 'search.launchAnim',
    fallbackIds: ['search.enabled'],
  },
  {
    id: 'search.expandWidth',
    page: 'search',
    section: 'appearance',
    title: 'search.expandWidth',
    fallbackIds: ['search.enabled'],
  },
  {
    id: 'search.showIconAlways',
    page: 'search',
    section: 'appearance',
    title: 'search.alwaysShowIcon',
    fallbackIds: ['search.enabled'],
  },
  {
    id: 'search.shadow',
    page: 'search',
    section: 'appearance',
    title: 'search.shadow',
    fallbackIds: ['search.enabled'],
  },
  {
    id: 'search.border',
    page: 'search',
    section: 'appearance',
    title: 'search.border',
    fallbackIds: ['search.enabled'],
  },
  {
    id: 'search.leftAlignInput',
    page: 'search',
    section: 'appearance',
    title: 'search.leftAlignInput',
    fallbackIds: ['search.enabled'],
  },
  {
    id: 'search.placeholder',
    page: 'search',
    section: 'appearance',
    title: 'search.placeholder',
    fallbackIds: ['search.enabled'],
  },

  // --- Background ---
  {
    id: 'background.change',
    page: 'background',
    section: 'source',
    title: 'background.change',
    descKeys: [
      'background.bingFrom',
      'background.localMedia',
      'background.type.local',
      'background.type.online',
      'background.dynamic',
      'background.meadow.name',
      'background.beach.name',
      'background.ocean.name',
      'background.map.name',
      'background.library.solid',
      'background.library.rotation',
    ],
  },
  {
    id: 'background.showDownloadBtn',
    page: 'background',
    section: 'source',
    title: 'background.showDownloadBtn',
    descKeys: ['background.showDownloadBtnNote'],
  },
  {
    id: 'background.pauseWhenHidden',
    page: 'background',
    section: 'behavior',
    title: 'background.pauseWhenHidden',
    descKeys: ['background.video.blurTip'],
  },
  {
    id: 'background.pauseOnBlur',
    page: 'background',
    section: 'behavior',
    title: 'background.pauseWhenBlur',
  },
  {
    id: 'background.fastAnimation',
    page: 'background',
    section: 'behavior',
    title: 'background.fasterBgAnim',
  },
  {
    id: 'background.parallax',
    page: 'background',
    section: 'behavior',
    title: 'background.parallax',
  },
  {
    id: 'background.blur',
    page: 'background',
    section: 'appearance',
    title: 'background.blur',
    fallbackIds: ['background.vignette'],
  },
  {
    id: 'background.vignette',
    page: 'background',
    section: 'appearance',
    title: 'background.vignette',
  },
  {
    id: 'background.maskEnable',
    page: 'background',
    section: 'appearance',
    title: 'background.mask.enable',
  },
  {
    id: 'background.maskColor',
    page: 'background',
    section: 'appearance',
    title: 'background.mask.color',
  },
  {
    id: 'background.onlineCache',
    page: 'background',
    section: 'data',
    title: 'background.cache.label',
    descKeys: ['background.cache.disabledTip'],
  },
  {
    id: 'background.cacheNoExpires',
    page: 'background',
    section: 'data',
    title: 'background.cache.noExpires',
  },
  {
    id: 'background.cacheDuration',
    page: 'background',
    section: 'data',
    title: 'background.cache.duration',
  },

  // --- Quick Links ---
  {
    id: 'quickLinks.enabled',
    page: 'quickLinks',
    section: 'general',
    title: ['quickLinks.title', 'newtab:common.enable'],
  },
  {
    id: 'quickLinks.replaceByDock',
    page: 'quickLinks',
    section: 'general',
    title: 'dock.replaceQuickLinks',
  },
  {
    id: 'quickLinks.showOnSearchFocus',
    page: 'quickLinks',
    section: 'general',
    title: 'quickLinks.showOnSearchFocus',
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.showCustomLinks',
    page: 'quickLinks',
    section: 'general',
    title: 'quickLinks.showCustomLinks',
    available: () => CAP_TOP_SITES,
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.topSites',
    page: 'quickLinks',
    section: 'general',
    title: 'quickLinks.topSites',
    available: () => CAP_TOP_SITES,
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.restoreTopSites',
    page: 'quickLinks',
    section: 'general',
    title: 'quickLinks.restoreDefault',
    available: () => CAP_TOP_SITES,
    fallbackIds: ['quickLinks.topSites', 'quickLinks.enabled'],
  },
  {
    id: 'quickLinks.grouping',
    page: 'quickLinks',
    section: 'general',
    title: 'quickLinks.grouping',
    descKeys: ['quickLinks.groupDisplay', 'quickLinks.tabs', 'quickLinks.folders'],
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.topSitesFolder',
    page: 'quickLinks',
    section: 'general',
    title: 'quickLinks.topSitesFolder',
    available: () => CAP_TOP_SITES,
    fallbackIds: ['quickLinks.grouping', 'quickLinks.enabled'],
  },
  {
    id: 'quickLinks.navigationMode',
    page: 'quickLinks',
    section: 'behavior',
    title: 'quickLinks.navigationMode',
    descKeys: ['quickLinks.scrollMode', 'quickLinks.pagingMode'],
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.pinnedIcon',
    page: 'quickLinks',
    section: 'behavior',
    title: 'quickLinks.pinnedIcon',
    available: () => CAP_TOP_SITES,
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.openInNewTab',
    page: 'quickLinks',
    section: 'behavior',
    title: 'common.openInNewTab',
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.hideAddButton',
    page: 'quickLinks',
    section: 'behavior',
    title: 'quickLinks.hideAddButton',
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.pagingLoop',
    page: 'quickLinks',
    section: 'behavior',
    title: 'quickLinks.pagingLoop',
    fallbackIds: ['quickLinks.navigationMode', 'quickLinks.enabled'],
  },
  {
    id: 'quickLinks.shadow',
    page: 'quickLinks',
    section: 'appearance',
    title: 'quickLinks.shadow',
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.border',
    page: 'quickLinks',
    section: 'appearance',
    title: 'quickLinks.border',
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.showTitle',
    page: 'quickLinks',
    section: 'appearance',
    title: 'quickLinks.showTitle',
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.fallbackToTitleInitial',
    page: 'quickLinks',
    section: 'appearance',
    title: 'quickLinks.fallbackToTitleInitial',
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.hoverAnim',
    page: 'quickLinks',
    section: 'appearance',
    title: 'quickLinks.hoverAnim.label',
    descKeys: [
      'quickLinks.hoverAnim.none',
      'quickLinks.hoverAnim.scale',
      'quickLinks.hoverAnim.float',
    ],
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.maxRows',
    page: 'quickLinks',
    section: 'layout',
    title: 'quickLinks.maxRows',
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.maxColumns',
    page: 'quickLinks',
    section: 'layout',
    title: 'quickLinks.maxColumns',
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.iconSize',
    page: 'quickLinks',
    section: 'layout',
    title: 'quickLinks.iconSize',
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.iconRatio',
    page: 'quickLinks',
    section: 'layout',
    title: 'quickLinks.iconRatio',
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.iconTitleGap',
    page: 'quickLinks',
    section: 'layout',
    title: 'quickLinks.spacing.iconTitleGap',
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.titleExtraWidth',
    page: 'quickLinks',
    section: 'layout',
    title: 'quickLinks.titleExtraWidth',
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.itemGapX',
    page: 'quickLinks',
    section: 'layout',
    title: 'quickLinks.spacing.itemGapX',
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.itemGapY',
    page: 'quickLinks',
    section: 'layout',
    title: 'quickLinks.spacing.itemGapY',
    fallbackIds: ['quickLinks.enabled'],
  },
  {
    id: 'quickLinks.marginTop',
    page: 'quickLinks',
    section: 'layout',
    title: 'quickLinks.marginTop',
    fallbackIds: ['quickLinks.enabled'],
  },

  // --- Dock ---
  {
    id: 'dock.enabled',
    page: 'dock',
    section: 'general',
    title: ['dock.title', 'newtab:common.enable'],
    descKeys: ['dock.actionBtnNote'],
  },
  {
    id: 'dock.replaceQuickLinks',
    page: 'dock',
    section: 'general',
    title: 'dock.replaceQuickLinks',
  },
  {
    id: 'dock.openInNewTab',
    page: 'dock',
    section: 'general',
    title: 'common.openInNewTab',
    fallbackIds: ['dock.enabled'],
  },
  {
    id: 'dock.showOnSearchFocus',
    page: 'dock',
    section: 'general',
    title: 'quickLinks.showOnSearchFocus',
    fallbackIds: ['dock.enabled'],
  },
  {
    id: 'dock.showCustomLinks',
    page: 'dock',
    section: 'general',
    title: 'quickLinks.showCustomLinks',
    fallbackIds: ['dock.enabled'],
  },
  {
    id: 'dock.topSites',
    page: 'dock',
    section: 'general',
    title: 'quickLinks.topSites',
    available: () => CAP_TOP_SITES,
    fallbackIds: ['dock.enabled'],
  },
  {
    id: 'dock.restoreTopSites',
    page: 'dock',
    section: 'general',
    title: 'quickLinks.restoreDefault',
    available: () => CAP_TOP_SITES,
    fallbackIds: ['dock.topSites', 'dock.enabled'],
  },
  {
    id: 'dock.fallbackToTitleInitial',
    page: 'dock',
    section: 'general',
    title: 'quickLinks.fallbackToTitleInitial',
    fallbackIds: ['dock.enabled'],
  },
  {
    id: 'dock.grouping',
    page: 'dock',
    section: 'general',
    title: 'quickLinks.grouping',
    fallbackIds: ['dock.enabled'],
  },
  {
    id: 'dock.displayGroup',
    page: 'dock',
    section: 'general',
    title: 'dock.displayGroup',
    fallbackIds: ['dock.grouping', 'dock.enabled'],
  },
  {
    id: 'dock.showOtherGroups',
    page: 'dock',
    section: 'general',
    title: 'dock.showOtherGroups',
    fallbackIds: ['dock.grouping', 'dock.enabled'],
  },
  {
    id: 'dock.folderCount',
    page: 'dock',
    section: 'general',
    title: 'dock.folderCount',
    fallbackIds: ['dock.showOtherGroups', 'dock.grouping', 'dock.enabled'],
  },
  {
    id: 'dock.limitCount',
    page: 'dock',
    section: 'layout',
    title: 'dock.limitCount',
    fallbackIds: ['dock.enabled'],
  },
  {
    id: 'dock.maxCount',
    page: 'dock',
    section: 'layout',
    title: 'dock.maxCount',
    fallbackIds: ['dock.limitCount', 'dock.enabled'],
  },
  {
    id: 'dock.iconSize',
    page: 'dock',
    section: 'layout',
    title: 'quickLinks.iconSize',
    fallbackIds: ['dock.enabled'],
  },
  {
    id: 'dock.iconRatio',
    page: 'dock',
    section: 'layout',
    title: 'quickLinks.iconRatio',
    fallbackIds: ['dock.enabled'],
  },
  {
    id: 'dock.gap',
    page: 'dock',
    section: 'layout',
    title: 'quickLinks.spacing.itemGapX',
    fallbackIds: ['dock.enabled'],
  },
  {
    id: 'dock.marginTop',
    page: 'dock',
    section: 'layout',
    title: 'quickLinks.marginTop',
    fallbackIds: ['dock.replaceQuickLinks', 'dock.enabled'],
  },
  {
    id: 'dock.launchpadShow',
    page: 'dock',
    section: 'dock.launchpad.title',
    title: 'dock.launchpad.show',
    fallbackIds: ['dock.enabled'],
  },
  {
    id: 'dock.launchpadGrouping',
    page: 'dock',
    section: 'dock.launchpad.title',
    title: 'quickLinks.grouping',
    descKeys: ['quickLinks.groupDisplay', 'quickLinks.tabs', 'quickLinks.folders'],
    fallbackIds: ['dock.launchpadShow', 'dock.enabled'],
  },
  {
    id: 'dock.launchpadTopSites',
    page: 'dock',
    section: 'dock.launchpad.title',
    title: 'quickLinks.topSites',
    available: () => CAP_TOP_SITES,
    fallbackIds: ['dock.launchpadShow', 'dock.enabled'],
  },
  {
    id: 'dock.launchpadIconSize',
    page: 'dock',
    section: 'dock.launchpad.title',
    title: 'quickLinks.iconSize',
    fallbackIds: ['dock.launchpadShow', 'dock.enabled'],
  },
  {
    id: 'dock.launchpadFallbackIcon',
    page: 'dock',
    section: 'dock.launchpad.title',
    title: 'quickLinks.fallbackToTitleInitial',
    fallbackIds: ['dock.launchpadShow', 'dock.enabled'],
  },
  {
    id: 'dock.launchpadOpenInNewTab',
    page: 'dock',
    section: 'dock.launchpad.title',
    title: 'common.openInNewTab',
    fallbackIds: ['dock.launchpadShow', 'dock.enabled'],
  },
  {
    id: 'dock.launchpadRightClickToOpen',
    page: 'dock',
    section: 'dock.launchpad.title',
    title: 'common.rightClickToOpen',
    fallbackIds: ['dock.launchpadShow', 'dock.enabled'],
  },

  // --- Bookmark Sidebar ---
  {
    id: 'bookmark.direction',
    page: 'bookmarkSidebar',
    section: 'display',
    title: 'ext:bookmark.direction.title',
    descKeys: ['ext:bookmark.direction.rtl', 'ext:bookmark.direction.ltr'],
  },
  {
    id: 'bookmark.showBtn',
    page: 'bookmarkSidebar',
    section: 'display',
    title: 'ext:bookmark.showBtn',
  },
  {
    id: 'bookmark.defaultSortMode',
    page: 'bookmarkSidebar',
    section: 'behavior',
    title: 'ext:bookmark.defaultSort',
    descKeys: [
      'ext:bookmark.sortMode.origin',
      'ext:bookmark.sortMode.nameAsc',
      'ext:bookmark.sortMode.nameDesc',
      'ext:bookmark.sortMode.createdAsc',
      'ext:bookmark.sortMode.createdDesc',
    ],
  },
  {
    id: 'bookmark.rightClickToOpen',
    page: 'bookmarkSidebar',
    section: 'behavior',
    title: (t) =>
      isHasTouchDevice.value
        ? t('ext:bookmark.swipeOrRightClickToOpen')
        : t('settings:common.rightClickToOpen'),
    descKeys: ['ext:bookmark.rightClickToOpenTip', 'ext:bookmark.swipeOrRightClickToOpenTip'],
  },

  // --- Yiyan ---
  {
    id: 'yiyan.enabled',
    page: 'yiyan',
    section: 'general',
    title: ['yiyan.title', 'newtab:common.enable'],
  },
  {
    id: 'yiyan.alwaysShow',
    page: 'yiyan',
    section: 'general',
    title: 'ext:yiyan.alwaysShow',
    descKeys: ['ext:yiyan.normalyShowTip'],
    fallbackIds: ['yiyan.enabled'],
  },
  {
    id: 'yiyan.shadow',
    page: 'yiyan',
    section: 'general',
    title: 'ext:yiyan.shadow',
    fallbackIds: ['yiyan.enabled'],
  },
  {
    id: 'yiyan.provider',
    page: 'yiyan',
    section: 'source',
    title: 'ext:yiyan.provider',
    descKeys: [
      'ext:yiyan.providers.hitokoto.name',
      'ext:yiyan.providers.jinrishici.name',
      'ext:yiyan.providers.custom.name',
    ],
    fallbackIds: ['yiyan.enabled'],
  },
  {
    id: 'yiyan.customLines',
    page: 'yiyan',
    section: 'source',
    title: 'ext:yiyan.customLinesLabel',
    descKeys: ['ext:yiyan.customLinesNote'],
    fallbackIds: ['yiyan.provider', 'yiyan.enabled'],
  },

  // --- Performance & Effects ---
  {
    id: 'perf.toggleAll',
    page: 'performance',
    section: 'perf.effectsTitle',
    title: ['perf.toggleAll.disable', 'perf.toggleAll.enable'],
    descKeys: ['perf.toggleAll.animation', 'perf.toggleAll.transparent', 'perf.toggleAll.blur'],
  },
  {
    id: 'perf.resetTransparencyAndBlur',
    page: 'performance',
    section: 'perf.effectsTitle',
    title: 'perf.resetTransparencyAndBlur',
  },
  {
    id: 'perf.effect.searchBar',
    page: 'performance',
    section: 'perf.effectsTitle',
    title: 'search.title',
    descKeys: [
      'perf.searchBar.transparent',
      'perf.searchBar.blur',
      'perf.transparency',
      'perf.blurIntensity',
    ],
  },
  {
    id: 'perf.effect.quickLinks',
    page: 'performance',
    section: 'perf.effectsTitle',
    title: (t) => `${t('settings:quickLinks.title')} / Dock`,
    descKeys: [
      'perf.quickLinks.transparent',
      'perf.quickLinks.blur',
      'perf.transparency',
      'perf.blurIntensity',
    ],
  },
  {
    id: 'perf.effect.yiyan',
    page: 'performance',
    section: 'perf.effectsTitle',
    title: 'yiyan.title',
    descKeys: ['perf.yiyan.transparent', 'perf.yiyan.blur'],
    available: () => isFeatureAvailable('yiyan'),
  },
  {
    id: 'perf.effect.bookmark',
    page: 'performance',
    section: 'perf.effectsTitle',
    title: 'bookmark.title',
    descKeys: ['perf.bookmark.transparent', 'perf.bookmark.blur'],
    available: () => isFeatureAvailable('bookmarks'),
  },
  {
    id: 'perf.effect.dialog',
    page: 'performance',
    section: 'perf.effectsTitle',
    title: 'perf.dialog.title',
    descKeys: ['perf.dialog.transparent', 'perf.dialog.blur'],
  },
  {
    id: 'perf.effect.actionBtns',
    page: 'performance',
    section: 'perf.effectsTitle',
    title: 'perf.actionBtns.title',
    descKeys: ['perf.actionBtns.transparent', 'perf.actionBtns.blur'],
  },
  {
    id: 'perf.clockTransparency',
    page: 'performance',
    section: 'perf.effectsTitle',
    title: 'clock.transparency',
  },
  {
    id: 'perf.backgroundBlur',
    page: 'performance',
    section: 'perf.effectsTitle',
    title: 'background.blur',
  },
  {
    id: 'perf.anim.background.pauseWhenHidden',
    page: 'performance',
    section: 'perf.toggleAll.animation',
    title: 'background.pauseWhenHidden',
  },
  {
    id: 'perf.anim.background.pauseWhenBlur',
    page: 'performance',
    section: 'perf.toggleAll.animation',
    title: 'background.pauseWhenBlur',
  },
  {
    id: 'perf.anim.perf.bgSwitchAnim',
    page: 'performance',
    section: 'perf.toggleAll.animation',
    title: 'perf.bgSwitchAnim',
  },
  {
    id: 'perf.anim.perf.focus.scale',
    page: 'performance',
    section: 'perf.toggleAll.animation',
    title: 'perf.focus.scale',
  },
  {
    id: 'perf.anim.perf.focus.blur',
    page: 'performance',
    section: 'perf.toggleAll.animation',
    title: 'perf.focus.blur',
  },
  {
    id: 'perf.anim.background.parallax',
    page: 'performance',
    section: 'perf.toggleAll.animation',
    title: 'background.parallax',
  },
  {
    id: 'perf.anim.clock.blink',
    page: 'performance',
    section: 'perf.toggleAll.animation',
    title: 'clock.blink',
  },
  {
    id: 'perf.anim.search.launchAnim',
    page: 'performance',
    section: 'perf.toggleAll.animation',
    title: 'search.launchAnim',
  },
  {
    id: 'perf.anim.perf.dock.enterAnim',
    page: 'performance',
    section: 'perf.toggleAll.animation',
    title: 'perf.dock.enterAnim',
  },
  {
    id: 'perf.anim.perf.dock.scale',
    page: 'performance',
    section: 'perf.toggleAll.animation',
    title: 'perf.dock.scale',
  },
  {
    id: 'perf.anim.perf.yiyan.ripple',
    page: 'performance',
    section: 'perf.toggleAll.animation',
    title: 'perf.yiyan.ripple',
    available: () => CAP_YIYAN,
  },
  {
    id: 'perf.anim.perf.dialog.animation',
    page: 'performance',
    section: 'perf.toggleAll.animation',
    title: 'perf.dialog.animation',
  },

  // --- WebDAV Sync ---
  {
    id: 'webdav.setup',
    page: 'webdavSync',
    title: 'webdav:setup.title',
    descKeys: ['webdav:empty.title', 'webdav:syncNow', 'webdav:refresh'],
    fallbackIds: ['webdav.status'],
  },
  {
    id: 'webdav.enabled',
    page: 'webdavSync',
    title: 'webdav:enabled',
    fallbackIds: ['webdav.setup', 'webdav.status'],
  },
  {
    id: 'webdav.scope',
    page: 'webdavSync',
    section: 'webdav:scope.title',
    title: 'webdav:scope.title',
    descKeys: WEBDAV_SCOPE_DESC_KEYS,
    fallbackIds: ['webdav.setup', 'webdav.status'],
  },
  {
    id: 'webdav.management',
    page: 'webdavSync',
    section: 'webdav:management.title',
    title: 'webdav:management.title',
    descKeys: [
      'webdav:management.history',
      'webdav:management.devices',
      'webdav:management.storage',
      'webdav:encryption.title',
      'webdav:credentials.title',
    ],
    fallbackIds: ['webdav.setup', 'webdav.status'],
  },
  {
    id: 'webdav.connection',
    page: 'webdavSync',
    title: 'webdav:connectionActions.title',
    descKeys: ['webdav:connectionActions.open', 'webdav:disconnect.title'],
    fallbackIds: ['webdav.setup', 'webdav.status'],
  },
  {
    id: 'webdav.legacy',
    page: 'webdavSync',
    title: 'webdav:legacy.title',
    descKeys: ['webdav:legacy.description'],
    available: () => CAP_RETIRED_CLOUD_SYNC,
  },

  // --- Other ---
  {
    id: 'other.language',
    page: 'other',
    section: 'general',
    title: 'other.language',
  },
  {
    id: 'other.changelog',
    page: 'other',
    section: 'general',
    title: 'other.changelog.label',
    descKeys: ['other.changelog.description'],
  },
  {
    id: 'other.greeting',
    page: 'other',
    section: 'general',
    title: 'other.greeting.label',
    descKeys: () => [
      IS_WEB ? 'web:settings.other.greeting.description' : 'other.greeting.description',
    ],
  },
  {
    id: 'other.disableSettingsScrollRestore',
    page: 'other',
    section: 'general',
    title: 'other.disableSettingsScrollRestore',
  },
  {
    id: 'other.backup',
    page: 'other',
    section: 'data',
    title: (t) =>
      t(IS_WEB ? 'web:settings.other.importExport.backup' : 'settings:other.importExport.backup'),
    descKeys: ['other.importExport.export', 'other.importExport.import'],
  },
  {
    id: 'other.faviconCache',
    page: 'other',
    section: 'data',
    title: 'other.faviconCache.label',
    descKeys: ['other.faviconCache.description'],
    available: () => CAP_REMOTE_FAVICONS,
  },
  {
    id: 'other.onlineWallpaperCache',
    page: 'other',
    section: 'data',
    title: 'background.cache.label',
    descKeys: ['background.cache.disabledTip'],
  },
  {
    id: 'other.purgeIcon',
    page: 'other',
    section: 'danger',
    title: 'other.purge.icon',
    available: () => CAP_REMOTE_FAVICONS,
  },
  {
    id: 'other.purgeWallpaper',
    page: 'other',
    section: 'danger',
    title: 'other.purge.wallpaper',
  },
  {
    id: 'other.purgeData',
    page: 'other',
    section: 'danger',
    title: (t) => t(IS_WEB ? 'web:settings.other.purge.data' : 'settings:other.purge.data'),
    descKeys: () => [IS_WEB ? 'web:settings.other.purge.dataNote' : 'other.purge.dataNote'],
  },
]

function translateKey(t: TFunction, key: string): string {
  return t(key.includes(':') ? key : `settings:${key}`)
}

function resolveTitle(t: TFunction, title: TitleSource): string {
  if (typeof title === 'function') return title(t)
  if (typeof title === 'string') return translateKey(t, title)
  return title
    .map((key) => translateKey(t, key))
    .filter(Boolean)
    .join(' · ')
}

function resolveSectionTitle(t: TFunction, section?: string): string {
  if (!section) return ''
  if (section.includes('.') || section.includes(':')) return translateKey(t, section)
  return t(`settings:common.sections.${section}`)
}

function resolveDescList(t: TFunction, descKeys?: KeysSource): string[] {
  if (!descKeys) return []
  const keys = typeof descKeys === 'function' ? descKeys() : descKeys
  return keys.map((key) => translateKey(t, key)).filter(Boolean)
}

export function tokenizeSearchQuery(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0)
}

export function searchSettingsEntries(
  query: string,
  t: TFunction,
  limit = 40,
): SettingsSearchMatch[] {
  const tokens = tokenizeSearchQuery(query)
  if (tokens.length === 0) return []

  const scored: { match: SettingsSearchMatch; score: number }[] = []

  for (const entry of SETTINGS_SEARCH_ENTRIES) {
    if (isSettingsPageDisabled(entry.page)) continue
    if (entry.available && !entry.available()) continue

    const pageTitle = translateKey(t, SETTINGS_PAGES[entry.page].titleKey)
    const sectionTitle = resolveSectionTitle(t, entry.section)
    const title = resolveTitle(t, entry.title)
    const descs = resolveDescList(t, entry.descKeys)

    const titleLower = title.toLowerCase()
    const pageLower = pageTitle.toLowerCase()
    const sectionLower = sectionTitle.toLowerCase()
    const descLowers = descs.map((d) => d.toLowerCase())

    const combined = `${titleLower}\n${pageLower}\n${sectionLower}\n${descLowers.join('\n')}`
    if (!tokens.every((token) => combined.includes(token))) continue

    let score = 0
    let matchedDesc = ''

    for (const token of tokens) {
      if (titleLower === token) score += 60
      else if (titleLower.startsWith(token)) score += 36
      else if (titleLower.includes(token)) score += 24
      else if (sectionLower.includes(token) || pageLower.includes(token)) score += 12
      else score += 6

      if (!matchedDesc && !titleLower.includes(token)) {
        const hitIdx = descLowers.findIndex((d) => d.includes(token))
        if (hitIdx !== -1) matchedDesc = descs[hitIdx]!
      }
    }

    scored.push({
      score,
      match: {
        id: entry.id,
        page: entry.page,
        pageTitle,
        sectionTitle,
        title,
        matchedDesc,
        fallbackIds: entry.fallbackIds ?? [],
      },
    })
  }

  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, limit).map((item) => item.match)
}

export function splitHighlightSegments(
  text: string,
  tokens: readonly string[],
): HighlightSegment[] {
  if (!text || tokens.length === 0) return [{ text, matched: false }]

  const escaped = [...new Set(tokens)]
    .sort((a, b) => b.length - a.length)
    .map((tk) => tk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi')

  const segments: HighlightSegment[] = []
  let lastIndex = 0
  for (const match of text.matchAll(regex)) {
    const idx = match.index ?? 0
    if (idx > lastIndex) {
      segments.push({ text: text.slice(lastIndex, idx), matched: false })
    }
    segments.push({ text: match[0], matched: true })
    lastIndex = idx + match[0].length
  }
  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), matched: false })
  }
  return segments.length > 0 ? segments : [{ text, matched: false }]
}
