import { BgType, isDynamicBgType, type DynamicBgType } from '@/shared/enums'
import { useSettingsStore } from '@/shared/settings'
import {
  applyStoredMonetColors,
  getMonetColors,
  saveMonetColors,
  type MonetColors,
} from '@/shared/theme/monetStorage'

import { runAfterFirstPaint } from '@newtab/shared/schedule'
import { disposeMonetWorker, extractMonetColors } from '@newtab/shared/theme'
import beachPalette from '@newtab/shared/wallpaper/beach/beachPalette.json'
import { useDynamicSelection } from '@newtab/shared/wallpaper/dynamic/selection'
import mapPalette from '@newtab/shared/wallpaper/map/mapPalette.json'
// 从无云、无角色的草地画面采样 #97bb67，预先生成明暗两套莫奈颜色。
import meadowPalette from '@newtab/shared/wallpaper/meadow/meadowPalette.json'
import oceanPalette from '@newtab/shared/wallpaper/ocean/oceanPalette.json'

const sharedDynamicPalette: Pick<MonetColors, 'cssLight' | 'cssDark'> = {
  cssLight: {
    '--el-color-danger': '#ba1a1a',
    '--el-color-danger-light-3': '#cf5f5f',
    '--el-color-danger-light-5': '#dd8d8d',
    '--el-color-danger-light-7': '#eababa',
    '--el-color-danger-light-8': '#f1d1d1',
    '--el-color-danger-light-9': '#f8e8e8',
    '--el-color-danger-dark-2': '#821212',
    '--el-color-error': '#ba1a1a',
    '--el-color-error-light-3': '#cf5f5f',
    '--el-color-error-light-5': '#dd8d8d',
    '--el-color-error-light-7': '#eababa',
    '--el-color-error-light-8': '#f1d1d1',
    '--el-color-error-light-9': '#f8e8e8',
    '--el-color-error-dark-2': '#821212',
    '--el-color-warning': '#835500',
    '--el-color-warning-light-3': '#a8884d',
    '--el-color-warning-light-5': '#c1aa80',
    '--el-color-warning-light-7': '#daccb3',
    '--el-color-warning-light-8': '#e6ddcc',
    '--el-color-warning-light-9': '#f3eee6',
    '--el-color-warning-dark-2': '#5c3b00',
  },
  cssDark: {
    '--el-color-danger': '#ffb4ab',
    '--el-color-danger-light-3': '#bc8781',
    '--el-color-danger-light-5': '#8f6a65',
    '--el-color-danger-light-7': '#624c49',
    '--el-color-danger-light-8': '#4c3d3b',
    '--el-color-danger-light-9': '#352e2d',
    '--el-color-danger-dark-2': '#ffcbc4',
    '--el-color-error': '#ffb4ab',
    '--el-color-error-light-3': '#bc8781',
    '--el-color-error-light-5': '#8f6a65',
    '--el-color-error-light-7': '#624c49',
    '--el-color-error-light-8': '#4c3d3b',
    '--el-color-error-light-9': '#352e2d',
    '--el-color-error-dark-2': '#ffcbc4',
    '--el-color-warning': '#ffb955',
    '--el-color-warning-light-3': '#bc8b45',
    '--el-color-warning-light-5': '#8f6c3a',
    '--el-color-warning-light-7': '#624d2f',
    '--el-color-warning-light-8': '#4c3e2a',
    '--el-color-warning-light-9': '#352e24',
    '--el-color-warning-dark-2': '#ffce88',
  },
}

const withSharedPalette = (
  palette: Pick<MonetColors, 'cssLight' | 'cssDark'>,
): Pick<MonetColors, 'cssLight' | 'cssDark'> => ({
  cssLight: { ...sharedDynamicPalette.cssLight, ...palette.cssLight },
  cssDark: { ...sharedDynamicPalette.cssDark, ...palette.cssDark },
})

const dynamicPalettes: Record<DynamicBgType, Pick<MonetColors, 'cssLight' | 'cssDark'>> = {
  [BgType.Meadow]: withSharedPalette(meadowPalette),
  [BgType.Beach]: withSharedPalette(beachPalette),
  [BgType.Ocean]: withSharedPalette(oceanPalette),
  [BgType.Map]: withSharedPalette(mapPalette),
}

export function useBackgroundMonet(options: {
  backgroundUrl: Ref<string>
  image: Ref<HTMLImageElement | null>
  isVideo: Ref<boolean>
  sourceKey: Ref<string>
  refreshOnline: () => Promise<void>
}) {
  const settings = useSettingsStore()
  const dynamicSelection = useDynamicSelection()
  let requestVersion = 0
  let pending: { sourceKey: string; request: number } | undefined
  let appliedSourceKey = ''

  const invalidate = () => {
    requestVersion += 1
    pending = undefined
  }

  const ensure = async (ensureOptions: { force?: boolean; immediate?: boolean } = {}) => {
    if (!settings.theme.monetColor || options.isVideo.value) return
    if (options.backgroundUrl.value.startsWith('http')) return

    const sourceKey = options.sourceKey.value
    if (!sourceKey) return
    if (!ensureOptions.force && pending?.sourceKey === sourceKey) return

    const currentRequest = ++requestVersion
    const isCurrent = () =>
      currentRequest === requestVersion &&
      sourceKey === options.sourceKey.value &&
      settings.theme.monetColor &&
      !options.isVideo.value
    const storedColors = await getMonetColors().catch((error) => {
      console.warn('[background] Failed to read Monet colors cache:', error)
      return null
    })

    if (!isCurrent()) return

    if (!ensureOptions.force && storedColors?.sourceKey === sourceKey) {
      applyStoredMonetColors(storedColors)
      appliedSourceKey = sourceKey
      return
    }

    if (storedColors && !storedColors.sourceKey) applyStoredMonetColors(storedColors)
    if (!ensureOptions.force && appliedSourceKey === sourceKey) {
      return
    }

    const apply = async () => {
      if (!isCurrent()) return
      const image = options.image.value
      if (!image) return

      pending = { sourceKey, request: currentRequest }
      try {
        const { cssLight, cssDark } = await extractMonetColors(image)
        if (!isCurrent() || image !== options.image.value) return
        await saveMonetColors(cssLight, cssDark, sourceKey)
        if (!isCurrent() || image !== options.image.value) return
        applyStoredMonetColors({ cssLight, cssDark, sourceKey, timestamp: Date.now() })
        appliedSourceKey = sourceKey
      } catch (error) {
        if (isCurrent()) console.error('Failed to apply Monet colors:', error)
      } finally {
        if (pending?.request === currentRequest) pending = undefined
      }
    }

    if (ensureOptions.immediate) await apply()
    else runAfterFirstPaint(apply)
  }

  watch(
    () => settings.theme.monetColor,
    async (enabled) => {
      invalidate()
      if (!enabled) disposeMonetWorker()
      document.documentElement.classList.toggle('monet', enabled)
      if (
        !enabled ||
        isDynamicBgType(dynamicSelection.current.value) ||
        !options.backgroundUrl.value ||
        options.isVideo.value
      )
        return
      if (dynamicSelection.current.value === BgType.Online) await options.refreshOnline()
      await ensure({ force: true, immediate: true })
    },
    { immediate: true },
  )

  watch(
    () => [settings.theme.monetColor, dynamicSelection.current.value] as const,
    ([enabled, type]) => {
      if (!enabled || !isDynamicBgType(type)) return
      invalidate()
      disposeMonetWorker()

      const palette = dynamicPalettes[type]
      const sourceKey = type
      applyStoredMonetColors({ ...palette, sourceKey, timestamp: Date.now() })
      void saveMonetColors(palette.cssLight, palette.cssDark, sourceKey).catch(console.error)
    },
    { immediate: true },
  )

  watch(options.sourceKey, invalidate, { flush: 'sync' })
  onUnmounted(() => {
    invalidate()
    disposeMonetWorker()
  })

  return {
    invalidate,
    ensure,
    onImageLoaded: () => void ensure(),
  }
}
