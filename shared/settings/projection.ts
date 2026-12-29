import { isBuiltInAppId, normalizeBuiltInAppOrder } from '../builtinAppIds.ts'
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
import { isPlainRecord } from '../json.ts'
import { isBuiltInSearchEngineKey, normalizeBuiltInSearchEngineOrder } from '../searchEngines.ts'
import { normalizeSuggestionProviders } from '../searchSuggestionProviders.ts'

import {
  AURA_ORB_COUNT_RANGE,
  AURA_SPEED_RANGE,
  BEACH_WATER_TRANSPARENCY_RANGE,
  BLUR_RANGE,
  CLOCK_DATE_GAP_RANGE,
  COSMOS_GALAXY_BRIGHTNESS_RANGE,
  COSMOS_METEOR_RATE_RANGE,
  DYNAMIC_FPS_OPTIONS,
  EFFECT_SURFACES,
  OCEAN_GLINT_DENSITY_RANGE,
  RAIN_FOG_LEVEL_RANGE,
  RAIN_INTENSITY_RANGE,
  RAIN_LIGHT_COUNT_RANGE,
  TRANSPARENCY_RANGE,
  YIYAN_BOTTOM_OFFSET_RANGE,
} from './constraints.ts'
import type { CURRENT_CONFIG_SCHEMA } from './current.ts'
import { defaultSettings } from './default.ts'

type RecordValue = Record<string, unknown>

// 安全的用户设置分组允许新增字段；新的顶层分组必须明确归类。
const SYNC_GROUPS = new Set([
  'theme',
  'clock',
  'search',
  'background',
  'quickLinks',
  'dock',
  'yiyan',
  'perf',
  'layout',
  'bookmark',
  'disableSettingsScrollRestore',
  'faviconCacheEnabled',
])
const LOCAL_PATHS = new Set([
  'clock.newStyle',
  'clock.meridiem.followSize',
  'background.fastAnimation',
  'background.pauseWhenHidden',
  'background.bing.id',
  'background.bing.url',
  'background.bing.updateDate',
  'background.bing.cachedResolution',
  'background.online.url',
  'background.rotation.enabled',
  'background.rotation.order',
  'bookmark.drawerWidth',
])
const ENUMS: Record<string, readonly unknown[]> = {
  'theme.monetScheme': Object.values(MonetScheme),
  'background.bgType': Object.values(BgType),
  'background.meadow.character': Object.values(MeadowCharacter),
  'background.rain.pendant': Object.values(RainPendant),
  'background.bing.resolution': ['1080p', 'uhd'],
  'background.bing.cachedResolution': [null, '1080p', 'uhd'],
  'background.rotation.order': ['random', 'ordered'],
  'background.dynamic.randomScope': Object.values(DynamicBgCategory),
  'background.dynamic.fps': DYNAMIC_FPS_OPTIONS,
  'clock.weight.time': Object.values(ClockWeight),
  'clock.weight.date': Object.values(ClockWeight),
  'bookmark.direction': Object.values(DrawerDirection),
  'bookmark.defaultSortMode': Object.values(SortMode),
  'quickLinks.hoverAnim': Object.values(QuickLinksHoverAnim),
  'search.suggestionAPI': ['bing', 'baidu', 'google'],
  'yiyan.provider': ['jinrishici', 'hitokoto', 'custom'],
  'layout.mainPosition.type': ['center', 'dvh', 'px', 'bottom-dvh', 'bottom-px'],
  'layout.actionBtnPosition': ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
}
const FLOAT_RANGES: Record<string, readonly [number, number]> = {
  'background.meadow.cloudCover': [0, 1],
  'background.ocean.cloudCover': [0, 1],
  'background.meadow.flow': [0, 3],
  'background.ocean.flow': [0, 3],
  'background.cosmos.galaxyBrightness': COSMOS_GALAXY_BRIGHTNESS_RANGE,
  'background.cosmos.meteorRate': COSMOS_METEOR_RATE_RANGE,
  'background.rain.fogLevel': RAIN_FOG_LEVEL_RANGE,
  'background.rain.intensity': RAIN_INTENSITY_RANGE,
  'background.aura.speed': AURA_SPEED_RANGE,
}
const INTEGER_RANGES: Record<string, readonly [number, number]> = {
  'clock.dateSize': [10, 50],
  'clock.dateGap': CLOCK_DATE_GAP_RANGE,
  'clock.style.transparency': TRANSPARENCY_RANGE,
  'search.borderRadius': [0, 50],
  'search.browserHistoryLimit': [1, 5],
  'quickLinks.iconBorderRadius': [0, 50],
  'yiyan.borderRadius': [0, 40],
  'yiyan.bottomOffset': YIYAN_BOTTOM_OFFSET_RANGE,
  'layout.actionBtnBorderRadius': [0, 50],
  'layout.globalBorderRadius': [0, 40],
  'dock.borderRadius': [0, 40],
  'dock.maxCount': [3, 20],
  'dock.folderCount': [1, Number.MAX_SAFE_INTEGER],
  'dock.launchpad.iconSize': [40, 96],
  'bookmark.drawerWidth': [200, Number.MAX_SAFE_INTEGER],
  'background.dynamic.navigationCloudSize': [40, 150],
  'background.map.navigationLakeSize': [40, 200],
  'background.meadow.cloudSize': [40, 200],
  'background.meadow.catCount': [0, 3],
  'background.map.trains': [0, 10],
  'background.map.ships': [0, 10],
  'background.map.islands': [0, 10],
  'background.ocean.cloudSize': [40, 200],
  'background.ocean.sailboats': [0, 3],
  'background.ocean.yachts': [0, 3],
  'background.ocean.whales': [0, 2],
  'background.ocean.birds': [0, 10],
  'background.ocean.glintDensity': OCEAN_GLINT_DENSITY_RANGE,
  'background.beach.sigma': [40, 150],
  'background.beach.warp': [0, 80],
  'background.beach.shoal': [0, 300],
  'background.beach.shallow': [120, 700],
  'background.beach.palms': [0, 10],
  'background.beach.kayaks': [0, 4],
  'background.beach.birds': [0, 10],
  'background.beach.waterDensity': [25, 200],
  'background.beach.waterTransparency': BEACH_WATER_TRANSPARENCY_RANGE,
  'background.beach.fishSchools': [0, 8],
  'background.rain.lightCount': RAIN_LIGHT_COUNT_RANGE,
  'background.aura.orbCount': AURA_ORB_COUNT_RANGE,
}
for (const surface of EFFECT_SURFACES) {
  INTEGER_RANGES[`perf.${surface}.transparency`] = TRANSPARENCY_RANGE
  INTEGER_RANGES[`perf.${surface}.blurIntensity`] = BLUR_RANGE
}

function isSyncedSetting(path: string): boolean {
  return SYNC_GROUPS.has(path.split('.')[0]!) && !LOCAL_PATHS.has(path)
}

function validLeaf(value: unknown, fallback: unknown, path: string): boolean {
  if (ENUMS[path]) return ENUMS[path].includes(value)
  if (path === 'background.bing.updateDate')
    return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
  if (Array.isArray(fallback)) {
    return Array.isArray(value) && value.every((item) => typeof item === 'string')
  }
  if (fallback === null) return value === null
  if (typeof value !== typeof fallback) return false
  return typeof value !== 'number' || Number.isFinite(value)
}

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i

function normalizeLeaf(value: unknown, fallback: unknown, path: string): unknown {
  if (path === 'search.suggestionProviders') return normalizeSuggestionProviders(value as string[])
  if (path === 'layout.hiddenTrayApps') {
    return Array.from(new Set((value as string[]).filter(isBuiltInAppId)))
  }
  if (path === 'layout.trayAppOrder') {
    return normalizeBuiltInAppOrder(value as string[])
  }
  const floatRange = FLOAT_RANGES[path]
  if (floatRange) return Math.min(floatRange[1], Math.max(floatRange[0], value as number))
  const integerRange = INTEGER_RANGES[path]
  if (integerRange)
    return Math.min(integerRange[1], Math.max(integerRange[0], Math.round(value as number)))
  if (path === 'background.solid.light' || path === 'background.solid.dark')
    return HEX_COLOR_RE.test(value as string) ? (value as string).toLowerCase() : fallback
  if (path === 'search.builtInEngineOrder')
    return normalizeBuiltInSearchEngineOrder(value as string[])
  if (path === 'search.hiddenBuiltInEngines')
    return [...new Set((value as string[]).filter(isBuiltInSearchEngineKey))]
  return Array.isArray(value) ? value.slice() : value
}

/** 只读取当前结构的字段。远端非法值拒绝；本机缺失/无效值可以补齐默认值。 */
export function enforceSettingsInvariants(settings: RecordValue): void {
  const bookmark = settings.bookmark as RecordValue | undefined
  const launchpad = (settings.dock as RecordValue | undefined)?.launchpad as RecordValue | undefined
  if (bookmark?.rightClickToOpen === true && launchpad) launchpad.rightClickToOpen = false
  const focus = (settings.perf as RecordValue | undefined)?.focus as RecordValue | undefined
  if (focus?.dim === true) {
    focus.blur = false
    focus.scale = false
  }
}

export function projectSettings(
  input: unknown,
  options: { syncOnly?: false; defaults: true; strict?: boolean },
): CURRENT_CONFIG_SCHEMA
export function projectSettings(
  input: unknown,
  options?: { syncOnly?: boolean; defaults?: boolean; strict?: boolean },
): RecordValue
export function projectSettings(
  input: unknown,
  { syncOnly = false, defaults = false, strict = true } = {},
): CURRENT_CONFIG_SCHEMA | RecordValue {
  const visit = (template: RecordValue, source: RecordValue, prefix: string): RecordValue => {
    const result: RecordValue = {}
    for (const [key, fallback] of Object.entries(template)) {
      const path = prefix ? `${prefix}.${key}` : key
      const present = Object.hasOwn(source, key) && source[key] !== undefined
      if (isPlainRecord(fallback)) {
        const branch = source[key]
        const valid = isPlainRecord(branch)
        if (present && !valid && strict) throw new TypeError(`Invalid setting: ${path}`)
        if (!valid && !defaults) continue
        const next = visit(fallback, valid ? branch : {}, path)
        if (Object.keys(next).length) result[key] = next
      } else {
        if (syncOnly && !isSyncedSetting(path)) continue
        const valid = present && validLeaf(source[key], fallback, path)
        if (present && !valid && strict) throw new TypeError(`Invalid setting: ${path}`)
        if (valid) result[key] = normalizeLeaf(source[key], fallback, path)
        else if (defaults) result[key] = Array.isArray(fallback) ? fallback.slice() : fallback
      }
    }
    return result
  }
  if (!isPlainRecord(input)) throw new TypeError('Settings must be an object')
  const result = visit(defaultSettings, input, '')
  enforceSettingsInvariants(result)
  return result
}
