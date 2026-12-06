import type { BgType, ClockWeight, SortMode } from '@/shared/enums'

import type { bingBackground, localBackground } from './type'
import type { SettingsSchemaV7 } from './v7'

export interface SettingsSchemaV8 extends Pick<
  SettingsSchemaV7,
  'sync' | 'yiyan' | 'perf' | 'hideMajorChangelog' | 'readChangeLog' | 'pluginVersion'
> {
  // 主题相关
  theme: Pick<SettingsSchemaV7, 'primaryColor' | 'colorfulMode' | 'monetColor'>

  // 时钟/时间显示
  clock: Omit<SettingsSchemaV7['time'], 'small' | 'enableShadow' | 'blinkingColon'> & {
    size: 'small' | 'medium' | 'large'
    weight: ClockWeight
    meridiemFollowSize: boolean
    shadow: boolean
    blink: boolean
  }

  // 搜索相关
  search: {
    enabled: boolean
    expandAlways: boolean
    showIconAlways: boolean
    suggestionAPI: keyof typeof import('@newtab/shared/search').searchSuggestAPIs
    engine: string
    openInNewTab: boolean
    recordHistory: boolean
    shadow: boolean
    placeholder: string
    launchAnimation: boolean
  }

  // 背景设置
  background: {
    bgType: BgType
    vignette: boolean
    blur: number
    mask: {
      opacity: number
      light: string
      night: string
    }
    pauseOnBlur: boolean // 视频壁纸
    fastAnimation: boolean
    local: localBackground
    localDark: localBackground
    bing: bingBackground
    online: {
      url: string
      cacheEnable: boolean
      cacheDuration: number // 缓存时长，单位为小时
      noExpires: boolean
    }
  }

  // 快速访问
  shortcut: Omit<SettingsSchemaV7['shortcut'], 'enableAreaShadow' | 'showShortcutContainerBg'> & {
    iconMarginBottom: number
    titleExtraWidth: number
  }

  bookmark: SettingsSchemaV7['bookmarkSidebar'] & { defaultSortMode: SortMode }
  version: 8
}
