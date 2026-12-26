import type { QuickLinksHoverAnim } from '../../enums.ts'

import type { SettingsSchemaV13 } from './v13'

export interface SettingsSchemaV14 extends Omit<
  SettingsSchemaV13,
  'version' | 'quickLinks' | 'perf'
> {
  version: 14
  quickLinks: Omit<SettingsSchemaV13['quickLinks'], 'fallbackToTitleInitial'> & {
    hoverAnim: QuickLinksHoverAnim
  }
  perf: Omit<SettingsSchemaV13['perf'], 'focus'> & {
    focus: SettingsSchemaV13['perf']['focus'] & {
      dim: boolean
    }
  }
}
