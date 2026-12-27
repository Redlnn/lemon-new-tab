import { BgType, isDynamicBgType, type DynamicBgType } from '@/shared/enums'
import { defaultSettings, useSettingsStore } from '@/shared/settings'
import {
  applyStoredMonetColors,
  cacheBootPrimaryColors,
  getMonetColors,
  MONET_PALETTE_VERSION,
  MONET_SPEC_VERSION,
  saveMonetColors,
  type MonetColors,
} from '@/shared/theme'

import { runAfterFirstPaint } from '@newtab/shared/schedule'
import { disposeMonetWorker, extractMonetColors, generateMonetColors } from '@newtab/shared/theme'
import { getAuraSessionSeed } from '@newtab/shared/wallpaper/aura/auraSession'
import { useDynamicSelection } from '@newtab/shared/wallpaper/dynamic/selection'

// 动态壁纸使用各场景的代表种子色按当前 2025 配色方案生成莫奈色板，
// 避免读取未保留缓冲的 WebGL 画布或在入场动画/多画布场景中取色跳变。
const DYNAMIC_WALLPAPER_SEED_COLORS: Partial<Record<DynamicBgType, string>> = {
  [BgType.Meadow]: '#a64d31',
  [BgType.Beach]: '#f4be48',
  [BgType.Ocean]: '#315fb2',
  [BgType.Map]: '#efdcae',
  [BgType.Cosmos]: '#4e78c8',
  [BgType.Rain]: '#6fa6b8',
}

interface DirectSeedSource {
  sourceKey: string
  lightColor: string
  darkColor: string
}

let pendingAutoColorful = false

/** 开启莫奈取色后，延后到色板就绪时同步开启全局色彩，避免先闪过默认主题色。 */
export function requestMonetAutoColorful() {
  pendingAutoColorful = true
}

function normalizeSolidHex(value: string, fallback: string) {
  return /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback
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
  let pending: { cacheKey: string; request: number } | undefined
  let appliedCacheKey = ''
  let cachedSource: { sourceKey: string; sourceColor: number } | undefined

  // 动态壁纸与纯色壁纸直接由种子色计算莫奈色板，不依赖图片解码。
  const directSeedSource = computed<DirectSeedSource | null>(() => {
    const type = dynamicSelection.current.value
    if (type === BgType.Aura) {
      const color = getAuraSessionSeed().seedHex
      return { sourceKey: `aura:${color}`, lightColor: color, darkColor: color }
    }
    if (isDynamicBgType(type)) {
      const color = DYNAMIC_WALLPAPER_SEED_COLORS[type]
      if (color) return { sourceKey: type, lightColor: color, darkColor: color }
    }
    if (type === BgType.None) {
      const lightColor = normalizeSolidHex(
        settings.background.solid.light,
        defaultSettings.background.solid.light,
      )
      const darkColor = normalizeSolidHex(
        settings.background.solid.dark,
        defaultSettings.background.solid.dark,
      )
      return {
        sourceKey: `solid:${lightColor}:${darkColor}`,
        lightColor,
        darkColor,
      }
    }
    return null
  })

  const invalidate = () => {
    requestVersion += 1
    pending = undefined
  }

  const activateMonetClasses = () => {
    if (!settings.theme.monetColor) return
    document.documentElement.classList.add('monet')
    if (pendingAutoColorful) {
      pendingAutoColorful = false
      document.documentElement.classList.add('colorful')
      settings.theme.colorfulMode = true
    }
  }

  const applyMonetPalette = (colors: MonetColors) => {
    applyStoredMonetColors(colors)
    activateMonetClasses()
  }

  const applyFromSource = async (
    sourceColorInput: number | string,
    sourceKey: string,
    scheme: typeof settings.theme.monetScheme,
    currentRequest: number,
    isCurrent: () => boolean,
    darkSourceColorInput?: number | string,
  ) => {
    const cacheKey = `${sourceKey}:${scheme}`
    pending = { cacheKey, request: currentRequest }
    try {
      const { cssLight, cssDark, sourceColor } = await generateMonetColors(
        sourceColorInput,
        scheme,
        darkSourceColorInput,
      )
      if (!isCurrent()) return
      const meta = {
        sourceKey,
        sourceColor,
        scheme,
        specVersion: MONET_SPEC_VERSION,
        paletteVersion: MONET_PALETTE_VERSION,
      }
      cachedSource = { sourceKey, sourceColor }
      await saveMonetColors(cssLight, cssDark, meta)
      if (!isCurrent()) return
      applyMonetPalette({ cssLight, cssDark, ...meta, timestamp: Date.now() })
      appliedCacheKey = cacheKey
    } catch (error) {
      if (isCurrent()) {
        pendingAutoColorful = false
        console.error('Failed to apply Monet colors:', error)
      }
    } finally {
      if (pending?.request === currentRequest) pending = undefined
    }
  }

  const ensureDirectSeed = async (seed: DirectSeedSource) => {
    if (!settings.theme.monetColor) return
    const scheme = settings.theme.monetScheme
    const cacheKey = `${seed.sourceKey}:${scheme}`
    if (pending?.cacheKey === cacheKey || appliedCacheKey === cacheKey) return

    const currentRequest = ++requestVersion
    const isCurrent = () =>
      currentRequest === requestVersion &&
      settings.theme.monetColor &&
      directSeedSource.value?.sourceKey === seed.sourceKey &&
      settings.theme.monetScheme === scheme

    const storedColors = await getMonetColors().catch((error) => {
      console.warn('[background] Failed to read Monet colors cache:', error)
      return null
    })
    if (!isCurrent()) return

    if (
      storedColors?.sourceKey === seed.sourceKey &&
      storedColors.scheme === scheme &&
      storedColors.specVersion === MONET_SPEC_VERSION &&
      storedColors.paletteVersion === MONET_PALETTE_VERSION
    ) {
      if (typeof storedColors.sourceColor === 'number') {
        cachedSource = { sourceKey: seed.sourceKey, sourceColor: storedColors.sourceColor }
      }
      applyMonetPalette(storedColors)
      appliedCacheKey = cacheKey
      return
    }

    await applyFromSource(
      seed.lightColor,
      seed.sourceKey,
      scheme,
      currentRequest,
      isCurrent,
      seed.darkColor,
    )
  }

  const ensure = async (ensureOptions: { force?: boolean; immediate?: boolean } = {}) => {
    if (!settings.theme.monetColor || options.isVideo.value) return
    if (options.backgroundUrl.value.startsWith('http')) {
      pendingAutoColorful = false
      return
    }

    const sourceKey = options.sourceKey.value
    if (!sourceKey) {
      pendingAutoColorful = false
      return
    }
    const scheme = settings.theme.monetScheme
    const cacheKey = `${sourceKey}:${scheme}`
    if (!ensureOptions.force && pending?.cacheKey === cacheKey) return

    const currentRequest = ++requestVersion
    const isCurrent = () =>
      currentRequest === requestVersion &&
      sourceKey === options.sourceKey.value &&
      scheme === settings.theme.monetScheme &&
      settings.theme.monetColor &&
      !options.isVideo.value

    if (!ensureOptions.force && cachedSource?.sourceKey === sourceKey) {
      if (appliedCacheKey === cacheKey) return
      await applyFromSource(cachedSource.sourceColor, sourceKey, scheme, currentRequest, isCurrent)
      return
    }

    const storedColors = await getMonetColors().catch((error) => {
      console.warn('[background] Failed to read Monet colors cache:', error)
      return null
    })

    if (!isCurrent()) return

    if (
      !ensureOptions.force &&
      storedColors?.sourceKey === sourceKey &&
      storedColors.scheme === scheme &&
      storedColors.specVersion === MONET_SPEC_VERSION &&
      storedColors.paletteVersion === MONET_PALETTE_VERSION
    ) {
      if (typeof storedColors.sourceColor === 'number') {
        cachedSource = { sourceKey, sourceColor: storedColors.sourceColor }
      }
      applyMonetPalette(storedColors)
      appliedCacheKey = cacheKey
      return
    }

    if (
      !ensureOptions.force &&
      storedColors?.sourceKey === sourceKey &&
      typeof storedColors.sourceColor === 'number'
    ) {
      await applyFromSource(storedColors.sourceColor, sourceKey, scheme, currentRequest, isCurrent)
      return
    }

    if (storedColors && !storedColors.sourceKey) applyStoredMonetColors(storedColors)
    if (!ensureOptions.force && appliedCacheKey === cacheKey) {
      return
    }

    const apply = async () => {
      if (!isCurrent()) return
      const image = options.image.value
      if (!image || !image.complete || !image.naturalWidth) return

      pending = { cacheKey, request: currentRequest }
      try {
        const { cssLight, cssDark, sourceColor } = await extractMonetColors(image, scheme)
        if (!isCurrent() || image !== options.image.value) return
        cachedSource = { sourceKey, sourceColor }
        const meta = {
          sourceKey,
          sourceColor,
          scheme,
          specVersion: MONET_SPEC_VERSION,
          paletteVersion: MONET_PALETTE_VERSION,
        }
        await saveMonetColors(cssLight, cssDark, meta)
        if (!isCurrent() || image !== options.image.value) return
        applyMonetPalette({ cssLight, cssDark, ...meta, timestamp: Date.now() })
        appliedCacheKey = cacheKey
      } catch (error) {
        if (isCurrent()) {
          pendingAutoColorful = false
          console.error('Failed to apply Monet colors:', error)
        }
      } finally {
        if (pending?.request === currentRequest) pending = undefined
      }
    }

    if (ensureOptions.immediate) await apply()
    else runAfterFirstPaint(apply)
  }

  watch(
    () => settings.theme.monetColor,
    async (enabled, wasEnabled) => {
      invalidate()
      if (!enabled) {
        pendingAutoColorful = false
        appliedCacheKey = ''
        disposeMonetWorker()
        applyStoredMonetColors(null)
        document.documentElement.classList.remove('monet')
        cacheBootPrimaryColors(settings.theme.primaryColor)
        return
      }
      // 初次挂载时（wasEnabled === undefined）若启动阶段已注入缓存色板，立即启用 html.monet；
      // 运行时从关闭切换到开启时，等本次色板计算并注入后再同步启用 html.monet 与全局色彩。
      if (wasEnabled === undefined) {
        document.documentElement.classList.add('monet')
      }
      if (directSeedSource.value) return
      if (options.isVideo.value) {
        activateMonetClasses()
        return
      }
      if (!options.backgroundUrl.value) {
        pendingAutoColorful = false
        return
      }
      if (dynamicSelection.current.value === BgType.Online) await options.refreshOnline()
      await ensure({ force: true, immediate: true })
    },
    { immediate: true },
  )

  watch(
    () => settings.theme.monetScheme,
    async () => {
      if (
        !settings.theme.monetColor ||
        directSeedSource.value ||
        !options.backgroundUrl.value ||
        options.isVideo.value
      )
        return
      await ensure({ immediate: true })
    },
  )

  watch(
    () => [settings.theme.monetColor, settings.theme.monetScheme, directSeedSource.value] as const,
    ([enabled, , seed]) => {
      if (!enabled || !seed) return
      invalidate()
      void ensureDirectSeed(seed)
    },
    { immediate: true },
  )

  watch(
    options.sourceKey,
    () => {
      // 动态壁纸与纯色壁纸由上方 watcher 按 directSeedSource 驱动，不受 Background.vue 的 sourceKey 异步回写打断。
      if (!directSeedSource.value) invalidate()
    },
    { flush: 'sync' },
  )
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
