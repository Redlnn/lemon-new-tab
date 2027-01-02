import { hasAllHostPermission } from '@platform/features'

import {
  BgType,
  ClockWeight,
  isDynamicBgType,
  MonetScheme,
  QuickLinksHoverAnim,
} from '@/shared/enums'
import { jsonEquals } from '@/shared/json'
import { CAP_PERMISSIONS, CAP_YIYAN } from '@/shared/platform/capabilities'
import { defaultSettings, useSettingsStore } from '@/shared/settings'
import type { ActionBtnPosition, MainPositionType } from '@/shared/settings/types'

import { useLocalWallpaperStore } from '@newtab/shared/wallpaper'

export type AppearancePresetGroup = 'wide' | 'narrow'

export function getAppearancePresetGroup(width: number, height: number): AppearancePresetGroup {
  return width < 640 || width < height ? 'narrow' : 'wide'
}

export type AppearancePresetId =
  | 'classic'
  | 'desktopDock'
  | 'softMonet'
  | 'minimalGallery'
  | 'workbench'
  | 'oneHandBottom'
  | 'mobileGrid'
  | 'lockscreenPoster'
  | 'compactIcons'

interface SurfacePerfPatch {
  transparent: boolean
  transparency: number
  blur: boolean
  blurIntensity: number
}

export interface AppearancePresetSnapshot {
  theme: {
    monetColor: boolean
    monetScheme: MonetScheme
    colorfulMode: boolean
    idleHide: boolean
    hideClockOnIdle: boolean
  }
  background: {
    vignette: boolean
  }
  layout: {
    mainPosition: {
      type: MainPositionType
      value: number
    }
    actionBtnPosition: ActionBtnPosition
    actionBtnBorderRadius: number
    globalBorderRadius: number
    minimalModeOnDoubleClick: boolean
    hideClockInMinimal: boolean
  }
  clock: {
    enabled: boolean
    colorfulNum: boolean
    gradient: boolean
    showDate: boolean
    size: number
    weight: {
      time: ClockWeight
      date: ClockWeight
    }
    style: {
      shadow: boolean
      blink: boolean
      transparency: number
    }
  }
  search: {
    enabled: boolean
    expandAlways: boolean
    showIconAlways: boolean
    leftAlignInput: boolean
    expandWidth: number
    borderRadius: number
    style: {
      shadow: boolean
      border: boolean
    }
  }
  quickLinks: {
    enabled: boolean
    paging: boolean
    useScroll: boolean
    hoverAnim: QuickLinksHoverAnim
    iconSize: number
    iconBorderRadius: number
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
    }
  }
  dock: {
    enabled: boolean
    replaceQuickLinks: boolean
    limitCount: boolean
    maxCount: number
    gap: number
    iconSize: number
    borderRadius: number
    launchpad: {
      enabled: boolean
    }
  }
  yiyan: {
    enabled: boolean
    alwaysShow: boolean
    borderRadius: number
    bottomOffset: number
  }
  perf: {
    searchBar: SurfacePerfPatch
    quickLinks: SurfacePerfPatch
    yiyan: SurfacePerfPatch
  }
}

export interface AppearancePreset {
  id: AppearancePresetId
  groups: readonly AppearancePresetGroup[]
  nameKey: string
  patch: AppearancePresetSnapshot
}

type AppearanceSettingsSource = Pick<
  ReturnType<typeof useSettingsStore>,
  'theme' | 'background' | 'layout' | 'clock' | 'search' | 'quickLinks' | 'dock' | 'yiyan' | 'perf'
>

export function captureAppearanceSnapshot(
  source: AppearanceSettingsSource,
): AppearancePresetSnapshot {
  return {
    theme: {
      monetColor: source.theme.monetColor,
      monetScheme: source.theme.monetScheme,
      colorfulMode: source.theme.colorfulMode,
      idleHide: source.theme.idleHide,
      hideClockOnIdle: source.theme.hideClockOnIdle,
    },
    background: {
      vignette: source.background.vignette,
    },
    layout: {
      mainPosition: { ...source.layout.mainPosition },
      actionBtnPosition: source.layout.actionBtnPosition,
      actionBtnBorderRadius: source.layout.actionBtnBorderRadius,
      globalBorderRadius: source.layout.globalBorderRadius,
      minimalModeOnDoubleClick: source.layout.minimalModeOnDoubleClick,
      hideClockInMinimal: source.layout.hideClockInMinimal,
    },
    clock: {
      enabled: source.clock.enabled,
      colorfulNum: source.clock.colorfulNum,
      gradient: source.clock.gradient,
      showDate: source.clock.showDate,
      size: source.clock.size,
      weight: { ...source.clock.weight },
      style: {
        shadow: source.clock.style.shadow,
        blink: source.clock.style.blink,
        transparency: source.clock.style.transparency,
      },
    },
    search: {
      enabled: source.search.enabled,
      expandAlways: source.search.expandAlways,
      showIconAlways: source.search.showIconAlways,
      leftAlignInput: source.search.leftAlignInput,
      expandWidth: source.search.expandWidth,
      borderRadius: source.search.borderRadius,
      style: { ...source.search.style },
    },
    quickLinks: {
      enabled: source.quickLinks.enabled,
      paging: source.quickLinks.paging,
      useScroll: source.quickLinks.useScroll,
      hoverAnim: source.quickLinks.hoverAnim,
      iconSize: source.quickLinks.iconSize,
      iconBorderRadius: source.quickLinks.iconBorderRadius,
      style: { ...source.quickLinks.style },
      layout: { ...source.quickLinks.layout },
      marginTop: source.quickLinks.marginTop,
      spacing: { ...source.quickLinks.spacing },
      title: {
        show: source.quickLinks.title.show,
      },
    },
    dock: {
      enabled: source.dock.enabled,
      replaceQuickLinks: source.dock.replaceQuickLinks,
      limitCount: source.dock.limitCount,
      maxCount: source.dock.maxCount,
      gap: source.dock.gap,
      iconSize: source.dock.iconSize,
      borderRadius: source.dock.borderRadius,
      launchpad: {
        enabled: source.dock.launchpad.enabled,
      },
    },
    yiyan: {
      enabled: source.yiyan.enabled,
      alwaysShow: source.yiyan.alwaysShow,
      borderRadius: source.yiyan.borderRadius,
      bottomOffset: source.yiyan.bottomOffset,
    },
    perf: {
      searchBar: {
        transparent: source.perf.searchBar.transparent,
        transparency: source.perf.searchBar.transparency,
        blur: source.perf.searchBar.blur,
        blurIntensity: source.perf.searchBar.blurIntensity,
      },
      quickLinks: {
        transparent: source.perf.quickLinks.transparent,
        transparency: source.perf.quickLinks.transparency,
        blur: source.perf.quickLinks.blur,
        blurIntensity: source.perf.quickLinks.blurIntensity,
      },
      yiyan: {
        transparent: source.perf.yiyan.transparent,
        transparency: source.perf.yiyan.transparency,
        blur: source.perf.yiyan.blur,
        blurIntensity: source.perf.yiyan.blurIntensity,
      },
    },
  }
}

type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K]
}

function mergeDeep<T extends object>(target: T, source?: DeepPartial<T>): T {
  if (!source) return target
  const out = target as Record<string, unknown>
  for (const [key, value] of Object.entries(source)) {
    if (
      value === undefined ||
      key === '__proto__' ||
      key === 'constructor' ||
      key === 'prototype' ||
      !Object.hasOwn(out, key)
    ) {
      continue
    }
    const existing = out[key]
    if (
      value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      existing !== null &&
      typeof existing === 'object' &&
      !Array.isArray(existing)
    ) {
      mergeDeep(existing, value as Record<string, unknown>)
    } else {
      out[key] = value
    }
  }
  return target
}

function definePreset(
  preset: Omit<AppearancePreset, 'patch'> & { patch?: DeepPartial<AppearancePresetSnapshot> },
): AppearancePreset {
  return {
    ...preset,
    patch: mergeDeep(captureAppearanceSnapshot(defaultSettings), preset.patch),
  }
}

export const APPEARANCE_PRESETS: readonly AppearancePreset[] = [
  // ---- 经典（横屏与窄屏通用，全默认视觉与布局） ----
  definePreset({
    id: 'classic',
    groups: ['wide', 'narrow'],
    nameKey: 'theme.presets.items.classic',
  }),

  // ---- 横屏桌面 ----
  definePreset({
    id: 'desktopDock',
    groups: ['wide'],
    nameKey: 'theme.presets.items.desktopDock',
    patch: {
      theme: { monetColor: true, monetScheme: MonetScheme.TonalSpot, colorfulMode: true },
      layout: { mainPosition: { type: 'dvh', value: 28 }, actionBtnPosition: 'top-right' },
      clock: {
        colorfulNum: false,
        size: 60,
        weight: { time: ClockWeight.Bold, date: ClockWeight.Medium },
      },
      search: { expandAlways: true, showIconAlways: true, expandWidth: 540 },
      quickLinks: { enabled: false },
      dock: {
        enabled: true,
        replaceQuickLinks: false,
        gap: 6,
        iconSize: 44,
        borderRadius: 16,
        launchpad: { enabled: true },
      },
      yiyan: { enabled: true, alwaysShow: false },
      perf: {
        searchBar: { transparency: 40, blurIntensity: 12 },
        quickLinks: { transparency: 50, blurIntensity: 12 },
        yiyan: { transparency: 75, blurIntensity: 10 },
      },
    },
  }),
  definePreset({
    id: 'softMonet',
    groups: ['wide'],
    nameKey: 'theme.presets.items.softMonet',
    patch: {
      theme: { monetColor: true, monetScheme: MonetScheme.Vibrant, colorfulMode: true },
      layout: {
        mainPosition: { type: 'dvh', value: 24 },
        globalBorderRadius: 22,
        actionBtnBorderRadius: 34,
      },
      clock: {
        colorfulNum: true,
        gradient: true,
        size: 56,
        weight: { time: ClockWeight.ExtraBold, date: ClockWeight.Medium },
      },
      search: {
        expandAlways: true,
        showIconAlways: true,
        leftAlignInput: true,
        expandWidth: 520,
        borderRadius: 22,
        style: { shadow: true, border: true },
      },
      quickLinks: {
        hoverAnim: QuickLinksHoverAnim.Float,
        iconSize: 54,
        iconBorderRadius: 30,
        marginTop: 46,
        spacing: { itemGapX: 10, itemGapY: 18, iconTitleGap: 8 },
      },
      yiyan: { borderRadius: 22 },
      perf: {
        searchBar: { transparency: 35, blurIntensity: 14 },
        quickLinks: { transparency: 48, blurIntensity: 14 },
        yiyan: { transparency: 72, blurIntensity: 12 },
      },
    },
  }),
  definePreset({
    id: 'minimalGallery',
    groups: ['wide'],
    nameKey: 'theme.presets.items.minimalGallery',
    patch: {
      theme: {
        monetColor: true,
        monetScheme: MonetScheme.Neutral,
        colorfulMode: false,
        idleHide: true,
        hideClockOnIdle: false,
      },
      background: { vignette: true },
      layout: {
        mainPosition: { type: 'dvh', value: 32 },
        minimalModeOnDoubleClick: true,
      },
      clock: {
        colorfulNum: false,
        size: 72,
        weight: { time: ClockWeight.Normal, date: ClockWeight.Normal },
        style: { shadow: true, blink: false, transparency: 8 },
      },
      search: {
        expandAlways: false,
        expandWidth: 460,
        style: { shadow: false, border: true },
      },
      quickLinks: { enabled: false },
      perf: {
        searchBar: { transparency: 65, blurIntensity: 12 },
        quickLinks: { transparency: 65, blurIntensity: 12 },
        yiyan: { transparency: 85, blurIntensity: 10 },
      },
    },
  }),
  definePreset({
    id: 'workbench',
    groups: ['wide'],
    nameKey: 'theme.presets.items.workbench',
    patch: {
      layout: {
        mainPosition: { type: 'dvh', value: 18 },
        globalBorderRadius: 14,
        actionBtnBorderRadius: 24,
      },
      clock: {
        colorfulNum: false,
        size: 46,
        weight: { time: ClockWeight.Bold, date: ClockWeight.Medium },
        style: { shadow: true, blink: false, transparency: 0 },
      },
      search: {
        expandAlways: true,
        showIconAlways: true,
        leftAlignInput: true,
        expandWidth: 580,
        borderRadius: 16,
        style: { shadow: true, border: true },
      },
      quickLinks: {
        iconSize: 48,
        iconBorderRadius: 24,
        style: { shadow: true, border: true },
        layout: { rows: 2, columns: 6 },
        marginTop: 36,
        spacing: { itemGapX: 8, itemGapY: 16, iconTitleGap: 6 },
      },
      yiyan: { enabled: false, alwaysShow: false, borderRadius: 14 },
      perf: {
        searchBar: { transparency: 25, blurIntensity: 10 },
        quickLinks: { transparency: 35, blurIntensity: 10 },
      },
    },
  }),

  // ---- 窄屏竖屏 ----
  definePreset({
    id: 'oneHandBottom',
    groups: ['narrow'],
    nameKey: 'theme.presets.items.oneHandBottom',
    patch: {
      theme: { monetColor: true, monetScheme: MonetScheme.TonalSpot, colorfulMode: true },
      layout: {
        mainPosition: { type: 'bottom-dvh', value: 9 },
        actionBtnPosition: 'top-right',
      },
      clock: {
        colorfulNum: false,
        size: 52,
        weight: { time: ClockWeight.Bold, date: ClockWeight.Medium },
      },
      search: { expandAlways: true, showIconAlways: true, leftAlignInput: true },
      quickLinks: { enabled: false },
      dock: {
        enabled: true,
        replaceQuickLinks: true,
        limitCount: true,
        maxCount: 5,
        gap: 6,
        iconSize: 44,
        borderRadius: 20,
        launchpad: { enabled: true },
      },
      yiyan: { enabled: false, alwaysShow: false },
      perf: {
        searchBar: { transparency: 40, blurIntensity: 12 },
        quickLinks: { transparency: 45, blurIntensity: 12 },
      },
    },
  }),
  definePreset({
    id: 'mobileGrid',
    groups: ['narrow'],
    nameKey: 'theme.presets.items.mobileGrid',
    patch: {
      theme: { monetColor: true, monetScheme: MonetScheme.Vibrant, colorfulMode: true },
      clock: {
        colorfulNum: true,
        size: 50,
        weight: { time: ClockWeight.ExtraBold, date: ClockWeight.Medium },
      },
      search: { expandAlways: true, showIconAlways: true, leftAlignInput: true },
      quickLinks: {
        paging: false,
        useScroll: true,
        iconSize: 52,
        iconBorderRadius: 28,
        layout: { rows: 3, columns: 4 },
        marginTop: 40,
        spacing: { itemGapX: 8, itemGapY: 18, iconTitleGap: 8 },
      },
      perf: {
        searchBar: { transparency: 36, blurIntensity: 12 },
        quickLinks: { transparency: 44, blurIntensity: 12 },
      },
    },
  }),
  definePreset({
    id: 'lockscreenPoster',
    groups: ['narrow'],
    nameKey: 'theme.presets.items.lockscreenPoster',
    patch: {
      theme: { monetColor: true, monetScheme: MonetScheme.Neutral, colorfulMode: false },
      background: { vignette: true },
      layout: {
        mainPosition: { type: 'dvh', value: 16 },
        minimalModeOnDoubleClick: true,
      },
      clock: {
        colorfulNum: true,
        gradient: true,
        size: 64,
        weight: { time: ClockWeight.Medium, date: ClockWeight.Normal },
        style: { shadow: true, blink: false, transparency: 4 },
      },
      search: {
        expandAlways: false,
        expandWidth: 460,
        style: { shadow: false, border: true },
      },
      quickLinks: { enabled: false },
      perf: {
        searchBar: { transparency: 60, blurIntensity: 12 },
        quickLinks: { transparency: 60, blurIntensity: 12 },
        yiyan: { transparency: 85, blurIntensity: 10 },
      },
    },
  }),
  definePreset({
    id: 'compactIcons',
    groups: ['narrow'],
    nameKey: 'theme.presets.items.compactIcons',
    patch: {
      layout: {
        mainPosition: { type: 'dvh', value: 10 },
        globalBorderRadius: 14,
        actionBtnBorderRadius: 24,
      },
      clock: {
        colorfulNum: false,
        showDate: false,
        size: 42,
        weight: { time: ClockWeight.Bold, date: ClockWeight.Medium },
        style: { shadow: true, blink: false, transparency: 0 },
      },
      search: {
        expandAlways: true,
        showIconAlways: true,
        leftAlignInput: true,
        borderRadius: 14,
        style: { shadow: true, border: true },
      },
      quickLinks: {
        iconSize: 46,
        iconBorderRadius: 24,
        style: { shadow: true, border: true },
        layout: { rows: 2, columns: 4 },
        marginTop: 30,
        spacing: { itemGapX: 10, itemGapY: 14, iconTitleGap: 8 },
        title: { show: false },
      },
      yiyan: { enabled: false, alwaysShow: false, borderRadius: 14 },
      perf: {
        searchBar: { transparency: 25, blurIntensity: 10 },
        quickLinks: { transparency: 35, blurIntensity: 10 },
      },
    },
  }),
]

/** 仅在无需额外弹窗申请权限且当前壁纸支持取色时自动开启莫奈，避免破坏视频/未缓存线上壁纸配置。 */
export async function canAutoEnableMonet(
  settings: ReturnType<typeof useSettingsStore>,
): Promise<boolean> {
  const { bgType } = settings.background
  if (bgType === BgType.None || bgType === BgType.Bing || isDynamicBgType(bgType)) return true
  if (bgType === BgType.Local) {
    const library = useLocalWallpaperStore()
    await library.init()
    return [...library.library.light.items, ...library.library.dark.items].some(
      (item) => item.mediaType === 'image',
    )
  }
  if (!settings.background.online.url || !settings.background.online.cache.enabled) return false
  if (!CAP_PERMISSIONS) return true
  return await hasAllHostPermission()
}

export function applyAppearanceSnapshot(
  settings: ReturnType<typeof useSettingsStore>,
  snapshot: AppearancePresetSnapshot,
  options?: { allowMonet?: boolean },
): void {
  const allowMonet = options?.allowMonet ?? true
  if (allowMonet || !snapshot.theme.monetColor) {
    settings.theme.monetColor = snapshot.theme.monetColor
  }
  settings.theme.monetScheme = snapshot.theme.monetScheme
  settings.theme.colorfulMode = snapshot.theme.colorfulMode
  settings.theme.idleHide = snapshot.theme.idleHide
  settings.theme.hideClockOnIdle = snapshot.theme.hideClockOnIdle

  settings.background.vignette = snapshot.background.vignette

  const targetBottomDock = snapshot.dock.enabled && !snapshot.dock.replaceQuickLinks
  const applyDock = () => {
    // 关闭 Dock 时先置 enabled=false，避免内联 Dock 切回非 Dock 预设时瞬时触发 bottomDockEnabled=true 误弹提示
    if (snapshot.dock.enabled) {
      settings.dock.replaceQuickLinks = snapshot.dock.replaceQuickLinks
      settings.dock.enabled = true
    } else {
      settings.dock.enabled = false
      settings.dock.replaceQuickLinks = snapshot.dock.replaceQuickLinks
    }
    settings.dock.limitCount = snapshot.dock.limitCount
    settings.dock.maxCount = snapshot.dock.maxCount
    settings.dock.gap = snapshot.dock.gap
    settings.dock.iconSize = snapshot.dock.iconSize
    settings.dock.borderRadius = snapshot.dock.borderRadius
    settings.dock.launchpad.enabled = snapshot.dock.launchpad.enabled
  }
  const applyLayout = () => {
    settings.layout.mainPosition.type = snapshot.layout.mainPosition.type
    settings.layout.mainPosition.value = snapshot.layout.mainPosition.value
    settings.layout.actionBtnPosition = snapshot.layout.actionBtnPosition
    settings.layout.actionBtnBorderRadius = snapshot.layout.actionBtnBorderRadius
    settings.layout.globalBorderRadius = snapshot.layout.globalBorderRadius
    settings.layout.minimalModeOnDoubleClick = snapshot.layout.minimalModeOnDoubleClick
    settings.layout.hideClockInMinimal = snapshot.layout.hideClockInMinimal
  }
  // 避免触发 App.vue 中底部 Dock 与底部操作按钮互斥的同步 watcher 导致位置被改写或弹出误报提示
  if (targetBottomDock) {
    applyLayout()
    applyDock()
  } else {
    applyDock()
    applyLayout()
  }

  settings.clock.enabled = snapshot.clock.enabled
  settings.clock.colorfulNum = snapshot.clock.colorfulNum
  settings.clock.gradient = snapshot.clock.gradient
  settings.clock.showDate = snapshot.clock.showDate
  settings.clock.size = snapshot.clock.size
  settings.clock.weight.time = snapshot.clock.weight.time
  settings.clock.weight.date = snapshot.clock.weight.date
  settings.clock.style.shadow = snapshot.clock.style.shadow
  settings.clock.style.blink = snapshot.clock.style.blink
  settings.clock.style.transparency = snapshot.clock.style.transparency

  settings.search.enabled = snapshot.search.enabled
  settings.search.expandAlways = snapshot.search.expandAlways
  settings.search.showIconAlways = snapshot.search.showIconAlways
  settings.search.leftAlignInput = snapshot.search.leftAlignInput
  settings.search.expandWidth = snapshot.search.expandWidth
  settings.search.borderRadius = snapshot.search.borderRadius
  settings.search.style.shadow = snapshot.search.style.shadow
  settings.search.style.border = snapshot.search.style.border

  settings.quickLinks.enabled = snapshot.quickLinks.enabled
  settings.quickLinks.paging = snapshot.quickLinks.paging
  settings.quickLinks.useScroll = snapshot.quickLinks.useScroll
  settings.quickLinks.hoverAnim = snapshot.quickLinks.hoverAnim
  settings.quickLinks.iconSize = snapshot.quickLinks.iconSize
  settings.quickLinks.iconBorderRadius = snapshot.quickLinks.iconBorderRadius
  settings.quickLinks.style.shadow = snapshot.quickLinks.style.shadow
  settings.quickLinks.style.border = snapshot.quickLinks.style.border
  settings.quickLinks.layout.rows = snapshot.quickLinks.layout.rows
  settings.quickLinks.layout.columns = snapshot.quickLinks.layout.columns
  settings.quickLinks.marginTop = snapshot.quickLinks.marginTop
  settings.quickLinks.spacing.itemGapX = snapshot.quickLinks.spacing.itemGapX
  settings.quickLinks.spacing.itemGapY = snapshot.quickLinks.spacing.itemGapY
  settings.quickLinks.spacing.iconTitleGap = snapshot.quickLinks.spacing.iconTitleGap
  settings.quickLinks.title.show = snapshot.quickLinks.title.show

  if (CAP_YIYAN) {
    settings.yiyan.enabled = snapshot.yiyan.enabled
    settings.yiyan.alwaysShow = snapshot.yiyan.alwaysShow
    settings.yiyan.borderRadius = snapshot.yiyan.borderRadius
    settings.yiyan.bottomOffset = snapshot.yiyan.bottomOffset
    Object.assign(settings.perf.yiyan, snapshot.perf.yiyan)
  }

  Object.assign(settings.perf.searchBar, snapshot.perf.searchBar)
  Object.assign(settings.perf.quickLinks, snapshot.perf.quickLinks)
}

export function matchesAppearancePreset(
  current: AppearancePresetSnapshot,
  target: AppearancePresetSnapshot,
  options?: { ignoreMonet?: boolean },
): boolean {
  const ignoreMonet = options?.ignoreMonet ?? false
  const normalize = (snap: AppearancePresetSnapshot) => {
    const monetActive = !ignoreMonet && snap.theme.monetColor
    return {
      ...snap,
      theme: monetActive
        ? { ...snap.theme, colorfulMode: false }
        : ignoreMonet
          ? { ...snap.theme, monetColor: false }
          : snap.theme,
      yiyan: CAP_YIYAN ? snap.yiyan : null,
      perf: {
        searchBar: snap.perf.searchBar,
        quickLinks: snap.perf.quickLinks,
        yiyan: CAP_YIYAN ? snap.perf.yiyan : null,
      },
    }
  }
  return jsonEquals(normalize(current), normalize(target))
}

// 仅保存在当前会话内存中，不向设置存储写入任何预设痕迹
const previousSnapshot = shallowRef<AppearancePresetSnapshot | null>(null)

export function useAppearancePresets() {
  const settings = useSettingsStore()
  const monetAvailable = ref(true)

  const refreshMonetAvailability = async () => {
    monetAvailable.value = await canAutoEnableMonet(settings)
  }

  watch(
    () => [
      settings.background.bgType,
      settings.background.online.url,
      settings.background.online.cache.enabled,
    ],
    () => {
      void refreshMonetAvailability()
    },
    { immediate: true },
  )

  const currentSnapshot = computed(() => captureAppearanceSnapshot(settings))

  const activePresetId = computed<AppearancePresetId | null>(() => {
    const snap = currentSnapshot.value
    const matched = APPEARANCE_PRESETS.find((preset) =>
      matchesAppearancePreset(snap, preset.patch, {
        ignoreMonet: preset.patch.theme.monetColor && !monetAvailable.value,
      }),
    )
    return matched?.id ?? null
  })

  const canRestore = computed(
    () =>
      previousSnapshot.value !== null &&
      !matchesAppearancePreset(currentSnapshot.value, previousSnapshot.value),
  )

  const applyPreset = async (preset: AppearancePreset): Promise<void> => {
    const allowMonet = preset.patch.theme.monetColor ? await canAutoEnableMonet(settings) : true
    monetAvailable.value = allowMonet
    if (
      matchesAppearancePreset(currentSnapshot.value, preset.patch, {
        ignoreMonet: preset.patch.theme.monetColor && !allowMonet,
      })
    ) {
      return
    }
    if (!previousSnapshot.value) {
      previousSnapshot.value = captureAppearanceSnapshot(settings)
    }
    applyAppearanceSnapshot(settings, preset.patch, { allowMonet })
    void settings.save().catch((error: unknown) => {
      console.error('[appearance-presets] Failed to save preset:', error)
    })
  }

  const restorePrevious = () => {
    if (!previousSnapshot.value) return
    const snapshot = previousSnapshot.value
    previousSnapshot.value = null
    applyAppearanceSnapshot(settings, snapshot, { allowMonet: true })
    void settings.save().catch((error: unknown) => {
      console.error('[appearance-presets] Failed to restore preset snapshot:', error)
    })
  }

  return {
    activePresetId,
    canRestore,
    applyPreset,
    restorePrevious,
  }
}
