import { MeadowCharacter } from '../../enums.ts'
import { isPlainRecord } from '../../json.ts'
import { defaultSettings } from '../default.ts'
import type { SettingsSchemaV12, SettingsSchemaV13 } from '../types'

import type { PartialSettings } from './partial.ts'

const MEADOW_CHARACTERS = new Set<unknown>(Object.values(MeadowCharacter))

function transformVer12Meadow(
  meadow: NonNullable<NonNullable<PartialSettings<SettingsSchemaV12>['background']>['meadow']>,
): NonNullable<NonNullable<PartialSettings<SettingsSchemaV13>['background']>['meadow']> {
  const { showBoy, ...restMeadow } = meadow
  if (showBoy === undefined) return { ...restMeadow }
  const character =
    typeof showBoy === 'boolean'
      ? showBoy
        ? MeadowCharacter.Boy
        : MeadowCharacter.None
      : (showBoy as unknown as MeadowCharacter)
  return { ...restMeadow, character }
}

/** 同步迁移仅转换实际存在的旧字段，不向缺失字段补入默认值，避免覆盖基线配置。 */
export function migrateSyncFromVer12To13(
  old: PartialSettings<SettingsSchemaV12>,
): PartialSettings<SettingsSchemaV13> {
  const next = {
    ...old,
    version: 13,
  } as PartialSettings<SettingsSchemaV13>

  if (isPlainRecord(old.background) && isPlainRecord(old.background.meadow)) {
    next.background = {
      ...old.background,
      meadow: transformVer12Meadow(old.background.meadow),
    } as PartialSettings<SettingsSchemaV13>['background']
  }

  return next
}

export function migrateFromVer12To13(old: SettingsSchemaV12): SettingsSchemaV13 {
  const migrated = migrateSyncFromVer12To13(old)
  const meadow = migrated.background?.meadow
  const character = MEADOW_CHARACTERS.has(meadow?.character)
    ? (meadow!.character as MeadowCharacter)
    : defaultSettings.background.meadow.character

  return {
    ...(migrated as unknown as SettingsSchemaV13),
    version: 13,
    theme: {
      monetScheme: defaultSettings.theme.monetScheme,
      ...old.theme,
    },
    clock: {
      dateGap: defaultSettings.clock.dateGap,
      ...old.clock,
    },
    quickLinks: {
      showCustomLinks: defaultSettings.quickLinks.showCustomLinks,
      folderView: defaultSettings.quickLinks.folderView,
      topSitesFolder: defaultSettings.quickLinks.topSitesFolder,
      hoverAnim: defaultSettings.quickLinks.hoverAnim,
      ...old.quickLinks,
    },
    dock: {
      showCustomLinks: defaultSettings.dock.showCustomLinks,
      ...old.dock,
    },
    background: {
      ...old.background,
      dynamic: {
        random: defaultSettings.background.dynamic.random,
        ...old.background.dynamic,
      },
      beach: {
        restKayaksAtNight: defaultSettings.background.beach.restKayaksAtNight,
        ...old.background.beach,
      },
      meadow: {
        ...meadow,
        character,
      } as SettingsSchemaV13['background']['meadow'],
    },
  }
}
