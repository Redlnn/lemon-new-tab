import { MeadowCharacter } from '../../enums.ts'
import { defaultSettings } from '../default.ts'
import type { SettingsSchemaV12, SettingsSchemaV13 } from '../types'

import type { PartialSettings } from './partial.ts'

export function migrateFromVer12To13(old: SettingsSchemaV12): SettingsSchemaV13
export function migrateFromVer12To13(
  old: PartialSettings<SettingsSchemaV12>,
): PartialSettings<SettingsSchemaV13>
export function migrateFromVer12To13(
  old: PartialSettings<SettingsSchemaV12>,
): PartialSettings<SettingsSchemaV13> {
  const next: PartialSettings<SettingsSchemaV13> = {
    ...old,
    version: 13,
  } as PartialSettings<SettingsSchemaV13>

  if (old.quickLinks) {
    next.quickLinks = {
      folderView: defaultSettings.quickLinks.folderView,
      topSitesFolder: defaultSettings.quickLinks.topSitesFolder,
      ...old.quickLinks,
    }
  }

  if (old.dock) {
    next.dock = {
      showCustomLinks: defaultSettings.dock.showCustomLinks,
      ...old.dock,
    }
  }

  if (old.background) {
    const { dynamic, beach, meadow, ...background } = old.background
    const nextBackground: NonNullable<PartialSettings<SettingsSchemaV13>['background']> = {
      ...background,
    }
    if (dynamic) {
      nextBackground.dynamic = {
        random: defaultSettings.background.dynamic.random,
        ...dynamic,
      }
    }
    if (beach) {
      nextBackground.beach = {
        restKayaksAtNight: defaultSettings.background.beach.restKayaksAtNight,
        ...beach,
      }
    }
    if (meadow) {
      const { showBoy, ...restMeadow } = meadow
      nextBackground.meadow = {
        ...restMeadow,
        ...(showBoy !== undefined
          ? { character: showBoy ? MeadowCharacter.Boy : MeadowCharacter.None }
          : {}),
      }
    }
    next.background = nextBackground
  }

  return next
}
