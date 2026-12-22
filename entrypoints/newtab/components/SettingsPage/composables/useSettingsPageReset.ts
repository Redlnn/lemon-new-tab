import { isChinese } from '@/shared/i18n'
import { jsonEquals } from '@/shared/json'
import {
  CAP_BROWSER_HISTORY,
  CAP_REMOTE_FAVICONS,
  CAP_TOP_SITES,
  CAP_YIYAN,
  isFeatureAvailable,
  type PlatformFeatureKey,
} from '@/shared/platform/capabilities'
import { defaultSettings, isSuggestionProviderAvailable, useSettingsStore } from '@/shared/settings'
import { EFFECT_SURFACES } from '@/shared/settings/constraints'

import { currentColorMode, setColorMode } from '@newtab/shared/colorMode'
import { BUILT_IN_SEARCH_ENGINE_KEYS } from '@newtab/shared/search'

import type { SettingsPageKey, SettingsRoute } from './SettingsAsyncViews'

export type ResettableSettingsPage = Exclude<SettingsPageKey, 'webdavSync'>

interface PageResetHandler {
  hasChanges: () => boolean
  reset: () => void
}

type EffectSurfaceKey = (typeof EFFECT_SURFACES)[number]

function isSurfaceAvailable(key: EffectSurfaceKey): boolean {
  const feature: PlatformFeatureKey | undefined =
    key === 'bookmark' ? 'bookmarks' : key === 'yiyan' ? 'yiyan' : undefined
  return feature ? isFeatureAvailable(feature) : true
}

const DEFAULT_SUGGESTION_PROVIDERS = defaultSettings.search.suggestionProviders.filter(
  isSuggestionProviderAvailable,
)

export function isResettableSettingsPage(route: SettingsRoute): route is ResettableSettingsPage {
  return route !== 'menu' && route !== 'webdavSync'
}

export function useSettingsPageReset(page: Ref<ResettableSettingsPage>) {
  const settings = useSettingsStore()

  const bottomDockEnabled = () => settings.dock.enabled && !settings.dock.replaceQuickLinks
  const defaultActionBtnPosition = () =>
    bottomDockEnabled() ? 'top-right' : defaultSettings.layout.actionBtnPosition
  const defaultBookmarkRightClick = () =>
    settings.dock.launchpad.rightClickToOpen ? false : defaultSettings.bookmark.rightClickToOpen

  const handlers: Record<ResettableSettingsPage, PageResetHandler> = {
    theme: {
      hasChanges: () =>
        currentColorMode.value !== 'auto' ||
        settings.theme.monetColor !== defaultSettings.theme.monetColor ||
        settings.theme.monetScheme !== defaultSettings.theme.monetScheme ||
        settings.theme.primaryColor.toLowerCase() !==
          defaultSettings.theme.primaryColor.toLowerCase() ||
        settings.theme.colorfulMode !== defaultSettings.theme.colorfulMode ||
        settings.clock.colorfulNum !== defaultSettings.clock.colorfulNum ||
        settings.clock.gradient !== defaultSettings.clock.gradient ||
        settings.quickLinks.title.whiteInLightMode !==
          defaultSettings.quickLinks.title.whiteInLightMode ||
        !jsonEquals(settings.clock.style.invertColor, defaultSettings.clock.style.invertColor) ||
        (CAP_YIYAN &&
          !jsonEquals(settings.yiyan.style.invertColor, defaultSettings.yiyan.style.invertColor)),
      reset: () => {
        setColorMode('auto')
        settings.theme.monetColor = defaultSettings.theme.monetColor
        settings.theme.monetScheme = defaultSettings.theme.monetScheme
        settings.theme.primaryColor = defaultSettings.theme.primaryColor
        settings.theme.colorfulMode = defaultSettings.theme.colorfulMode
        settings.clock.colorfulNum = defaultSettings.clock.colorfulNum
        settings.clock.gradient = defaultSettings.clock.gradient
        settings.quickLinks.title.whiteInLightMode =
          defaultSettings.quickLinks.title.whiteInLightMode
        settings.clock.style.invertColor = { ...defaultSettings.clock.style.invertColor }
        if (CAP_YIYAN) {
          settings.yiyan.style.invertColor = { ...defaultSettings.yiyan.style.invertColor }
        }
      },
    },

    layout: {
      hasChanges: () =>
        !jsonEquals(settings.layout.mainPosition, defaultSettings.layout.mainPosition) ||
        settings.layout.actionBtnPosition !== defaultActionBtnPosition() ||
        settings.layout.minimalModeOnDoubleClick !==
          defaultSettings.layout.minimalModeOnDoubleClick ||
        settings.theme.idleHide !== defaultSettings.theme.idleHide ||
        settings.theme.keepClockVisibleOnIdle !== defaultSettings.theme.keepClockVisibleOnIdle ||
        settings.search.borderRadius !== defaultSettings.search.borderRadius ||
        (settings.quickLinks.enabled &&
          settings.quickLinks.iconBorderRadius !== defaultSettings.quickLinks.iconBorderRadius) ||
        (bottomDockEnabled() && settings.dock.borderRadius !== defaultSettings.dock.borderRadius) ||
        settings.layout.actionBtnBorderRadius !== defaultSettings.layout.actionBtnBorderRadius ||
        (CAP_YIYAN && settings.yiyan.borderRadius !== defaultSettings.yiyan.borderRadius) ||
        settings.layout.globalBorderRadius !== defaultSettings.layout.globalBorderRadius,
      reset: () => {
        settings.layout.mainPosition = { ...defaultSettings.layout.mainPosition }
        settings.layout.actionBtnPosition = defaultActionBtnPosition()
        settings.layout.minimalModeOnDoubleClick = defaultSettings.layout.minimalModeOnDoubleClick
        settings.theme.idleHide = defaultSettings.theme.idleHide
        settings.theme.keepClockVisibleOnIdle = defaultSettings.theme.keepClockVisibleOnIdle
        settings.search.borderRadius = defaultSettings.search.borderRadius
        if (settings.quickLinks.enabled) {
          settings.quickLinks.iconBorderRadius = defaultSettings.quickLinks.iconBorderRadius
        }
        if (bottomDockEnabled()) {
          settings.dock.borderRadius = defaultSettings.dock.borderRadius
        }
        settings.layout.actionBtnBorderRadius = defaultSettings.layout.actionBtnBorderRadius
        if (CAP_YIYAN) {
          settings.yiyan.borderRadius = defaultSettings.yiyan.borderRadius
        }
        settings.layout.globalBorderRadius = defaultSettings.layout.globalBorderRadius
      },
    },

    clock: {
      hasChanges: () =>
        settings.clock.enabled !== defaultSettings.clock.enabled ||
        settings.clock.newStyle !== defaultSettings.clock.newStyle ||
        settings.clock.hour12 !== defaultSettings.clock.hour12 ||
        settings.clock.showDate !== defaultSettings.clock.showDate ||
        (isChinese.value && settings.clock.showLunar !== defaultSettings.clock.showLunar) ||
        settings.clock.showSeconds !== defaultSettings.clock.showSeconds ||
        !jsonEquals(settings.clock.meridiem, defaultSettings.clock.meridiem) ||
        settings.clock.size !== defaultSettings.clock.size ||
        settings.clock.dateSize !== defaultSettings.clock.dateSize ||
        settings.clock.dateGap !== defaultSettings.clock.dateGap ||
        settings.clock.style.transparency !== defaultSettings.clock.style.transparency ||
        !jsonEquals(settings.clock.weight, defaultSettings.clock.weight) ||
        settings.clock.colorfulNum !== defaultSettings.clock.colorfulNum ||
        settings.clock.gradient !== defaultSettings.clock.gradient ||
        settings.clock.style.shadow !== defaultSettings.clock.style.shadow ||
        settings.clock.style.blink !== defaultSettings.clock.style.blink,
      reset: () => {
        settings.clock.enabled = defaultSettings.clock.enabled
        settings.clock.newStyle = defaultSettings.clock.newStyle
        settings.clock.hour12 = defaultSettings.clock.hour12
        settings.clock.showDate = defaultSettings.clock.showDate
        if (isChinese.value) settings.clock.showLunar = defaultSettings.clock.showLunar
        settings.clock.showSeconds = defaultSettings.clock.showSeconds
        settings.clock.meridiem = { ...defaultSettings.clock.meridiem }
        settings.clock.size = defaultSettings.clock.size
        settings.clock.dateSize = defaultSettings.clock.dateSize
        settings.clock.dateGap = defaultSettings.clock.dateGap
        settings.clock.style.transparency = defaultSettings.clock.style.transparency
        settings.clock.weight = { ...defaultSettings.clock.weight }
        settings.clock.colorfulNum = defaultSettings.clock.colorfulNum
        settings.clock.gradient = defaultSettings.clock.gradient
        settings.clock.style.shadow = defaultSettings.clock.style.shadow
        settings.clock.style.blink = defaultSettings.clock.style.blink
      },
    },

    search: {
      hasChanges: () =>
        settings.search.enabled !== defaultSettings.search.enabled ||
        settings.search.engine !== defaultSettings.search.engine ||
        !jsonEquals(settings.search.builtInEngineOrder, BUILT_IN_SEARCH_ENGINE_KEYS) ||
        settings.search.hiddenBuiltInEngines.length > 0 ||
        settings.search.recordHistory !== defaultSettings.search.recordHistory ||
        settings.search.openInNewTab !== defaultSettings.search.openInNewTab ||
        settings.search.suggestionsEnabled !== defaultSettings.search.suggestionsEnabled ||
        !jsonEquals(
          settings.search.suggestionProviders.filter(isSuggestionProviderAvailable),
          DEFAULT_SUGGESTION_PROVIDERS,
        ) ||
        (CAP_BROWSER_HISTORY &&
          settings.search.browserHistoryLimit !== defaultSettings.search.browserHistoryLimit) ||
        settings.search.suggestionAPI !== defaultSettings.search.suggestionAPI ||
        settings.search.expandAlways !== defaultSettings.search.expandAlways ||
        settings.perf.searchBar.launchAnim !== defaultSettings.perf.searchBar.launchAnim ||
        settings.search.expandWidth !== defaultSettings.search.expandWidth ||
        settings.search.showIconAlways !== defaultSettings.search.showIconAlways ||
        !jsonEquals(settings.search.style, defaultSettings.search.style) ||
        settings.search.leftAlignInput !== defaultSettings.search.leftAlignInput ||
        settings.search.placeholder !== defaultSettings.search.placeholder,
      reset: () => {
        settings.search.enabled = defaultSettings.search.enabled
        settings.search.engine = defaultSettings.search.engine
        settings.search.builtInEngineOrder = [...BUILT_IN_SEARCH_ENGINE_KEYS]
        settings.search.hiddenBuiltInEngines = []
        settings.search.recordHistory = defaultSettings.search.recordHistory
        settings.search.openInNewTab = defaultSettings.search.openInNewTab
        settings.search.suggestionsEnabled = defaultSettings.search.suggestionsEnabled
        settings.search.suggestionProviders = [...DEFAULT_SUGGESTION_PROVIDERS]
        if (CAP_BROWSER_HISTORY) {
          settings.search.browserHistoryLimit = defaultSettings.search.browserHistoryLimit
        }
        settings.search.suggestionAPI = defaultSettings.search.suggestionAPI
        settings.search.expandAlways = defaultSettings.search.expandAlways
        settings.perf.searchBar.launchAnim = defaultSettings.perf.searchBar.launchAnim
        settings.search.expandWidth = defaultSettings.search.expandWidth
        settings.search.showIconAlways = defaultSettings.search.showIconAlways
        settings.search.style = { ...defaultSettings.search.style }
        settings.search.leftAlignInput = defaultSettings.search.leftAlignInput
        settings.search.placeholder = defaultSettings.search.placeholder
      },
    },

    background: {
      hasChanges: () =>
        settings.background.showDownloadBtn !== defaultSettings.background.showDownloadBtn ||
        settings.background.pauseWhenHidden !== defaultSettings.background.pauseWhenHidden ||
        settings.background.pauseOnBlur !== defaultSettings.background.pauseOnBlur ||
        settings.background.fastAnimation !== defaultSettings.background.fastAnimation ||
        settings.background.parallax !== defaultSettings.background.parallax ||
        settings.background.blur !== defaultSettings.background.blur ||
        settings.background.vignette !== defaultSettings.background.vignette ||
        !jsonEquals(settings.background.mask, defaultSettings.background.mask) ||
        !jsonEquals(settings.background.online.cache, defaultSettings.background.online.cache),
      reset: () => {
        settings.background.showDownloadBtn = defaultSettings.background.showDownloadBtn
        settings.background.pauseWhenHidden = defaultSettings.background.pauseWhenHidden
        settings.background.pauseOnBlur = defaultSettings.background.pauseOnBlur
        settings.background.fastAnimation = defaultSettings.background.fastAnimation
        settings.background.parallax = defaultSettings.background.parallax
        settings.background.blur = defaultSettings.background.blur
        settings.background.vignette = defaultSettings.background.vignette
        settings.background.mask = { ...defaultSettings.background.mask }
        settings.background.online.cache = { ...defaultSettings.background.online.cache }
      },
    },

    quickLinks: {
      hasChanges: () =>
        settings.dock.replaceQuickLinks !== defaultSettings.dock.replaceQuickLinks ||
        settings.quickLinks.enabled !== defaultSettings.quickLinks.enabled ||
        settings.quickLinks.showOnSearchFocus !== defaultSettings.quickLinks.showOnSearchFocus ||
        settings.quickLinks.showCustomLinks !== defaultSettings.quickLinks.showCustomLinks ||
        (CAP_TOP_SITES &&
          (settings.quickLinks.topSites !== defaultSettings.quickLinks.topSites ||
            settings.quickLinks.pinnedIcon !== defaultSettings.quickLinks.pinnedIcon ||
            (settings.quickLinks.grouping &&
              settings.quickLinks.topSitesFolder !== defaultSettings.quickLinks.topSitesFolder))) ||
        (settings.quickLinks.grouping &&
          settings.quickLinks.folderView !== defaultSettings.quickLinks.folderView) ||
        settings.quickLinks.useScroll !== defaultSettings.quickLinks.useScroll ||
        settings.quickLinks.paging !== defaultSettings.quickLinks.paging ||
        settings.quickLinks.pagingLoop !== defaultSettings.quickLinks.pagingLoop ||
        settings.quickLinks.openInNewTab !== defaultSettings.quickLinks.openInNewTab ||
        settings.quickLinks.hideAddButton !== defaultSettings.quickLinks.hideAddButton ||
        !jsonEquals(settings.quickLinks.style, defaultSettings.quickLinks.style) ||
        settings.quickLinks.title.show !== defaultSettings.quickLinks.title.show ||
        settings.quickLinks.title.extraWidth !== defaultSettings.quickLinks.title.extraWidth ||
        settings.quickLinks.fallbackToTitleInitial !==
          defaultSettings.quickLinks.fallbackToTitleInitial ||
        settings.quickLinks.hoverAnim !== defaultSettings.quickLinks.hoverAnim ||
        !jsonEquals(settings.quickLinks.layout, defaultSettings.quickLinks.layout) ||
        settings.quickLinks.iconSize !== defaultSettings.quickLinks.iconSize ||
        settings.quickLinks.iconRatio !== defaultSettings.quickLinks.iconRatio ||
        !jsonEquals(settings.quickLinks.spacing, defaultSettings.quickLinks.spacing) ||
        settings.quickLinks.marginTop !== defaultSettings.quickLinks.marginTop,
      reset: () => {
        // 保留 quickLinks.grouping 开关，避免在重置页面偏好时合并并破坏用户的链接分组。
        settings.setDockReplaceQuickLinks(false)
        settings.quickLinks.enabled = defaultSettings.quickLinks.enabled
        settings.quickLinks.showOnSearchFocus = defaultSettings.quickLinks.showOnSearchFocus
        settings.quickLinks.showCustomLinks = defaultSettings.quickLinks.showCustomLinks
        if (CAP_TOP_SITES) {
          settings.quickLinks.topSites = defaultSettings.quickLinks.topSites
          settings.quickLinks.pinnedIcon = defaultSettings.quickLinks.pinnedIcon
          if (settings.quickLinks.grouping) {
            settings.quickLinks.topSitesFolder = defaultSettings.quickLinks.topSitesFolder
          }
        }
        if (settings.quickLinks.grouping) {
          settings.quickLinks.folderView = defaultSettings.quickLinks.folderView
        }
        settings.quickLinks.useScroll = defaultSettings.quickLinks.useScroll
        settings.quickLinks.paging = defaultSettings.quickLinks.paging
        settings.quickLinks.pagingLoop = defaultSettings.quickLinks.pagingLoop
        settings.quickLinks.openInNewTab = defaultSettings.quickLinks.openInNewTab
        settings.quickLinks.hideAddButton = defaultSettings.quickLinks.hideAddButton
        settings.quickLinks.style = { ...defaultSettings.quickLinks.style }
        settings.quickLinks.title.show = defaultSettings.quickLinks.title.show
        settings.quickLinks.title.extraWidth = defaultSettings.quickLinks.title.extraWidth
        settings.quickLinks.fallbackToTitleInitial =
          defaultSettings.quickLinks.fallbackToTitleInitial
        settings.quickLinks.hoverAnim = defaultSettings.quickLinks.hoverAnim
        settings.quickLinks.layout = { ...defaultSettings.quickLinks.layout }
        settings.quickLinks.iconSize = defaultSettings.quickLinks.iconSize
        settings.quickLinks.iconRatio = defaultSettings.quickLinks.iconRatio
        settings.quickLinks.spacing = { ...defaultSettings.quickLinks.spacing }
        settings.quickLinks.marginTop = defaultSettings.quickLinks.marginTop
      },
    },

    dock: {
      hasChanges: () =>
        settings.dock.enabled !== defaultSettings.dock.enabled ||
        settings.dock.replaceQuickLinks !== defaultSettings.dock.replaceQuickLinks ||
        settings.dock.groupId !== defaultSettings.dock.groupId ||
        settings.dock.showCustomLinks !== defaultSettings.dock.showCustomLinks ||
        settings.dock.showOtherGroups !== defaultSettings.dock.showOtherGroups ||
        settings.dock.folderCount !== defaultSettings.dock.folderCount ||
        (CAP_TOP_SITES && settings.dock.topSites !== defaultSettings.dock.topSites) ||
        settings.dock.showOnSearchFocus !== defaultSettings.dock.showOnSearchFocus ||
        settings.dock.openInNewTab !== defaultSettings.dock.openInNewTab ||
        settings.dock.limitCount !== defaultSettings.dock.limitCount ||
        settings.dock.maxCount !== defaultSettings.dock.maxCount ||
        settings.dock.gap !== defaultSettings.dock.gap ||
        settings.dock.iconSize !== defaultSettings.dock.iconSize ||
        settings.dock.iconRatio !== defaultSettings.dock.iconRatio ||
        settings.dock.launchpad.enabled !== defaultSettings.dock.launchpad.enabled ||
        (CAP_TOP_SITES &&
          settings.dock.launchpad.topSites !== defaultSettings.dock.launchpad.topSites) ||
        settings.dock.launchpad.openInNewTab !== defaultSettings.dock.launchpad.openInNewTab ||
        settings.dock.launchpad.iconSize !== defaultSettings.dock.launchpad.iconSize ||
        settings.dock.launchpad.rightClickToOpen !==
          defaultSettings.dock.launchpad.rightClickToOpen ||
        (settings.dock.enabled &&
          (settings.quickLinks.fallbackToTitleInitial !==
            defaultSettings.quickLinks.fallbackToTitleInitial ||
            (settings.quickLinks.grouping &&
              (settings.quickLinks.folderView !== defaultSettings.quickLinks.folderView ||
                (CAP_TOP_SITES &&
                  settings.quickLinks.topSitesFolder !==
                    defaultSettings.quickLinks.topSitesFolder))) ||
            (settings.dock.replaceQuickLinks &&
              settings.quickLinks.marginTop !== defaultSettings.quickLinks.marginTop))),
      reset: () => {
        const wasEnabled = settings.dock.enabled
        const wasReplacing = settings.dock.replaceQuickLinks
        settings.setDockReplaceQuickLinks(false)
        settings.dock.enabled = defaultSettings.dock.enabled
        if (wasReplacing) {
          settings.quickLinks.enabled = defaultSettings.quickLinks.enabled
          settings.quickLinks.marginTop = defaultSettings.quickLinks.marginTop
        }
        settings.dock.groupId = defaultSettings.dock.groupId
        settings.dock.showCustomLinks = defaultSettings.dock.showCustomLinks
        settings.dock.showOtherGroups = defaultSettings.dock.showOtherGroups
        settings.dock.folderCount = defaultSettings.dock.folderCount
        if (CAP_TOP_SITES) settings.dock.topSites = defaultSettings.dock.topSites
        settings.dock.showOnSearchFocus = defaultSettings.dock.showOnSearchFocus
        settings.dock.openInNewTab = defaultSettings.dock.openInNewTab
        settings.dock.limitCount = defaultSettings.dock.limitCount
        settings.dock.maxCount = defaultSettings.dock.maxCount
        settings.dock.gap = defaultSettings.dock.gap
        settings.dock.iconSize = defaultSettings.dock.iconSize
        settings.dock.iconRatio = defaultSettings.dock.iconRatio
        settings.dock.launchpad = { ...defaultSettings.dock.launchpad }
        if (wasEnabled) {
          settings.quickLinks.fallbackToTitleInitial =
            defaultSettings.quickLinks.fallbackToTitleInitial
          if (settings.quickLinks.grouping) {
            settings.quickLinks.folderView = defaultSettings.quickLinks.folderView
            if (CAP_TOP_SITES) {
              settings.quickLinks.topSitesFolder = defaultSettings.quickLinks.topSitesFolder
            }
          }
        }
      },
    },

    bookmarkSidebar: {
      hasChanges: () =>
        settings.bookmark.direction !== defaultSettings.bookmark.direction ||
        settings.bookmark.showBtn !== defaultSettings.bookmark.showBtn ||
        settings.bookmark.defaultSortMode !== defaultSettings.bookmark.defaultSortMode ||
        settings.bookmark.rightClickToOpen !== defaultBookmarkRightClick(),
      reset: () => {
        settings.bookmark.direction = defaultSettings.bookmark.direction
        settings.bookmark.showBtn = defaultSettings.bookmark.showBtn
        settings.bookmark.defaultSortMode = defaultSettings.bookmark.defaultSortMode
        settings.bookmark.rightClickToOpen = defaultBookmarkRightClick()
      },
    },

    yiyan: {
      hasChanges: () =>
        settings.yiyan.enabled !== isChinese.value ||
        settings.yiyan.alwaysShow !== defaultSettings.yiyan.alwaysShow ||
        settings.yiyan.style.shadow !== defaultSettings.yiyan.style.shadow ||
        settings.yiyan.provider !== defaultSettings.yiyan.provider,
      reset: () => {
        // 保留用户自填的 customLines，仅恢复显示与内容源偏好。
        settings.yiyan.enabled = isChinese.value
        settings.yiyan.alwaysShow = defaultSettings.yiyan.alwaysShow
        settings.yiyan.style.shadow = defaultSettings.yiyan.style.shadow
        settings.yiyan.provider = defaultSettings.yiyan.provider
      },
    },

    performance: {
      hasChanges: () =>
        EFFECT_SURFACES.some((key) => {
          if (!isSurfaceAvailable(key)) return false
          const cur = settings.perf[key]
          const def = defaultSettings.perf[key]
          return (
            cur.transparent !== def.transparent ||
            cur.transparency !== def.transparency ||
            cur.blur !== def.blur ||
            cur.blurIntensity !== def.blurIntensity
          )
        }) ||
        settings.perf.bgSwitchAnim !== defaultSettings.perf.bgSwitchAnim ||
        settings.perf.dockEnterAnim !== defaultSettings.perf.dockEnterAnim ||
        settings.perf.dockScale !== defaultSettings.perf.dockScale ||
        !jsonEquals(settings.perf.focus, defaultSettings.perf.focus) ||
        settings.perf.dialog.animation !== defaultSettings.perf.dialog.animation ||
        settings.perf.searchBar.launchAnim !== defaultSettings.perf.searchBar.launchAnim ||
        (CAP_YIYAN && settings.perf.yiyan.ripple !== defaultSettings.perf.yiyan.ripple) ||
        settings.clock.style.transparency !== defaultSettings.clock.style.transparency ||
        settings.clock.style.blink !== defaultSettings.clock.style.blink ||
        settings.background.blur !== defaultSettings.background.blur ||
        settings.background.pauseWhenHidden !== defaultSettings.background.pauseWhenHidden ||
        settings.background.pauseOnBlur !== defaultSettings.background.pauseOnBlur ||
        settings.background.parallax !== defaultSettings.background.parallax ||
        settings.quickLinks.hoverAnim !== defaultSettings.quickLinks.hoverAnim,
      reset: () => {
        for (const key of EFFECT_SURFACES) {
          if (!isSurfaceAvailable(key)) continue
          const def = defaultSettings.perf[key]
          settings.perf[key].transparent = def.transparent
          settings.perf[key].transparency = def.transparency
          settings.perf[key].blur = def.blur
          settings.perf[key].blurIntensity = def.blurIntensity
        }
        settings.perf.bgSwitchAnim = defaultSettings.perf.bgSwitchAnim
        settings.perf.dockEnterAnim = defaultSettings.perf.dockEnterAnim
        settings.perf.dockScale = defaultSettings.perf.dockScale
        settings.perf.focus = { ...defaultSettings.perf.focus }
        settings.perf.dialog.animation = defaultSettings.perf.dialog.animation
        settings.perf.searchBar.launchAnim = defaultSettings.perf.searchBar.launchAnim
        if (CAP_YIYAN) settings.perf.yiyan.ripple = defaultSettings.perf.yiyan.ripple
        settings.clock.style.transparency = defaultSettings.clock.style.transparency
        settings.clock.style.blink = defaultSettings.clock.style.blink
        settings.background.blur = defaultSettings.background.blur
        settings.background.pauseWhenHidden = defaultSettings.background.pauseWhenHidden
        settings.background.pauseOnBlur = defaultSettings.background.pauseOnBlur
        settings.background.parallax = defaultSettings.background.parallax
        settings.quickLinks.hoverAnim = defaultSettings.quickLinks.hoverAnim
      },
    },

    other: {
      hasChanges: () =>
        settings.hideMajorChangelog !== defaultSettings.hideMajorChangelog ||
        settings.greetingEnabled !== defaultSettings.greetingEnabled ||
        settings.disableSettingsScrollRestore !== defaultSettings.disableSettingsScrollRestore ||
        (CAP_REMOTE_FAVICONS &&
          settings.faviconCacheEnabled !== defaultSettings.faviconCacheEnabled) ||
        settings.background.online.cache.enabled !==
          defaultSettings.background.online.cache.enabled,
      reset: () => {
        settings.hideMajorChangelog = defaultSettings.hideMajorChangelog
        settings.greetingEnabled = defaultSettings.greetingEnabled
        settings.disableSettingsScrollRestore = defaultSettings.disableSettingsScrollRestore
        if (CAP_REMOTE_FAVICONS) {
          settings.faviconCacheEnabled = defaultSettings.faviconCacheEnabled
        }
        settings.background.online.cache.enabled = defaultSettings.background.online.cache.enabled
      },
    },
  }

  const hasChanges = computed(() => handlers[page.value].hasChanges())

  async function resetCurrentPage() {
    handlers[page.value].reset()
    await settings.save()
  }

  return {
    hasChanges,
    resetCurrentPage,
  }
}
