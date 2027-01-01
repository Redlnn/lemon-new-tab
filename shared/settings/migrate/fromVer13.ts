import { isPlainRecord } from '../../json.ts'
import { normalizeSuggestionProviders } from '../../searchSuggestionProviders.ts'
import { defaultSettings } from '../default.ts'
import type { SettingsSchemaV13, SettingsSchemaV14 } from '../types'

import type { PartialSettings } from './partial.ts'

/** 同步迁移仅转换实际存在的旧字段，不向缺失字段补入默认值，避免覆盖基线配置。 */
export function migrateSyncFromVer13To14(
  old: PartialSettings<SettingsSchemaV13>,
): PartialSettings<SettingsSchemaV14> {
  const next = {
    ...old,
    version: 14,
  } as PartialSettings<SettingsSchemaV14>

  if (isPlainRecord(old.theme)) {
    const nextTheme = { ...old.theme } as Record<string, unknown>
    if (typeof old.theme.keepClockVisibleOnIdle === 'boolean') {
      nextTheme.hideClockOnIdle = !old.theme.keepClockVisibleOnIdle
    }
    delete nextTheme.keepClockVisibleOnIdle
    next.theme = nextTheme as PartialSettings<SettingsSchemaV14>['theme']
  }

  if (isPlainRecord(old.quickLinks)) {
    const nextQuickLinks = { ...old.quickLinks }
    delete nextQuickLinks.fallbackToTitleInitial
    next.quickLinks = nextQuickLinks as PartialSettings<SettingsSchemaV14>['quickLinks']
  }

  if (isPlainRecord(old.search) && Array.isArray(old.search.suggestionProviders)) {
    next.search = {
      ...old.search,
      suggestionProviders: normalizeSuggestionProviders([
        ...old.search.suggestionProviders,
        'bookmarks',
      ]),
    } as PartialSettings<SettingsSchemaV14>['search']
  }

  return next
}

export function migrateFromVer13To14(old: SettingsSchemaV13): SettingsSchemaV14 {
  const { keepClockVisibleOnIdle, ...restTheme } = old.theme
  const { fallbackToTitleInitial: _fallbackToTitleInitial, ...restQuickLinks } = old.quickLinks
  void _fallbackToTitleInitial
  return {
    ...old,
    version: 14,
    theme: {
      ...restTheme,
      hideClockOnIdle:
        typeof keepClockVisibleOnIdle === 'boolean'
          ? !keepClockVisibleOnIdle
          : defaultSettings.theme.hideClockOnIdle,
    },
    background: {
      ...old.background,
      dynamic: {
        randomScope: defaultSettings.background.dynamic.randomScope,
        ...old.background.dynamic,
      },
      cosmos: structuredClone(defaultSettings.background.cosmos),
      rain: structuredClone(defaultSettings.background.rain),
      aura: structuredClone(defaultSettings.background.aura),
    },
    quickLinks: {
      hoverAnim: defaultSettings.quickLinks.hoverAnim,
      ...restQuickLinks,
    },
    dock: {
      folderScroll: defaultSettings.dock.folderScroll,
      ...old.dock,
    },
    search: {
      ...old.search,
      suggestionProviders: Array.isArray(old.search?.suggestionProviders)
        ? normalizeSuggestionProviders([...old.search.suggestionProviders, 'bookmarks'])
        : [...defaultSettings.search.suggestionProviders],
    },
    yiyan: {
      bottomOffset: defaultSettings.yiyan.bottomOffset,
      ...old.yiyan,
    },
    perf: {
      ignoreReducedMotion: defaultSettings.perf.ignoreReducedMotion,
      ignoreReducedTransparency: defaultSettings.perf.ignoreReducedTransparency,
      ...old.perf,
      focus: {
        dim: defaultSettings.perf.focus.dim,
        ...old.perf.focus,
      },
    },
    layout: {
      hideClockInMinimal: defaultSettings.layout.hideClockInMinimal,
      showWidgetsBtn: defaultSettings.layout.showWidgetsBtn,
      hiddenTrayApps: [...defaultSettings.layout.hiddenTrayApps],
      trayAppOrder: [...defaultSettings.layout.trayAppOrder],
      ...old.layout,
    },
  }
}
