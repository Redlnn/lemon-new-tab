import { defaultSettings } from '../default.ts'
import type { SettingsSchemaV10, SettingsSchemaV11 } from '../types'

import type { PartialSettings } from './partial.ts'

function withSurfaceDefaults<T>(
  previous: T,
  { transparency, blurIntensity }: { transparency: number; blurIntensity: number },
) {
  return { ...previous, transparency, blurIntensity }
}

export function migrateFromVer10To11(old: SettingsSchemaV10): SettingsSchemaV11
export function migrateFromVer10To11(
  old: PartialSettings<SettingsSchemaV10>,
): PartialSettings<SettingsSchemaV11>
export function migrateFromVer10To11(
  old: PartialSettings<SettingsSchemaV10>,
): PartialSettings<SettingsSchemaV11> {
  const { shortcut, perf, ...rest } = old
  const { shortcut: perfShortcut, ...restPerf } = perf ?? {}

  return {
    ...rest,
    theme: {
      ...rest.theme,
      keepClockVisibleOnIdle: defaultSettings.theme.keepClockVisibleOnIdle,
    },
    background: {
      ...rest.background,
      showDownloadBtn: defaultSettings.background.showDownloadBtn,
      bing: {
        ...rest.background?.bing,
        resolution: defaultSettings.background.bing.resolution,
        cachedResolution: rest.background?.bing?.id ? '1080p' : null,
      },
    },
    clock: {
      ...rest.clock,
      dateSize: defaultSettings.clock.dateSize,
      style: {
        ...rest.clock?.style,
        transparency: defaultSettings.clock.style.transparency,
      },
    },
    search: {
      ...rest.search,
      borderRadius: defaultSettings.search.borderRadius,
      builtInEngineOrder: structuredClone(defaultSettings.search.builtInEngineOrder),
      hiddenBuiltInEngines: structuredClone(defaultSettings.search.hiddenBuiltInEngines),
      leftAlignInput: defaultSettings.search.leftAlignInput,
      suggestionsEnabled: defaultSettings.search.suggestionsEnabled,
    },
    quickLinks: {
      ...shortcut,
      iconBorderRadius: defaultSettings.quickLinks.iconBorderRadius,
      fallbackToTitleInitial: defaultSettings.quickLinks.fallbackToTitleInitial,
    },
    bookmark: {
      ...rest.bookmark,
      drawerWidth: defaultSettings.bookmark.drawerWidth,
    },
    dock: {
      ...rest.dock,
      borderRadius: defaultSettings.dock.borderRadius,
      launchpad: {
        ...rest.dock?.launchpad,
        iconSize: defaultSettings.dock.launchpad.iconSize,
        rightClickToOpen: defaultSettings.dock.launchpad.rightClickToOpen,
      },
    },
    yiyan: {
      ...rest.yiyan,
      borderRadius: defaultSettings.yiyan.borderRadius,
    },
    layout: {
      ...rest.layout,
      actionBtnBorderRadius: defaultSettings.layout.actionBtnBorderRadius,
      globalBorderRadius: defaultSettings.layout.globalBorderRadius,
      minimalModeOnDoubleClick: defaultSettings.layout.minimalModeOnDoubleClick,
    },
    perf: {
      ...restPerf,
      bookmark: withSurfaceDefaults(restPerf.bookmark, defaultSettings.perf.bookmark),
      dialog: withSurfaceDefaults(restPerf.dialog, defaultSettings.perf.dialog),
      quickLinks: withSurfaceDefaults(perfShortcut, defaultSettings.perf.quickLinks),
      searchBar: withSurfaceDefaults(restPerf.searchBar, defaultSettings.perf.searchBar),
      yiyan: withSurfaceDefaults(restPerf.yiyan, defaultSettings.perf.yiyan),
      actionBtns: withSurfaceDefaults(restPerf.actionBtns, defaultSettings.perf.actionBtns),
    },
    version: 11,
  }
}
