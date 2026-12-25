import { isPlainRecord } from '../../json.ts'
import type { SettingsSchemaV13, SettingsSchemaV14 } from '../types'

import type { PartialSettings } from './partial.ts'

export function migrateFromVer13To14(old: SettingsSchemaV13): SettingsSchemaV14
export function migrateFromVer13To14(
  old: PartialSettings<SettingsSchemaV13>,
): PartialSettings<SettingsSchemaV14>
export function migrateFromVer13To14(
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

  return next
}
