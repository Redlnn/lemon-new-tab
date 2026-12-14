import { defaultSettings } from '../default.ts'
import type { SettingsSchemaV11, SettingsSchemaV12 } from '../types'

import type { PartialSettings } from './partial.ts'

export function migrateFromVer11To12(old: SettingsSchemaV11): SettingsSchemaV12
export function migrateFromVer11To12(
  old: PartialSettings<SettingsSchemaV11>,
): PartialSettings<SettingsSchemaV12>
export function migrateFromVer11To12(
  old: PartialSettings<SettingsSchemaV11>,
): PartialSettings<SettingsSchemaV12> {
  const { local: _local, localDark: _localDark, ...background } = old.background ?? {}
  const { random: _random, ...dynamic } = defaultSettings.background.dynamic
  void _local
  void _localDark
  void _random
  return {
    ...old,
    version: 12,
    background: {
      ...background,
      solid: { ...defaultSettings.background.solid },
      rotation: { enabled: false, order: 'random' },
      map: { ...defaultSettings.background.map },
      dynamic,
    },
  }
}
