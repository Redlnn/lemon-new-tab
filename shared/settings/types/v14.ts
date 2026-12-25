import type { SettingsSchemaV13 } from './v13'

export interface SettingsSchemaV14 extends Omit<SettingsSchemaV13, 'version' | 'quickLinks'> {
  version: 14
  quickLinks: Omit<SettingsSchemaV13['quickLinks'], 'fallbackToTitleInitial'>
}
