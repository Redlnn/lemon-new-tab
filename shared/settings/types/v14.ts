import type { BuiltInAppId } from '../../builtinAppIds.ts'
import type { DynamicBgCategory, QuickLinksHoverAnim, RainPendant } from '../../enums.ts'

import type { SettingsSchemaV13 } from './v13'

export interface SettingsSchemaV14 extends Omit<
  SettingsSchemaV13,
  'version' | 'theme' | 'background' | 'quickLinks' | 'dock' | 'yiyan' | 'perf' | 'layout'
> {
  version: 14
  theme: Omit<SettingsSchemaV13['theme'], 'keepClockVisibleOnIdle'> & {
    hideClockOnIdle: boolean
  }
  background: Omit<SettingsSchemaV13['background'], 'dynamic'> & {
    dynamic: SettingsSchemaV13['background']['dynamic'] & {
      randomScope: DynamicBgCategory
    }
    cosmos: {
      showZodiac: boolean
      galaxyBrightness: number
      meteorRate: number
    }
    rain: {
      fogLevel: number
      intensity: number
      lightCount: number
      pendant: RainPendant
      showDrops: boolean
    }
    aura: {
      orbCount: number
      speed: number
    }
  }
  quickLinks: Omit<SettingsSchemaV13['quickLinks'], 'fallbackToTitleInitial'> & {
    hoverAnim: QuickLinksHoverAnim
  }
  dock: SettingsSchemaV13['dock'] & {
    folderScroll: boolean
  }
  yiyan: SettingsSchemaV13['yiyan'] & {
    bottomOffset: number
  }
  perf: Omit<SettingsSchemaV13['perf'], 'focus'> & {
    ignoreReducedMotion: boolean
    ignoreReducedTransparency: boolean
    focus: SettingsSchemaV13['perf']['focus'] & {
      dim: boolean
    }
  }
  layout: SettingsSchemaV13['layout'] & {
    hideClockInMinimal: boolean
    showWidgetsBtn: boolean
    hiddenTrayApps: BuiltInAppId[]
    trayAppOrder: BuiltInAppId[]
  }
}
