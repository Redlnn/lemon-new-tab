<script lang="ts" setup>
import { promiseTimeout, useEventListener } from '@vueuse/core'
import { storeToRefs } from 'pinia'

import { hasAllHostPermission } from '@platform/features'
import { useTranslation } from 'i18next-vue'

import { BgType, isDynamicBgType, type DynamicBgType } from '@/shared/enums'
import { MANIFEST_VERSION } from '@/shared/env'
import { ensureI18nNamespaces } from '@/shared/i18n'
import { useSettingsStore } from '@/shared/settings'
import { getAppliedMonetPageBg, subscribeMonetPageBg } from '@/shared/theme/monetStorage'

import { useBackgroundMonet } from '@newtab/composables/useBackgroundMonet'
import {
  DYNAMIC_PARALLAX_INSET,
  isMotionParallaxSupported,
  MAP_PARALLAX_STRENGTH,
  PARALLAX_STRENGTH,
  provideDynamicParallax,
  useBackgroundParallax,
} from '@newtab/composables/useBackgroundParallax'
import { useFocusState } from '@newtab/composables/useFocus'
import { useSharedDocumentVisibility } from '@newtab/composables/useSharedDocumentVisibility'
import { useWallpaperActivity } from '@newtab/composables/useWallpaperActivity'
import { beginAsyncProgress, defineTrackedAsyncComponent } from '@newtab/shared/asyncProgress'
import { isDark } from '@newtab/shared/colorMode'
import { showMessage, showNotification } from '@newtab/shared/feedback'
import { prefersReducedMotion } from '@newtab/shared/motion'
import { isOnlyTouchDevice } from '@newtab/shared/touch'
import {
  bingWallpaperURLGetter,
  cacheOnlineWallpaper,
  clearAllOnlineWallpaperCache,
  getCachedOnlineWallpaper,
  useWallpaperUrlStore,
  useLocalWallpaperStore,
  prepareWallpaper,
} from '@newtab/shared/wallpaper'
import { useDynamicSelection } from '@newtab/shared/wallpaper/dynamic/selection'
import { useDynamicWallpaperNightTheme } from '@newtab/shared/wallpaper/dynamic/useDynamicWallpaperTheme'

const ONLINE_WALLPAPER_FETCH_TIMEOUT_MS = 20_000
const BG_FADE_DURATION_MS = 300
const MeadowBackground = defineTrackedAsyncComponent(() => import('./MeadowBackground.vue'))
const BeachBackground = defineTrackedAsyncComponent(() => import('./BeachBackground.vue'))
const OceanBackground = defineTrackedAsyncComponent(() => import('./OceanBackground.vue'))
const MapBackground = defineTrackedAsyncComponent(() => import('./MapBackground.vue'))
const CosmosBackground = defineTrackedAsyncComponent(() => import('./CosmosBackground.vue'))
const RainBackground = defineTrackedAsyncComponent(() => import('./RainBackground.vue'))
const AuraBackground = defineTrackedAsyncComponent(() => import('./AuraBackground.vue'))

const focusStore = useFocusState()
const settings = useSettingsStore()
const dynamicSelection = useDynamicSelection()
const effectiveBgType = dynamicSelection.current
defineProps<{ quickLinksReady: boolean }>()
const { t } = useTranslation()
const dynamicWallpaperNight = useDynamicWallpaperNightTheme()

const wallpaperUrlStore = useWallpaperUrlStore()
const { bingUrl } = storeToRefs(wallpaperUrlStore)
const localLibrary = useLocalWallpaperStore()
const activeVariant = computed(() =>
  isDark.value && localLibrary.library.dark.items.length ? 'dark' : 'light',
)
const renderedVideo = ref(false)
const renderedType = ref(effectiveBgType.value)
const solidColor = computed(() => settings.background.solid[isDark.value ? 'dark' : 'light'])
const wallpaperColors: Partial<Record<BgType, { day: string; night: string }>> = {
  [BgType.Meadow]: { day: '#a3bf70', night: '#172321' },
  [BgType.Beach]: { day: '#008fb9', night: '#101d31' },
  [BgType.Map]: { day: '#efdcae', night: '#202a3b' },
  [BgType.Ocean]: { day: '#315fb2', night: '#0c1930' },
  [BgType.Cosmos]: { day: '#060c1c', night: '#060c1c' },
  [BgType.Rain]: { day: '#798e96', night: '#0f1926' },
  [BgType.Aura]: { day: '#eef1f6', night: '#101420' },
}

const wallpaperCanvasBaseColor = computed(() => {
  const type = renderedType.value

  const colors = wallpaperColors[type]
  return (dynamicWallpaperNight.value ? colors?.night : colors?.day) ?? solidColor.value
})

const isSwitching = ref(true)

const imageRef = useTemplateRef('imageRef')
const videoRef = useTemplateRef('videoRef')
const bgURL = ref<string>('')
const lastBlobUrl = ref<string>('')
const activeMonetSourceKey = ref('')
const monetPageBg = ref(getAppliedMonetPageBg())
let colorCompositeCtx: CanvasRenderingContext2D | null = null

const stopMonetPageBg = subscribeMonetPageBg((colors) => {
  monetPageBg.value = colors
})

function toHexByte(n: number) {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0')
}

function resolveOpaqueHexColor(baseColor: string, overlayColor?: string): string {
  if (!overlayColor && /^#[0-9a-f]{6}$/i.test(baseColor)) return baseColor.toLowerCase()
  const fallback = isDark.value ? '#0a0a0a' : '#f2f3f5'
  if (typeof document === 'undefined') return fallback
  if (!colorCompositeCtx) {
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    colorCompositeCtx = canvas.getContext('2d', { willReadFrequently: true })
  }
  const ctx = colorCompositeCtx
  if (!ctx) return fallback
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = fallback
  ctx.fillRect(0, 0, 1, 1)
  ctx.fillStyle = baseColor
  ctx.fillRect(0, 0, 1, 1)
  if (overlayColor) {
    ctx.fillStyle = overlayColor
    ctx.fillRect(0, 0, 1, 1)
  }
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  return `#${toHexByte(r!)}${toHexByte(g!)}${toHexByte(b!)}`
}

const chromeThemeColor = computed(() => {
  const type = renderedType.value
  const defaultBg = isDark.value ? '#0a0a0a' : '#f2f3f5'
  if (isDynamicBgType(type)) {
    const overlay = settings.background.mask.enabled
      ? settings.background.mask[isDark.value ? 'night' : 'light']
      : undefined
    return resolveOpaqueHexColor(wallpaperCanvasBaseColor.value, overlay)
  }
  if (settings.theme.monetColor) {
    const monetColor = monetPageBg.value?.[isDark.value ? 'dark' : 'light']
    if (monetColor) return resolveOpaqueHexColor(monetColor)
  }
  return defaultBg
})

watch(
  [
    chromeThemeColor,
    isDark,
    () => settings.background.bgType,
    () => settings.background.dynamic.random,
    () => settings.background.dynamic.randomScope,
    () => settings.background.dynamic.autoNightTheme,
    () => settings.background.dynamic.nightByTime,
    () => settings.background.mask.enabled,
    () => settings.background.mask.light,
    () => settings.background.mask.night,
  ],
  ([
    color,
    dark,
    bgType,
    dynamicRandom,
    dynamicRandomScope,
    autoNightTheme,
    nightByTime,
    maskEnabled,
    maskLight,
    maskNight,
  ]) => {
    if (typeof document === 'undefined') return
    document.documentElement.style.backgroundColor = color
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (!meta) {
      meta = document.createElement('meta')
      meta.name = 'theme-color'
      document.head.appendChild(meta)
    }
    meta.setAttribute('content', color)
    try {
      localStorage.setItem(`lemon-theme-color:${dark ? 'dark' : 'light'}`, color)
      if (isDynamicBgType(bgType) && dynamicRandom) {
        localStorage.setItem(
          'lemon-theme-hint',
          JSON.stringify({
            mode: 'dynamic-random',
            randomScope: dynamicRandomScope,
            autoNightTheme,
            nightByTime,
            maskLight: maskEnabled ? maskLight : '',
            maskNight: maskEnabled ? maskNight : '',
          }),
        )
      } else {
        localStorage.removeItem('lemon-theme-hint')
      }
    } catch {
      // 忽略存储写入失败。
    }
  },
  { immediate: true },
)

function revokeLastBlobUrl() {
  if (lastBlobUrl.value) {
    URL.revokeObjectURL(lastBlobUrl.value)
    lastBlobUrl.value = ''
  }
}

// 视频壁纸相关逻辑

const initialEntrancePending = ref(true)
const wallpaperActive = useWallpaperActivity({
  ignoreBlurPause: initialEntrancePending,
})
const documentVisibility = useSharedDocumentVisibility()

function reportVideoPlaybackError(action: 'pause' | 'play', error: unknown) {
  console.warn(`[background] Failed to ${action} wallpaper video:`, error)
}

function reportVideoLoadError(event: Event) {
  const video = event.currentTarget as HTMLVideoElement
  console.error('[background] Failed to load wallpaper video:', {
    code: video.error?.code,
    message: video.error?.message,
    readyState: video.readyState,
    networkState: video.networkState,
  })
}

function updateVideoPlayback() {
  const vid = videoRef.value
  if (!vid) return
  if (!wallpaperActive.value) {
    try {
      vid.pause()
    } catch (error) {
      reportVideoPlaybackError('pause', error)
    }
  } else {
    try {
      const playPromise = vid.play()
      if (playPromise instanceof Promise) {
        void playPromise.catch((error) => {
          reportVideoPlaybackError('play', error)
        })
      }
    } catch (error) {
      reportVideoPlaybackError('play', error)
    }
  }
}

const backgroundCss = computed(() => ({
  'background-container--focused__blur':
    !isDynamicBgType(renderedType.value) && focusStore.isFocused && settings.perf.focus.blur,
}))

const hasActiveBackgroundMask = computed(
  () =>
    (Boolean(bgURL.value) || isDynamicBgType(renderedType.value)) &&
    renderedType.value !== BgType.None &&
    settings.background.mask.enabled,
)

const isFocusDimActive = computed(() => focusStore.isFocused && settings.perf.focus.dim)

// 视差效果（桌面端鼠标 / 移动端方向传感器）
const isShaderParallaxDynamicBg = computed(
  () => renderedType.value === BgType.Cosmos || renderedType.value === BgType.Rain,
)
const isLayeredDynamicBg = computed(
  () =>
    isDynamicBgType(renderedType.value) &&
    renderedType.value !== BgType.Map &&
    renderedType.value !== BgType.Aura,
)
const backgroundParallaxEnabled = computed(
  () =>
    renderedType.value !== BgType.None &&
    renderedType.value !== BgType.Aura &&
    settings.background.parallax &&
    !prefersReducedMotion.value &&
    (!isOnlyTouchDevice.value || isMotionParallaxSupported),
)
const backgroundParallaxPaused = computed(
  () => focusStore.isFocused || documentVisibility.value === 'hidden',
)
const cssParallaxStrength = computed(() =>
  isLayeredDynamicBg.value || renderedType.value === BgType.Aura
    ? 0
    : renderedType.value === BgType.Map
      ? MAP_PARALLAX_STRENGTH
      : PARALLAX_STRENGTH,
)
const { offset: backgroundParallaxOffset, translate: backgroundTranslate } = useBackgroundParallax(
  backgroundParallaxEnabled,
  backgroundParallaxPaused,
  cssParallaxStrength,
)
const dynamicParallaxInset = computed(() =>
  !backgroundParallaxEnabled.value ||
  !isDynamicBgType(renderedType.value) ||
  isShaderParallaxDynamicBg.value
    ? 0
    : isLayeredDynamicBg.value
      ? DYNAMIC_PARALLAX_INSET
      : MAP_PARALLAX_STRENGTH,
)
const containerParallaxInset = computed(() =>
  isDynamicBgType(renderedType.value)
    ? dynamicParallaxInset.value
    : backgroundParallaxEnabled.value && settings.background.blur < 10
      ? PARALLAX_STRENGTH
      : 0,
)
provideDynamicParallax(backgroundParallaxOffset, dynamicParallaxInset)

const effectiveFocusScale = computed(
  () => settings.perf.focus.scale && !prefersReducedMotion.value,
)
const bgSwitchAnimEnabled = computed(
  () => settings.perf.bgSwitchAnim && !prefersReducedMotion.value,
)

const backgroundScale = computed(() => {
  if (focusStore.isFocused && effectiveFocusScale.value) {
    return 1.1
  } else if (!effectiveFocusScale.value) {
    return 1.05
  } else {
    return 1
  }
})

const isVideoWallpaper = computed(() => renderedVideo.value)

function getBingMonetSourceKey() {
  const { bing } = settings.background
  return bing.id ? `bing:${bing.id}:${bing.updateDate}` : ''
}

function getOnlineMonetSourceKey(rawUrl: string, timestamp: number | 'raw') {
  return rawUrl ? `online:${rawUrl}:${timestamp}` : ''
}

type CachedOnlineWallpaper = NonNullable<Awaited<ReturnType<typeof getCachedOnlineWallpaper>>>

function isOnlineWallpaperCacheValid(cached: CachedOnlineWallpaper | null, now: number) {
  if (!cached) return false
  const ageHours = (now - cached.timestamp) / 36e5
  const withinDuration = ageHours <= settings.background.online.cache.duration
  return settings.background.online.cache.noExpires || withinDuration
}

type BackgroundSource = {
  url: string
  fallbackUrl?: string
  sourceKey: string
  ownedObjectUrl: boolean
  local?: NonNullable<typeof localLibrary.displayed>
}

function createOnlineWallpaperBlobUrl(
  rawUrl: string,
  cached: CachedOnlineWallpaper,
): BackgroundSource {
  return {
    url: URL.createObjectURL(cached.blob),
    sourceKey: getOnlineMonetSourceKey(rawUrl, cached.timestamp),
    ownedObjectUrl: true,
  }
}

function withCacheBust(rawUrl: string): string {
  try {
    const url = new URL(rawUrl)
    url.searchParams.set('_t', String(Date.now()))
    return url.toString()
  } catch {
    return rawUrl
  }
}

function createRawOnlineWallpaperSource(rawUrl: string, bustCache: boolean): BackgroundSource {
  const bustedUrl = bustCache ? withCacheBust(rawUrl) : rawUrl
  return {
    url: bustedUrl,
    fallbackUrl: bustedUrl !== rawUrl ? rawUrl : undefined,
    sourceKey: getOnlineMonetSourceKey(rawUrl, 'raw'),
    ownedObjectUrl: false,
  }
}

const bgTypeProviders: Record<BgType, (bustCache: boolean) => Promise<BackgroundSource>> = {
  [BgType.Bing]: async () => {
    return {
      url: bingUrl.value,
      sourceKey: getBingMonetSourceKey(),
      ownedObjectUrl: false,
    }
  },
  [BgType.Local]: async () => {
    const variant = activeVariant.value
    const id = localLibrary.selected[variant]
    const { items } = localLibrary.library[variant]
    const tryLoad = async (item: (typeof items)[number]): Promise<BackgroundSource | undefined> => {
      try {
        const url = await localLibrary.getUrl(variant, item)
        const isVideo = item.mediaType === 'video'
        // 首次启动尚无旧壁纸需要防闪烁，视频直接交给页面 <video> 解码，避免离屏重复解码首帧。
        if (localLibrary.displayed?.url !== url && (hasDisplayedBackground || !isVideo)) {
          const endPrepareProgress = beginAsyncProgress()
          try {
            await prepareWallpaper(url, isVideo)
          } finally {
            endPrepareProgress()
          }
        }
        return {
          url,
          sourceKey: `local:${variant}:${item.id}:${item.sha256 ?? ''}`,
          ownedObjectUrl: false,
          local: { variant, item, url },
        }
      } catch (error) {
        console.warn('[wallpaper] Could not load local wallpaper:', item.id, error)
        return undefined
      }
    }
    const preferred = id ? items.find((item) => item.id === id) : undefined
    if (preferred) {
      const source = await tryLoad(preferred)
      if (source) return source
    }
    for (const item of items) {
      if (item === preferred) continue
      const source = await tryLoad(item)
      if (source) return source
    }
    if (items.length) throw new Error('No local wallpaper could be loaded')
    return { url: '', sourceKey: '', ownedObjectUrl: false }
  },
  [BgType.Online]: async (bustCache) => {
    const rawUrl = settings.background.online.url
    if (!rawUrl) {
      return { url: '', sourceKey: '', ownedObjectUrl: false }
    }

    // 如果没有开启缓存且没有开启莫奈，直接返回原始URL
    if (!settings.background.online.cache.enabled && !settings.theme.monetColor) {
      return createRawOnlineWallpaperSource(rawUrl, bustCache)
    }

    // MV3才需要检查全站权限，MV2的Firefox不需要
    if (MANIFEST_VERSION === 3) {
      const allGranted = await hasAllHostPermission()
      if (!allGranted) {
        return createRawOnlineWallpaperSource(rawUrl, bustCache)
      }
    }

    // Cancel any in-flight fetch from a previous call before starting async work.
    onlineFetchController?.abort()
    onlineFetchController = new AbortController()
    const { signal } = onlineFetchController

    const now = Date.now()
    const useCache = settings.background.online.cache.enabled
    // 如果开启了缓存，则尝试从缓存中获取
    const cached = useCache ? await getCachedOnlineWallpaper(rawUrl) : null

    if (cached && isOnlineWallpaperCacheValid(cached, now)) {
      return createOnlineWallpaperBlobUrl(rawUrl, cached)
    }

    let blob: Blob | null = null

    // 如果没有命中缓存或没有开启缓存
    const endOnlineFetchProgress = beginAsyncProgress()
    try {
      // 跳过浏览器本地 HTTP 缓存，避免复用此前无 crossorigin 的 <img> 缓存或旧重定向响应。
      const fetchSignal = AbortSignal.any([
        signal,
        AbortSignal.timeout(ONLINE_WALLPAPER_FETCH_TIMEOUT_MS),
      ])
      const res = await fetch(rawUrl, { signal: fetchSignal, cache: 'no-store' })
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
      blob = await res.blob()
    } catch (e) {
      if (signal.aborted) {
        // This request was invalidated by a newer request or component teardown.
        // updateBackgroundURL's version guard will discard the aborted result.
        return { url: '', sourceKey: '', ownedObjectUrl: false }
      }
      if (useCache) {
        void showNotification.error({
          title: t('newtab:notification.wallpaperCache.title'),
          message: t('newtab:notification.wallpaperCache.message', { error: e }),
        })
      }
      if (cached) {
        return createOnlineWallpaperBlobUrl(rawUrl, cached) // 如果下载失败，不管缓存是否过期都继续使用缓存
      }
      // Download failed and no cache is available. Return the raw URL as explicit degraded
      // behavior: Monet will not be applied (onImgLoaded already guards against HTTP URLs).
      return createRawOnlineWallpaperSource(rawUrl, bustCache)
    } finally {
      endOnlineFetchProgress()
    }

    const newCache = { blob, timestamp: now }

    // 缓存新下载的图像（如果开启了缓存）
    if (settings.background.online.cache.enabled) {
      await cacheOnlineWallpaper(rawUrl, newCache)
    }

    return {
      url: URL.createObjectURL(blob),
      sourceKey: getOnlineMonetSourceKey(rawUrl, now),
      ownedObjectUrl: true,
    }
  },
  [BgType.None]: async () => ({ url: '', sourceKey: '', ownedObjectUrl: false }),
  [BgType.Meadow]: async () => ({ url: '', sourceKey: 'meadow', ownedObjectUrl: false }),
  [BgType.Beach]: async () => ({ url: '', sourceKey: 'beach', ownedObjectUrl: false }),
  [BgType.Ocean]: async () => ({ url: '', sourceKey: 'ocean', ownedObjectUrl: false }),
  [BgType.Map]: async () => ({ url: '', sourceKey: 'map', ownedObjectUrl: false }),
  [BgType.Cosmos]: async () => ({ url: '', sourceKey: 'cosmos', ownedObjectUrl: false }),
  [BgType.Rain]: async () => ({ url: '', sourceKey: 'rain', ownedObjectUrl: false }),
  [BgType.Aura]: async () => ({ url: '', sourceKey: 'aura', ownedObjectUrl: false }),
}

function revokeDiscardedSource(source: BackgroundSource) {
  if (source.ownedObjectUrl && source.url) URL.revokeObjectURL(source.url)
}

function trackBackgroundBlobUrl(source: BackgroundSource) {
  if (source.ownedObjectUrl && source.url) {
    revokeLastBlobUrl()
    lastBlobUrl.value = source.url
    return
  }

  revokeLastBlobUrl()
}

watch(
  [isVideoWallpaper, wallpaperActive],
  ([isVideo]) => {
    if (!isVideo) {
      // 非视频壁纸，确保视频被暂停
      const vid = videoRef.value
      if (vid && !vid.paused) {
        try {
          vid.pause()
        } catch (error) {
          reportVideoPlaybackError('pause', error)
        }
      }
      return
    }

    updateVideoPlayback()
  },
  { immediate: true },
)

let backgroundRequestVersion = 0
let onlineFetchController: AbortController | null = null
let endRemoteImageProgress: (() => void) | null = null
let activeImageFallbackUrl = ''

function clearRemoteImageProgress() {
  endRemoteImageProgress?.()
  endRemoteImageProgress = null
}

function trackRemoteImageLoad(type: BgType, url: string, isVideo: boolean) {
  clearRemoteImageProgress()
  if (isDynamicBgType(type) || type === BgType.None || isVideo || !/^https?:\/\//i.test(url)) {
    return
  }
  endRemoteImageProgress = beginAsyncProgress()
}

let backgroundLoads = 0
let hasDisplayedBackground = false
async function loadBackgroundSource(type: BgType, requestVersion: number, bustCache: boolean) {
  const provider = bgTypeProviders[type]
  if (!provider) return

  if (type === BgType.Bing) await bingWallpaperURLGetter.init()
  else if (type === BgType.Local) {
    await localLibrary.init()
    if (requestVersion !== backgroundRequestVersion) return
    await localLibrary.choose(activeVariant.value)
  }

  // 初始化可能更新 URL 或选中项，先让统一入口接收最新来源，再准备媒体。
  await nextTick()
  if (requestVersion !== backgroundRequestVersion) return
  return provider(bustCache)
}

async function updateBackgroundURL(type: BgType, bustCache = false): Promise<void> {
  backgroundLoads++
  try {
    const requestVersion = ++backgroundRequestVersion
    if (!isDynamicBgType(type) && type !== BgType.None) invalidateMonet()

    let source: BackgroundSource | undefined
    try {
      source = await loadBackgroundSource(type, requestVersion, bustCache)
    } catch (error) {
      if (requestVersion !== backgroundRequestVersion) return
      requestedSource = undefined
      console.error('Failed to update background URL:', error)
      isSwitching.value = false
      initialEntrancePending.value = false
      return
    }
    if (!source) return
    if (requestVersion !== backgroundRequestVersion) {
      revokeDiscardedSource(source)
      return
    }

    if (source.url === bgURL.value && type === renderedType.value) {
      // 新请求可能在旧请求的切换动画期间切回当前壁纸；此时要主动结束旧切换状态。
      isSwitching.value = false
      initialEntrancePending.value = false
      hasDisplayedBackground = true
      activeMonetSourceKey.value = source.sourceKey
      if (source.url !== lastBlobUrl.value) revokeDiscardedSource(source)
      if (!isDynamicBgType(type) && source.url && imageRef.value?.complete) onImgLoaded()
      return
    }

    const animate = bgSwitchAnimEnabled.value && !isDynamicBgType(type)
    // 动态壁纸由场景自身入场，其他壁纸先让旧画面渐隐。
    if (hasDisplayedBackground && animate) {
      isSwitching.value = true
      await promiseTimeout(BG_FADE_DURATION_MS)
      if (requestVersion !== backgroundRequestVersion) {
        revokeDiscardedSource(source)
        return
      }
    }
    if (!animate) isSwitching.value = false
    trackBackgroundBlobUrl(source)
    activeMonetSourceKey.value = source.sourceKey
    renderedType.value = type
    const nextIsVideo = source.local?.item.mediaType === 'video'
    renderedVideo.value = nextIsVideo
    localLibrary.displayed = source.local ?? null
    activeImageFallbackUrl = source.fallbackUrl ?? ''
    trackRemoteImageLoad(type, source.url, nextIsVideo)
    bgURL.value = source.url
    hasDisplayedBackground = true
    await nextTick()
    if (requestVersion !== backgroundRequestVersion) return
    if (
      imageRef.value &&
      imageRef.value.getAttribute('src') === source.url &&
      imageRef.value.complete &&
      imageRef.value.naturalWidth > 0
    ) {
      clearRemoteImageProgress()
    }
    isSwitching.value = false
    if (animate) {
      await promiseTimeout(BG_FADE_DURATION_MS)
      if (requestVersion !== backgroundRequestVersion) return
    }
    initialEntrancePending.value = false
  } finally {
    backgroundLoads--
    if (!backgroundLoads) {
      const current = localLibrary.displayed
      localLibrary.releaseExcept(
        new Set(
          current ? [`${current.variant}:${current.item.id}:${current.item.sha256 ?? ''}`] : [],
        ),
      )
    }
  }
}

const backgroundSource = computed(() => {
  const type = effectiveBgType.value
  if (type === BgType.Local) {
    const variant = activeVariant.value
    return JSON.stringify([
      type,
      variant,
      localLibrary.selected[variant],
      localLibrary.library[variant].items.map((item) => [item.id, item.sha256 ?? '']),
    ])
  }
  return JSON.stringify([
    type,
    type === BgType.Bing
      ? bingUrl.value
      : type === BgType.Online
        ? settings.background.online.url
        : '',
  ])
})

let requestedSource: string | undefined
let backgroundTask = Promise.resolve()

function requestBackgroundUpdate(force = false, bustCache = false) {
  if (!force && requestedSource === backgroundSource.value) return backgroundTask
  requestedSource = backgroundSource.value
  backgroundTask = updateBackgroundURL(effectiveBgType.value, bustCache)
  return backgroundTask
}

const { invalidate: invalidateMonet, onImageLoaded: onImgLoaded } = useBackgroundMonet({
  backgroundUrl: bgURL,
  image: imageRef,
  isVideo: isVideoWallpaper,
  sourceKey: activeMonetSourceKey,
  refreshOnline: () => requestBackgroundUpdate(true),
})

function handleBgImageLoad() {
  activeImageFallbackUrl = ''
  clearRemoteImageProgress()
  onImgLoaded()
}

function handleBgImageError() {
  clearRemoteImageProgress()
  // 带签名或严格校验查询参数的图床在追加 _t 刷新后可能拒绝请求，自动回退原地址避免有效壁纸失效。
  if (
    renderedType.value === BgType.Online &&
    activeImageFallbackUrl &&
    bgURL.value !== activeImageFallbackUrl
  ) {
    const fallbackUrl = activeImageFallbackUrl
    activeImageFallbackUrl = ''
    trackRemoteImageLoad(renderedType.value, fallbackUrl, false)
    bgURL.value = fallbackUrl
  }
}

function handleDynamicError(type: DynamicBgType) {
  if (effectiveBgType.value !== type) return
  if (settings.background.dynamic.random) {
    if (dynamicSelection.retry(type)) return
  } else {
    settings.background.bgType = BgType.None
  }
  void ensureI18nNamespaces('settings').finally(() => {
    void showMessage.error(t(`settings:background.${type}.error`))
  })
}

watch(backgroundSource, () => void requestBackgroundUpdate())

onMounted(async () => {
  await requestBackgroundUpdate()
})

// 暴露刷新方法，供父组件调用
async function refreshBackground() {
  const type = effectiveBgType.value
  try {
    if (type === BgType.Bing) {
      await bingWallpaperURLGetter.refresh(true)
      await requestBackgroundUpdate()
    } else if (type === BgType.Local) {
      await localLibrary.choose(activeVariant.value, true)
      await requestBackgroundUpdate()
    } else if (type === BgType.Online) {
      // Clear IDB cache only; the current blob URL is revoked through
      // updateBackgroundURL's normal revokeLastBlobUrl() path.
      await clearAllOnlineWallpaperCache()
      await requestBackgroundUpdate(true, true)
    }
  } catch (error) {
    console.error('[background] Failed to refresh background:', error)
  }
}
const meadowRef =
  useTemplateRef<InstanceType<typeof import('./MeadowBackground.vue').default>>('meadow')
const beachRef =
  useTemplateRef<InstanceType<typeof import('./BeachBackground.vue').default>>('beach')
const oceanRef =
  useTemplateRef<InstanceType<typeof import('./OceanBackground.vue').default>>('ocean')
const cosmosRef =
  useTemplateRef<InstanceType<typeof import('./CosmosBackground.vue').default>>('cosmos')
const rainRef = useTemplateRef<InstanceType<typeof import('./RainBackground.vue').default>>('rain')
function moveMeadowCharacter(x: number, y: number) {
  meadowRef.value?.moveCharacter(x, y)
}
function triggerWallpaperTap(x: number, y: number) {
  beachRef.value?.ripple(x, y)
  oceanRef.value?.ripple(x, y)
  cosmosRef.value?.burst(x, y)
  rainRef.value?.tap(x, y)
}
function isWallpaperInteractive() {
  return Boolean(beachRef.value || oceanRef.value || cosmosRef.value || rainRef.value)
}
function startWallpaperDrag(x: number, y: number) {
  beachRef.value?.startWaveTrail(x, y)
  oceanRef.value?.startWaveTrail(x, y)
  cosmosRef.value?.startConstellation(x, y)
  rainRef.value?.startWipe(x, y)
}
function moveWallpaperDrag(x: number, y: number) {
  beachRef.value?.moveWaveTrail(x, y)
  oceanRef.value?.moveWaveTrail(x, y)
  cosmosRef.value?.moveConstellation(x, y)
  rainRef.value?.moveWipe(x, y)
}
function endWallpaperDrag() {
  beachRef.value?.endWaveTrail()
  oceanRef.value?.endWaveTrail()
  cosmosRef.value?.endConstellation()
  rainRef.value?.endWipe()
}
defineExpose({
  refreshBackground,
  moveMeadowCharacter,
  triggerWallpaperTap,
  isWallpaperInteractive,
  startWallpaperDrag,
  moveWallpaperDrag,
  endWallpaperDrag,
})

useEventListener('pageshow', async (e) => {
  if (e.persisted) {
    await requestBackgroundUpdate(true)
    if (isVideoWallpaper.value) updateVideoPlayback()
  }
})

// 组件卸载时清理watch
onUnmounted(() => {
  clearRemoteImageProgress()
  stopMonetPageBg()
  // 卸载时释放 Blob URL
  revokeLastBlobUrl()
  localLibrary.displayed = null
  localLibrary.releaseExcept(new Set())
  // 使所有在途背景更新立即过期，避免卸载后继续写入响应式状态。
  backgroundRequestVersion += 1
  // 卸载时取消正在进行的在线壁纸网络请求
  onlineFetchController?.abort()
  onlineFetchController = null
})
</script>

<template>
  <div
    class="background-wrapper noselect"
    aria-hidden="true"
    :style="{
      backgroundColor: wallpaperCanvasBaseColor,
      '--mask-color__light': settings.background.mask.light,
      '--mask-color__night': settings.background.mask.night,
      '--blur-intensity': `${isDynamicBgType(renderedType) ? 0 : settings.background.blur}px`,
      '--background-filter':
        !isDynamicBgType(renderedType) && settings.background.blur > 0
          ? `blur(${settings.background.blur}px)`
          : 'none',
      '--bg-opacity-duration': '0.3s',
    }"
  >
    <div v-if="hasActiveBackgroundMask" class="background-mask"></div>
    <div
      v-if="
        (bgURL || isDynamicBgType(renderedType)) &&
        renderedType !== BgType.None &&
        settings.background.vignette
      "
      class="background__vignette"
    />
    <div
      v-if="settings.perf.focus.dim"
      class="background__focus-dim"
      :class="{
        'background__focus-dim--active': isFocusDimActive,
        'background__focus-dim--with-mask': hasActiveBackgroundMask,
      }"
    />
    <Transition
      name="bg-fade"
      :css="bgSwitchAnimEnabled"
      @before-leave="(element) => element.querySelector('video')?.pause()"
    >
      <div
        :key="isDynamicBgType(renderedType) ? renderedType : bgURL"
        v-show="!isSwitching"
        class="background-container"
        :class="[
          backgroundCss,
          {
            'background-container--dynamic': isDynamicBgType(renderedType),
            'background-container--map-direct':
              renderedType === BgType.Map &&
              (settings.background.dynamic.disableEntrance || prefersReducedMotion),
          },
        ]"
        :style="{
          scale: isDynamicBgType(renderedType) ? 1 : backgroundScale,
          translate: backgroundTranslate,
          '--parallax-inset': `${containerParallaxInset}px`,
        }"
      >
        <MeadowBackground
          v-if="renderedType === BgType.Meadow"
          ref="meadow"
          @error="handleDynamicError(BgType.Meadow)"
        />
        <BeachBackground
          v-else-if="renderedType === BgType.Beach"
          ref="beach"
          @error="handleDynamicError(BgType.Beach)"
        />
        <OceanBackground
          v-else-if="renderedType === BgType.Ocean"
          ref="ocean"
          @error="handleDynamicError(BgType.Ocean)"
        />
        <MapBackground
          v-else-if="renderedType === BgType.Map"
          :quick-links-ready="quickLinksReady"
          @error="handleDynamicError(BgType.Map)"
        />
        <CosmosBackground
          v-else-if="renderedType === BgType.Cosmos"
          ref="cosmos"
          @error="handleDynamicError(BgType.Cosmos)"
        />
        <RainBackground
          v-else-if="renderedType === BgType.Rain"
          ref="rain"
          @error="handleDynamicError(BgType.Rain)"
        />
        <AuraBackground
          v-else-if="renderedType === BgType.Aura"
          @error="handleDynamicError(BgType.Aura)"
        />
        <video
          v-else-if="isVideoWallpaper"
          class="background background--video"
          ref="videoRef"
          :src="bgURL || ''"
          autoplay
          muted
          loop
          playsinline
          @loadeddata="updateVideoPlayback"
          @error="reportVideoLoadError"
        ></video>
        <img
          v-else-if="bgURL"
          class="background"
          ref="imageRef"
          :src="bgURL"
          alt=""
          @load="handleBgImageLoad"
          @error="handleBgImageError"
        />
      </div>
    </Transition>
  </div>
</template>

<style lang="scss">
.background-wrapper {
  --background-mask-color: var(--mask-color__light);

  position: fixed;
  inset: 0;
  z-index: -1;
  width: 100%;
  height: 100lvh;
  min-height: 100%;
  overflow: hidden;
}

.background-mask {
  position: absolute;
  width: 100%;
  height: 100%;
  background-color: var(--background-mask-color);
  transition: background-color var(--el-transition-duration-fast) cubic-bezier(0.65, 0.05, 0.1, 1);

  html.reduced-motion & {
    transition: none;
  }
}

.background__focus-dim {
  --focus-dim-color: rgb(0 0 0 / 32%);

  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background-color: var(--focus-dim-color);
  opacity: 0;
  transition: opacity var(--el-transition-duration-fast) cubic-bezier(0.65, 0.05, 0.1, 1);

  &--with-mask {
    --focus-dim-color: rgb(0 0 0 / 22%);
  }

  &--active {
    opacity: 1;
  }

  html.reduced-motion & {
    transition: none;
  }
}

html.dark .background-wrapper {
  --background-mask-color: var(--mask-color__night);

  .background__focus-dim {
    --focus-dim-color: rgb(0 0 0 / 42%);

    &--with-mask {
      --focus-dim-color: rgb(0 0 0 / 28%);
    }
  }
}

.dynamic-background,
.dynamic-background__canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.dynamic-background {
  overflow: hidden;
  pointer-events: none;
}

.background-container {
  position: absolute;
  inset: calc(var(--blur-intensity) * -2 - var(--parallax-inset));
  z-index: -2;
  filter: var(--background-filter);
  transition:
    scale var(--el-transition-duration-fast) cubic-bezier(0.65, 0.05, 0.1, 1),
    filter var(--el-transition-duration-fast) cubic-bezier(0.65, 0.05, 0.1, 1),
    opacity var(--bg-opacity-duration),
    inset var(--el-transition-duration-fast);

  &--dynamic {
    transition: opacity var(--bg-opacity-duration);
  }

  html.reduced-motion & {
    &,
    &--dynamic {
      transition: none;
    }
  }

  &--focused {
    &__blur {
      filter: blur(calc(var(--blur-intensity) + 10px));
    }
  }
}

.background {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

video.background {
  width: calc(100% + 4 * var(--blur-intensity));
  height: calc(100% + 4 * var(--blur-intensity));
}

.background__vignette {
  position: absolute;
  top: 0;
  left: 0;
  z-index: -1;
  width: 100%;
  height: 100%;
  pointer-events: none;
  background: radial-gradient(rgb(0 0 0 / 0%) 33%, rgb(0 0 0 / 100%) 166%);
}
</style>
