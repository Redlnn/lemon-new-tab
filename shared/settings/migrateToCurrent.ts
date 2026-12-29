import { isPlainRecord } from '../json'
import { migrateWallpaperLibrary } from '../wallpaperLibrary'

import { CURRENT_CONFIG_VERSION, type CURRENT_CONFIG_SCHEMA } from './current'
import {
  migrateFromVer7To8,
  migrateFromVer8To9,
  migrateFromVer9To10,
  migrateFromVer10To11,
  migrateFromVer11To12,
  migrateFromVer12To13,
  migrateFromVer13To14,
} from './migrate'
import { normalizeCurrentSettings } from './normalize'
import type {
  SettingsSchemaV10,
  SettingsSchemaV11,
  SettingsSchemaV12,
  SettingsSchemaV13,
  SettingsSchemaV7,
  SettingsSchemaV8,
  SettingsSchemaV9,
} from './types'

export type MigratableSettings =
  | SettingsSchemaV7
  | SettingsSchemaV8
  | SettingsSchemaV9
  | SettingsSchemaV10
  | SettingsSchemaV11
  | SettingsSchemaV12
  | SettingsSchemaV13
  | CURRENT_CONFIG_SCHEMA

export function isMigratableSettings(value: unknown): value is MigratableSettings {
  return (
    isPlainRecord(value) &&
    typeof value.version === 'number' &&
    Number.isSafeInteger(value.version) &&
    value.version >= 7 &&
    value.version <= CURRENT_CONFIG_VERSION
  )
}

export function migrateSettingsOneVersion(settings: MigratableSettings): MigratableSettings {
  switch (settings.version) {
    case 7:
      return migrateFromVer7To8(settings)
    case 8:
      return migrateFromVer8To9(settings)
    case 9:
      return migrateFromVer9To10(settings)
    case 10:
      return migrateFromVer10To11(settings)
    case 11:
      return migrateFromVer11To12(settings)
    case 12:
      return migrateFromVer12To13(settings)
    case 13:
      return migrateFromVer13To14(settings)
    default:
      throw new Error(`Unsupported config version: ${settings.version}`)
  }
}

function stepSettingsMigration(current: MigratableSettings, label: string): MigratableSettings {
  const previousVersion = current.version
  const next = migrateSettingsOneVersion(current)
  if (next.version <= previousVersion || next.version > CURRENT_CONFIG_VERSION) {
    throw new Error(`Invalid ${label} result: ${previousVersion} -> ${next.version}`)
  }
  return next
}

function finalizeMigratedSettings(
  current: MigratableSettings,
  label: string,
): CURRENT_CONFIG_SCHEMA {
  if (current.version !== CURRENT_CONFIG_VERSION) {
    throw new Error(`Unexpected config version after ${label}: ${current.version}`)
  }
  return normalizeCurrentSettings(current as CURRENT_CONFIG_SCHEMA)
}

export function migrateSettingsToCurrent(settings: MigratableSettings): CURRENT_CONFIG_SCHEMA {
  let current = settings
  while (current.version < CURRENT_CONFIG_VERSION) {
    current = stepSettingsMigration(current, 'migration')
  }
  return finalizeMigratedSettings(current, 'migration')
}

export async function migrateSettingsVer11To12WithWallpaper(
  settings: SettingsSchemaV11,
): Promise<SettingsSchemaV12> {
  await migrateWallpaperLibrary(settings.background)
  return migrateSettingsOneVersion(settings) as SettingsSchemaV12
}

/** 修复 WXT 元数据已前进、但配置值仍停留在旧版本的异常状态。 */
export async function migrateSettingsToCurrentWithWallpaper(
  settings: MigratableSettings,
): Promise<CURRENT_CONFIG_SCHEMA> {
  let current = settings
  while (current.version < CURRENT_CONFIG_VERSION) {
    if (current.version === 11) {
      await migrateWallpaperLibrary(current.background)
    }
    current = stepSettingsMigration(current, 'repair migration')
  }
  return finalizeMigratedSettings(current, 'repair')
}
