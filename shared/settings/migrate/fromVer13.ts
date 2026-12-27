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
  const migrated = migrateSyncFromVer13To14(old)
  return {
    ...(migrated as unknown as SettingsSchemaV14),
    version: 14,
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
      ...(migrated.quickLinks as Omit<SettingsSchemaV13['quickLinks'], 'fallbackToTitleInitial'>),
    },
    search: {
      ...old.search,
      suggestionProviders: Array.isArray(old.search?.suggestionProviders)
        ? normalizeSuggestionProviders([...old.search.suggestionProviders, 'bookmarks'])
        : [...defaultSettings.search.suggestionProviders],
    },
    perf: {
      ...old.perf,
      focus: {
        dim: defaultSettings.perf.focus.dim,
        ...old.perf.focus,
      },
    },
    layout: {
      showWidgetsBtn: defaultSettings.layout.showWidgetsBtn,
      hiddenTrayApps: [...defaultSettings.layout.hiddenTrayApps],
      ...old.layout,
    },
  }
}
