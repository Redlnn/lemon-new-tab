import type { ClockWeight } from '@/shared/enums'

import type { SettingsSchemaV8 } from './v8'

type SurfaceEffects = { transparent: boolean; blur: boolean }

export interface SettingsSchemaV9 extends Pick<
  SettingsSchemaV8,
  'sync' | 'hideMajorChangelog' | 'readChangeLog' | 'pluginVersion'
> {
  theme: SettingsSchemaV8['theme'] & { idleHide: boolean }

  // 时钟/时间显示
  clock: {
    enabled: boolean

    colorfulNum: boolean
    newStyle: boolean
    hour12: boolean // 12 小时制

    // AM / PM
    meridiem: {
      show: boolean
      followSize: boolean
    }

    showDate: boolean
    showLunar: boolean
    showSeconds: boolean

    size: number
    weight: {
      time: ClockWeight
      date: ClockWeight
    }

    style: {
      shadow: boolean
      blink: boolean

      invertColor: {
        light: boolean
        night: boolean
      }
    }
  }

  // 搜索相关
  search: Omit<SettingsSchemaV8['search'], 'shadow' | 'launchAnimation'> & {
    style: {
      shadow: boolean
      border: boolean
    }
  }

  // 背景设置
  background: Omit<SettingsSchemaV8['background'], 'mask' | 'online'> & {
    parallax: boolean
    mask: {
      enabled: boolean
      light: string
      night: string
    }
    online: {
      url: string
      cache: {
        enabled: boolean
        duration: number // 缓存时长，单位为小时
        noExpires: boolean
      }
    }
  }

  // 快速访问
  shortcut: {
    enabled: boolean

    topSites: boolean
    pinnedIcon: boolean
    openInNewTab: boolean
    paging: boolean
    showOnSearchFocus: boolean

    iconSize: number
    iconRatio: number

    style: {
      shadow: boolean
      border: boolean
    }

    layout: {
      rows: number
      columns: number
    }

    marginTop: number
    spacing: {
      itemGapX: number
      itemGapY: number
      iconTitleGap: number
    }

    title: {
      show: boolean
      extraWidth: number
      whiteInLightMode: boolean
    }
  }

  // Dock
  dock: {
    enabled: boolean

    topSites: boolean
    showOnSearchFocus: boolean
    openInNewTab: boolean

    limitCount: boolean
    maxCount: number

    gap: number
    iconSize: number
    iconRatio: number

    launchpad: {
      enabled: boolean
      topSites: boolean
      openInNewTab: boolean
    }
  }

  yiyan: Pick<SettingsSchemaV8['yiyan'], 'enabled' | 'alwaysShow' | 'provider'> & {
    style: {
      shadow: boolean
      invertColor: SettingsSchemaV8['yiyan']['invertColor']
    }
  }

  // 性能相关
  perf: {
    bgSwitchAnim: boolean
    dockScale: boolean
    bookmark: SurfaceEffects
    dialog: SurfaceEffects & { animation: boolean }
    focus: {
      scale: boolean
      blur: boolean
    }
    shortcut: SurfaceEffects
    searchBar: SurfaceEffects & { launchAnim: boolean }
    yiyan: SurfaceEffects & { ripple: boolean }
    actionBtns: SurfaceEffects
  }

  // 书签侧边栏
  bookmark: Omit<SettingsSchemaV8['bookmark'], 'hideBtn'> & { showBtn: boolean }
  faviconCacheEnabled: boolean // 图标缓存（需要 *://*/* 权限）
  version: 9
}
