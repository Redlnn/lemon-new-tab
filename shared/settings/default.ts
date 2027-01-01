import { BUILT_IN_APP_IDS } from '../builtinAppIds.ts'
import {
  BgType,
  ClockWeight,
  DrawerDirection,
  DynamicBgCategory,
  MeadowCharacter,
  MonetScheme,
  QuickLinksHoverAnim,
  RainPendant,
  SortMode,
} from '../enums.ts'
import { BUILT_IN_SEARCH_ENGINE_KEYS } from '../searchEngines.ts'
import { SEARCH_SUGGESTION_PROVIDER_IDS } from '../searchSuggestionProviders.ts'

import { type CURRENT_CONFIG_SCHEMA, CURRENT_CONFIG_VERSION } from './current.ts'

export const defaultSettings = {
  theme: {
    primaryColor: '#f5b800',
    colorfulMode: false,
    monetColor: false,
    monetScheme: MonetScheme.TonalSpot,
    idleHide: false,
    hideClockOnIdle: true,
  },

  clock: {
    enabled: true,

    colorfulNum: true,
    gradient: false,
    // 已退役的 v14 兼容标记；旧配置为 true 时在 normalize 中一次性迁移为显秒/时段开启并归零。
    newStyle: false,
    hour12: false,

    meridiem: {
      show: true,
      followSize: false,
    },

    showDate: true,
    showLunar: true,
    showSeconds: true,

    size: 50,
    dateSize: 14,
    dateGap: 0,
    weight: {
      time: ClockWeight.Black,
      date: ClockWeight.Medium,
    },

    style: {
      shadow: true,
      blink: true,
      transparency: 0,

      invertColor: {
        light: false,
        night: false,
      },
    },
  },
  search: {
    enabled: true,

    expandAlways: false,
    showIconAlways: false,

    suggestionsEnabled: true,
    suggestionProviders: SEARCH_SUGGESTION_PROVIDER_IDS.filter((id) => id !== 'browser-history'),
    browserHistoryLimit: 3,
    suggestionAPI: 'bing',
    engine: 'bing',
    builtInEngineOrder: [...BUILT_IN_SEARCH_ENGINE_KEYS],
    hiddenBuiltInEngines: [],

    openInNewTab: false,
    recordHistory: true,
    leftAlignInput: false,

    style: {
      shadow: true,
      border: false,
    },

    placeholder: '',
    expandWidth: 500,
    borderRadius: 50,
  },
  background: {
    bgType: BgType.Bing,
    showDownloadBtn: false,

    vignette: false,
    parallax: false,

    blur: 0,

    mask: {
      enabled: false,
      light: 'rgba(0, 0, 0, 0.15)',
      night: 'rgba(0, 0, 0, 0.15)',
    },

    pauseOnBlur: true,
    pauseWhenHidden: true,
    fastAnimation: true,

    solid: { light: '#f2f3f5', dark: '#0a0a0a' },
    rotation: { enabled: false, order: 'random' },
    dynamic: {
      random: false,
      randomScope: DynamicBgCategory.All,
      fps: 60,
      navigationCloudSize: 72,
      autoNightTheme: true,
      nightByTime: false,
      disableEntrance: false,
    },
    map: { trains: 5, ships: 4, islands: 3, showNavigationLake: true, navigationLakeSize: 100 },
    ocean: {
      cloudSize: 72,
      cloudCover: 0.3,
      flow: 1,
      showNavigationCloud: true,
      sailboats: 1,
      yachts: 1,
      whales: 1,
      birds: 3,
      waterCaustics: true,
      glintDensity: 100,
    },
    beach: {
      sigma: 85,
      warp: 34,
      shoal: 110,
      shallow: 260,
      palms: 4,
      kayaks: 2,
      restKayaksAtNight: false,
      birds: 3,
      showMainIsland: true,
      waterCaustics: true,
      waterDensity: 100,
      waterTransparency: 90,
      fishSchools: 3,
    },
    meadow: {
      cloudSize: 72,
      cloudCover: 0.3,
      flow: 1,
      showNavigationCloud: true,
      character: MeadowCharacter.Random,
      showCat: true,
      catCount: 2,
      clickToMove: true,
    },
    cosmos: {
      showZodiac: true,
      galaxyBrightness: 1,
      meteorRate: 1,
    },
    rain: {
      fogLevel: 0.65,
      intensity: 1,
      lightCount: 28,
      pendant: RainPendant.TeruBozu,
      showDrops: true,
    },
    aura: {
      orbCount: 3,
      speed: 1.2,
    },
    bing: {
      id: '',
      url: '',
      updateDate: '',
      resolution: '1080p',
      cachedResolution: null,
    },
    online: {
      url: '',
      cache: {
        enabled: false,
        duration: 1, // 默认缓存1小时
        noExpires: false,
      },
    },
  },

  quickLinks: {
    enabled: true,

    showCustomLinks: true,
    topSites: true,
    pinnedIcon: false,
    openInNewTab: false,
    hideAddButton: false,
    paging: true,
    grouping: false,
    folderView: false,
    topSitesFolder: true,
    useScroll: false,
    pagingLoop: false,
    showOnSearchFocus: false,
    hoverAnim: QuickLinksHoverAnim.Scale,

    iconSize: 50,
    iconRatio: 0.5,
    iconBorderRadius: 50,

    style: {
      shadow: true,
      border: false,
    },

    layout: {
      rows: 2,
      columns: 5,
    },

    marginTop: 50,
    spacing: {
      itemGapX: 5,
      itemGapY: 20,
      iconTitleGap: 8,
    },

    title: {
      show: true,
      extraWidth: 35,
      whiteInLightMode: true,
    },
  },

  dock: {
    enabled: false,
    replaceQuickLinks: false,
    groupId: 'default',
    showCustomLinks: true,
    showOtherGroups: false,
    folderCount: 5,
    folderScroll: false,

    topSites: true,
    showOnSearchFocus: true,
    openInNewTab: false,

    limitCount: false,
    maxCount: 10,

    gap: 5,
    iconSize: 40,
    iconRatio: 0.7,
    borderRadius: 15,

    launchpad: {
      enabled: false,
      topSites: true,
      openInNewTab: false,
      iconSize: 72,
      rightClickToOpen: false,
    },
  },

  sync: {
    enabled: false,
  },

  yiyan: {
    enabled: false,
    alwaysShow: true,

    provider: 'jinrishici',
    customLines: '',
    borderRadius: 20,
    bottomOffset: 100,

    style: {
      shadow: true,
      invertColor: {
        light: false,
        night: false,
      },
    },
  },
  perf: {
    ignoreReducedMotion: false,
    ignoreReducedTransparency: false,
    bgSwitchAnim: true,
    dockEnterAnim: true,
    dockScale: true,
    bookmark: {
      transparent: true,
      transparency: 15,
      blur: true,
      blurIntensity: 10,
    },
    dialog: {
      transparent: true,
      transparency: 15,
      blur: true,
      blurIntensity: 10,
      animation: true,
    },
    focus: {
      scale: true,
      blur: true,
      dim: false,
    },
    quickLinks: {
      transparent: true,
      transparency: 60,
      blur: true,
      blurIntensity: 10,
    },
    searchBar: {
      transparent: true,
      transparency: 50,
      blur: true,
      blurIntensity: 10,
      launchAnim: false,
    },
    yiyan: {
      transparent: true,
      transparency: 80,
      blur: true,
      blurIntensity: 10,
      ripple: true,
    },
    actionBtns: {
      blur: true,
      transparent: true,
      transparency: 90,
      blurIntensity: 5,
    },
  },

  layout: {
    mainPosition: {
      type: 'dvh',
      value: 30,
    },
    actionBtnPosition: 'bottom-right',
    actionBtnBorderRadius: 50,
    globalBorderRadius: 20,
    minimalModeOnDoubleClick: false,
    hideClockInMinimal: false,
    showWidgetsBtn: false,
    hiddenTrayApps: [],
    trayAppOrder: [...BUILT_IN_APP_IDS],
  },

  bookmark: {
    direction: DrawerDirection.rtl,
    rightClickToOpen: true,
    showBtn: true,
    defaultSortMode: SortMode.Original,
    drawerWidth: 400,
  },

  // 已退役的 v14 兼容字段；当前固定仅主版本升级时弹窗，不再读取此项。
  hideMajorChangelog: true,
  greetingEnabled: false,
  disableSettingsScrollRestore: false,
  readChangeLog: false,
  faviconCacheEnabled: false,

  pluginVersion: '',
  version: CURRENT_CONFIG_VERSION,
} satisfies CURRENT_CONFIG_SCHEMA
