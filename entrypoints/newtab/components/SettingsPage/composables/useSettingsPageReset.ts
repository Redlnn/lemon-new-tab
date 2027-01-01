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
import {
  systemPrefersReducedMotion,
  systemPrefersReducedTransparency,
} from '@newtab/shared/motion'
import { BUILT_IN_SEARCH_ENGINE_KEYS } from '@newtab/shared/search'

import type { SettingsPageKey, SettingsRoute } from './SettingsAsyncViews'

export type ResettableSettingsPage = Exclude<SettingsPageKey, 'webdavSync'>

interface ResetRule {
  when?: () => boolean
  isChanged: () => boolean
  reset: () => void
}

interface RuleOptions<T> {
  when?: () => boolean
  equals?: (current: T, target: T) => boolean
}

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

function cloneResetValue<T>(value: T): T {
  return value !== null && typeof value === 'object' ? structuredClone(value) : value
}

/** 统一字段的变更检测与重置行为，避免 hasChanges 与 reset 各自维护清单导致漂移。 */
function fieldRule<T>(
  get: () => T,
  set: (value: T) => void,
  defaultValue: T | (() => T),
  options?: RuleOptions<T>,
): ResetRule {
  const resolveDefault = () =>
    typeof defaultValue === 'function' ? (defaultValue as () => T)() : defaultValue
  const equals = options?.equals ?? jsonEquals
  return {
    when: options?.when,
    isChanged: () => !equals(get(), resolveDefault()),
    reset: () => {
      set(cloneResetValue(resolveDefault()))
    },
  }
}

function propRule<T extends object, K extends keyof T>(
  getTarget: () => T,
  key: K,
  defaultValue: T[K] | (() => T[K]),
  options?: RuleOptions<T[K]>,
): ResetRule {
  return fieldRule(
    () => getTarget()[key],
    (value) => {
      getTarget()[key] = value
    },
    defaultValue,
    options,
  )
}

function propRules<T extends object, K extends keyof T>(
  getTarget: () => T,
  defaults: Pick<T, K>,
  keys: readonly K[],
  options?: { when?: () => boolean },
): ResetRule[] {
  return keys.map((key) => propRule(getTarget, key, defaults[key], options))
}

function createPageHandler(rules: readonly ResetRule[]): PageResetHandler {
  return {
    hasChanges: () => rules.some((rule) => (!rule.when || rule.when()) && rule.isChanged()),
    reset: () => {
      // 先按重置前状态快照生效规则，避免前置字段（如 dock.enabled / replaceQuickLinks）重置后跳过关联项。
      const activeRules = rules.filter((rule) => !rule.when || rule.when())
      for (const rule of activeRules) {
        rule.reset()
      }
    },
  }
}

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
    theme: createPageHandler([
      fieldRule(() => currentColorMode.value, setColorMode, 'auto'),
      ...propRules(() => settings.theme, defaultSettings.theme, [
        'monetColor',
        'monetScheme',
        'colorfulMode',
      ]),
      propRule(() => settings.theme, 'primaryColor', defaultSettings.theme.primaryColor, {
        equals: (a, b) => a.toLowerCase() === b.toLowerCase(),
      }),
      ...propRules(() => settings.clock, defaultSettings.clock, ['colorfulNum', 'gradient']),
      propRule(
        () => settings.quickLinks.title,
        'whiteInLightMode',
        defaultSettings.quickLinks.title.whiteInLightMode,
      ),
      propRule(() => settings.clock.style, 'invertColor', defaultSettings.clock.style.invertColor),
      propRule(() => settings.yiyan.style, 'invertColor', defaultSettings.yiyan.style.invertColor, {
        when: () => CAP_YIYAN,
      }),
    ]),

    layout: createPageHandler([
      ...propRules(() => settings.layout, defaultSettings.layout, [
        'mainPosition',
        'minimalModeOnDoubleClick',
        'hideClockInMinimal',
        'actionBtnBorderRadius',
        'globalBorderRadius',
      ]),
      propRule(() => settings.layout, 'actionBtnPosition', defaultActionBtnPosition),
      ...propRules(() => settings.theme, defaultSettings.theme, ['idleHide', 'hideClockOnIdle']),
      propRule(() => settings.search, 'borderRadius', defaultSettings.search.borderRadius),
      propRule(
        () => settings.quickLinks,
        'iconBorderRadius',
        defaultSettings.quickLinks.iconBorderRadius,
        { when: () => settings.quickLinks.enabled },
      ),
      propRule(() => settings.dock, 'borderRadius', defaultSettings.dock.borderRadius, {
        when: bottomDockEnabled,
      }),
      propRule(() => settings.yiyan, 'borderRadius', defaultSettings.yiyan.borderRadius, {
        when: () => CAP_YIYAN,
      }),
    ]),

    clock: createPageHandler([
      ...propRules(() => settings.clock, defaultSettings.clock, [
        'enabled',
        'hour12',
        'showDate',
        'showSeconds',
        'size',
        'dateSize',
        'dateGap',
        'weight',
        'colorfulNum',
        'gradient',
      ]),
      propRule(() => settings.clock.meridiem, 'show', defaultSettings.clock.meridiem.show),
      propRule(() => settings.clock, 'showLunar', defaultSettings.clock.showLunar, {
        when: () => isChinese.value,
      }),
      ...propRules(() => settings.clock.style, defaultSettings.clock.style, [
        'transparency',
        'shadow',
        'blink',
      ]),
    ]),

    search: createPageHandler([
      ...propRules(() => settings.search, defaultSettings.search, [
        'enabled',
        'engine',
        'recordHistory',
        'openInNewTab',
        'suggestionsEnabled',
        'suggestionAPI',
        'expandAlways',
        'expandWidth',
        'showIconAlways',
        'style',
        'leftAlignInput',
        'placeholder',
      ]),
      propRule(
        () => settings.search,
        'builtInEngineOrder',
        () => [...BUILT_IN_SEARCH_ENGINE_KEYS],
      ),
      propRule(
        () => settings.search,
        'hiddenBuiltInEngines',
        () => [],
      ),
      {
        // 仅比较并重置当前平台可用的建议来源，保留从其他平台备份导入的不可用项（如 browser-history）。
        isChanged: () =>
          !jsonEquals(
            settings.search.suggestionProviders.filter(isSuggestionProviderAvailable),
            DEFAULT_SUGGESTION_PROVIDERS,
          ),
        reset: () => {
          const preservedUnavailable = settings.search.suggestionProviders.filter(
            (provider) => !isSuggestionProviderAvailable(provider),
          )
          settings.search.suggestionProviders = [
            ...DEFAULT_SUGGESTION_PROVIDERS,
            ...preservedUnavailable,
          ]
        },
      },
      propRule(
        () => settings.search,
        'browserHistoryLimit',
        defaultSettings.search.browserHistoryLimit,
        { when: () => CAP_BROWSER_HISTORY },
      ),
      propRule(() => settings.perf, 'focus', defaultSettings.perf.focus),
    ]),

    background: createPageHandler([
      ...propRules(() => settings.background, defaultSettings.background, [
        'showDownloadBtn',
        'pauseOnBlur',
        'parallax',
        'blur',
        'vignette',
        'mask',
      ]),
      propRule(() => settings.background.online, 'cache', defaultSettings.background.online.cache),
    ]),

    quickLinks: createPageHandler([
      // 保留 quickLinks.grouping 开关，避免在重置页面偏好时合并并破坏用户的链接分组。
      fieldRule(
        () => settings.dock.replaceQuickLinks,
        (v) => settings.setDockReplaceQuickLinks(v),
        defaultSettings.dock.replaceQuickLinks,
      ),
      ...propRules(() => settings.quickLinks, defaultSettings.quickLinks, [
        'enabled',
        'showOnSearchFocus',
        'showCustomLinks',
        'useScroll',
        'paging',
        'pagingLoop',
        'openInNewTab',
        'hideAddButton',
        'style',
        'hoverAnim',
        'layout',
        'iconSize',
        'iconRatio',
        'spacing',
        'marginTop',
      ]),
      ...propRules(
        () => settings.quickLinks,
        defaultSettings.quickLinks,
        ['topSites', 'pinnedIcon'],
        {
          when: () => CAP_TOP_SITES,
        },
      ),
      propRule(
        () => settings.quickLinks,
        'topSitesFolder',
        defaultSettings.quickLinks.topSitesFolder,
        { when: () => CAP_TOP_SITES && settings.quickLinks.grouping },
      ),
      propRule(() => settings.quickLinks, 'folderView', defaultSettings.quickLinks.folderView, {
        when: () => settings.quickLinks.grouping,
      }),
      ...propRules(() => settings.quickLinks.title, defaultSettings.quickLinks.title, [
        'show',
        'extraWidth',
      ]),
    ]),

    dock: createPageHandler([
      fieldRule(
        () => settings.dock.replaceQuickLinks,
        (v) => settings.setDockReplaceQuickLinks(v),
        defaultSettings.dock.replaceQuickLinks,
      ),
      ...propRules(() => settings.dock, defaultSettings.dock, [
        'enabled',
        'groupId',
        'showCustomLinks',
        'showOtherGroups',
        'folderCount',
        'folderScroll',
        'showOnSearchFocus',
        'openInNewTab',
        'limitCount',
        'maxCount',
        'gap',
        'iconSize',
        'iconRatio',
      ]),
      propRule(() => settings.quickLinks, 'enabled', defaultSettings.quickLinks.enabled, {
        when: () => settings.dock.replaceQuickLinks,
      }),
      propRule(() => settings.dock, 'topSites', defaultSettings.dock.topSites, {
        when: () => CAP_TOP_SITES,
      }),
      ...propRules(() => settings.dock.launchpad, defaultSettings.dock.launchpad, [
        'enabled',
        'openInNewTab',
        'iconSize',
        'rightClickToOpen',
      ]),
      propRule(() => settings.dock.launchpad, 'topSites', defaultSettings.dock.launchpad.topSites, {
        when: () => CAP_TOP_SITES,
      }),
      propRule(() => settings.quickLinks, 'folderView', defaultSettings.quickLinks.folderView, {
        when: () => settings.dock.enabled && settings.quickLinks.grouping,
      }),
      propRule(
        () => settings.quickLinks,
        'topSitesFolder',
        defaultSettings.quickLinks.topSitesFolder,
        { when: () => settings.dock.enabled && settings.quickLinks.grouping && CAP_TOP_SITES },
      ),
      propRule(() => settings.quickLinks, 'marginTop', defaultSettings.quickLinks.marginTop, {
        when: () => settings.dock.enabled && settings.dock.replaceQuickLinks,
      }),
    ]),

    bookmarkSidebar: createPageHandler([
      ...propRules(() => settings.bookmark, defaultSettings.bookmark, [
        'direction',
        'showBtn',
        'defaultSortMode',
      ]),
      propRule(() => settings.bookmark, 'rightClickToOpen', defaultBookmarkRightClick),
    ]),

    yiyan: createPageHandler([
      // 保留用户自填的 customLines，仅恢复显示与内容源偏好。
      ...propRules(() => settings.yiyan, defaultSettings.yiyan, [
        'enabled',
        'alwaysShow',
        'provider',
        'bottomOffset',
      ]),
      propRule(() => settings.yiyan.style, 'shadow', defaultSettings.yiyan.style.shadow),
    ]),

    performance: createPageHandler([
      ...EFFECT_SURFACES.flatMap((key) =>
        propRules(
          () => settings.perf[key],
          defaultSettings.perf[key],
          ['transparent', 'transparency', 'blur', 'blurIntensity'],
          { when: () => isSurfaceAvailable(key) },
        ),
      ),
      propRule(
        () => settings.perf,
        'ignoreReducedMotion',
        defaultSettings.perf.ignoreReducedMotion,
        { when: () => systemPrefersReducedMotion.value },
      ),
      propRule(
        () => settings.perf,
        'ignoreReducedTransparency',
        defaultSettings.perf.ignoreReducedTransparency,
        { when: () => systemPrefersReducedTransparency.value },
      ),
      ...propRules(() => settings.perf, defaultSettings.perf, [
        'bgSwitchAnim',
        'dockEnterAnim',
        'dockScale',
        'focus',
      ]),
      propRule(() => settings.perf.dialog, 'animation', defaultSettings.perf.dialog.animation),
      propRule(() => settings.perf.yiyan, 'ripple', defaultSettings.perf.yiyan.ripple, {
        when: () => CAP_YIYAN,
      }),
      ...propRules(() => settings.clock.style, defaultSettings.clock.style, [
        'transparency',
        'blink',
      ]),
      ...propRules(() => settings.background, defaultSettings.background, [
        'blur',
        'pauseOnBlur',
        'parallax',
      ]),
      propRule(() => settings.quickLinks, 'hoverAnim', defaultSettings.quickLinks.hoverAnim),
    ]),

    other: createPageHandler([
      propRule(() => settings, 'greetingEnabled', defaultSettings.greetingEnabled),
      propRule(() => settings.layout, 'showWidgetsBtn', defaultSettings.layout.showWidgetsBtn),
      propRule(() => settings, 'faviconCacheEnabled', defaultSettings.faviconCacheEnabled, {
        when: () => CAP_REMOTE_FAVICONS,
      }),
      propRule(
        () => settings.background.online.cache,
        'enabled',
        defaultSettings.background.online.cache.enabled,
      ),
    ]),
  }

  const hasChanges = computed(() => handlers[page.value].hasChanges())

  const resetCurrentPage = async () => {
    handlers[page.value].reset()
    await settings.save()
  }

  return {
    hasChanges,
    resetCurrentPage,
  }
}
