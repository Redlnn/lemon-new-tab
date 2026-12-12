import type { MeadowCharacter } from '../../enums.ts'

import type { SettingsSchemaV12 } from './v12'

export interface SettingsSchemaV13 extends Omit<
  SettingsSchemaV12,
  'version' | 'quickLinks' | 'dock' | 'background'
> {
  version: 13
  quickLinks: SettingsSchemaV12['quickLinks'] & {
    folderView: boolean
    topSitesFolder: boolean
  }
  dock: SettingsSchemaV12['dock'] & {
    showCustomLinks: boolean
  }
  background: Omit<SettingsSchemaV12['background'], 'dynamic' | 'beach' | 'meadow'> & {
    dynamic: SettingsSchemaV12['background']['dynamic'] & {
      random: boolean
    }
    beach: SettingsSchemaV12['background']['beach'] & {
      restKayaksAtNight: boolean
    }
    meadow: Omit<SettingsSchemaV12['background']['meadow'], 'showBoy'> & {
      character: MeadowCharacter
    }
  }
}
