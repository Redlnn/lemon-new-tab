import { useEventListener, useRafFn } from '@vueuse/core'

import { useSettingsStore } from '@/shared/settings'

import {
  injectDynamicParallax,
  type ParallaxOffset,
} from '@newtab/composables/useBackgroundParallax'
import { useFocusState } from '@newtab/composables/useFocus'
import { useWallpaperActivity } from '@newtab/composables/useWallpaperActivity'
import { isOnlyTouchDevice } from '@newtab/shared/touch'
import { isDockedKeyboardOpen } from '@newtab/shared/viewport'

import { useDynamicWallpaperNightTheme } from './useDynamicWallpaperTheme'
import { MAX_FRAME_DELTA_SECONDS } from './viewport'

const QUICK_LINKS_BOUNDS_SELECTOR = '.quick-links__slide-track'

const isNonLayoutTransition = (property: string) =>
  property === 'opacity' ||
  property === 'transform' ||
  property === 'box-shadow' ||
  property === 'text-shadow' ||
  property.endsWith('color') ||
  property.endsWith('radius')

type DynamicRenderer = {
  isContextLost?: () => boolean
  isEntranceDone?: () => boolean
  startResize?: () => void
  resizeViewport: () => boolean
  resize: (bounds: DOMRect | null) => void
  dispose: (contextLost?: boolean) => void
}

export function useDynamicWallpaper<T extends DynamicRenderer>(options: {
  name: string
  create: () => T
  draw: (renderer: T, time: number, bounds: DOMRect | null, parallax: ParallaxOffset) => void
  ready?: () => boolean
  fps: () => number
  freezeBoundsOnSearchLift?: boolean
  onError: () => void
}) {
  const settings = useSettingsStore()
  const focusStore = useFocusState()
  const dynamicParallax = injectDynamicParallax()
  const isSearchLifted = computed(() => focusStore.isFocused && isDockedKeyboardOpen.value)
  const entranceDone = ref(false)
  const running = useWallpaperActivity({
    ignoreBlurPause: () => !entranceDone.value,
  })
  const contextLost = ref(false)
  const canDraw = computed(() => !contextLost.value && running.value && (options.ready?.() ?? true))
  const night = useDynamicWallpaperNightTheme()
  let renderer: T | undefined
  let initRaf: number | undefined
  let initTimer: ReturnType<typeof setTimeout> | undefined
  let layoutTimer: ReturnType<typeof setTimeout> | undefined
  let resizeTimer: ReturnType<typeof setTimeout> | undefined
  let resizeObserver: ResizeObserver | undefined
  let mutationObserver: MutationObserver | undefined
  let observed: Element | null = null
  let bounds: DOMRect | null = null
  const smoothParallax: ParallaxOffset = { x: 0, y: 0 }
  let elapsed = 0
  let lastTick = 0
  let nextFrame = 0
  let frameInterval = 1000 / options.fps()
  let drawActive = false
  let viewportWidth = window.innerWidth
  let viewportHeight = window.innerHeight
  let pixelRatio = window.devicePixelRatio
  let viewportDirty = false
  let disposed = false
  let failed = false

  const syncEntranceDone = () => {
    if (!entranceDone.value && renderer && (renderer.isEntranceDone?.() ?? true)) {
      entranceDone.value = true
    }
  }
  const fail = () => {
    if (disposed || failed) return
    failed = true
    drawActive = false
    pauseFrames()
    options.onError()
  }
  const locate = () => {
    if (disposed) return
    if (isSearchLifted.value) {
      if (options.freezeBoundsOnSearchLift) return
      if (!settings.quickLinks.showOnSearchFocus) {
        bounds = null
        return
      }
    }
    // 测量静止的滑动轨道容器而非参与 translateX 翻页/手势动画的当前页，避免翻页途中位置偏移触发背景重算。
    const target =
      settings.quickLinks.enabled && !settings.quickLinks.useScroll
        ? document.querySelector(QUICK_LINKS_BOUNDS_SELECTOR)
        : null
    if (target !== observed) {
      if (observed) resizeObserver?.unobserve(observed)
      observed = target
      if (observed) resizeObserver?.observe(observed)
    }
    const rect = target?.getBoundingClientRect()
    const inset = dynamicParallax?.inset.value ?? 0
    bounds =
      rect && rect.width > 0 && rect.height > 0
        ? new DOMRect(rect.left + inset, rect.top + inset, rect.width, rect.height)
        : null
  }
  const scheduleLayoutAfter = (delay: number) => {
    clearTimeout(layoutTimer)
    layoutTimer = setTimeout(locate, delay)
  }
  const scheduleLayout = () => scheduleLayoutAfter(180)
  const { pause: pauseFrames, resume: resumeFrames } = useRafFn(
    ({ timestamp: now }) => {
      if (!drawActive || !renderer || failed) return
      const due = now + 0.1 >= nextFrame
      try {
        // A display scale change can occur without a window resize event.
        if (pixelRatio !== window.devicePixelRatio) scheduleResize()
        const resized = viewportDirty && renderer.resizeViewport()
        viewportDirty = false
        if (!due && !resized) return
        if (due) {
          // Keep the fractional deadline across display refreshes and drop missed frames.
          const deadline = nextFrame || now
          nextFrame =
            deadline +
            Math.max(1, Math.floor((now + 0.1 - deadline) / frameInterval) + 1) * frameInterval
        }
        const stepDt = lastTick ? Math.min((now - lastTick) / 1000, MAX_FRAME_DELTA_SECONDS) : 0
        elapsed += stepDt
        lastTick = now
        const target = dynamicParallax?.offset
        if (
          target &&
          (target.x !== 0 || target.y !== 0 || smoothParallax.x !== 0 || smoothParallax.y !== 0)
        ) {
          if (stepDt > 0) {
            const blend = 1 - Math.exp(-stepDt * 12)
            smoothParallax.x += (target.x - smoothParallax.x) * blend
            smoothParallax.y += (target.y - smoothParallax.y) * blend
            if (target.x === 0 && Math.abs(smoothParallax.x) < 1e-4) smoothParallax.x = 0
            if (target.y === 0 && Math.abs(smoothParallax.y) < 1e-4) smoothParallax.y = 0
          } else {
            smoothParallax.x = target.x
            smoothParallax.y = target.y
          }
        }
        options.draw(renderer, elapsed, bounds, smoothParallax)
        syncEntranceDone()
      } catch (error) {
        if (renderer?.isContextLost?.()) return
        console.error(`[${options.name}] Could not render:`, error)
        fail()
      }
    },
    { immediate: false },
  )
  const resize = () => {
    clearTimeout(resizeTimer)
    if (!canDraw.value || !renderer || failed) return
    try {
      viewportDirty = false
      viewportWidth = window.innerWidth
      viewportHeight = window.innerHeight
      pixelRatio = window.devicePixelRatio
      locate()
      renderer.resize(bounds)
      scheduleLayout()
      options.draw(renderer, elapsed, bounds, smoothParallax)
      syncEntranceDone()
    } catch (error) {
      if (renderer?.isContextLost?.()) return
      console.error(`[${options.name}] Could not resize:`, error)
      fail()
    }
  }
  const updateRunning = () => {
    pauseFrames()
    lastTick = 0
    nextFrame = 0
    drawActive = Boolean(canDraw.value && renderer && !failed)
    if (drawActive) {
      resize()
      if (canDraw.value && !failed) resumeFrames()
      else drawActive = false
    }
  }
  const isKeyboardResize = () =>
    window.innerWidth === viewportWidth &&
    pixelRatio === window.devicePixelRatio &&
    (isDockedKeyboardOpen.value ||
      (focusStore.isFocused && isOnlyTouchDevice.value && window.innerHeight < viewportHeight))
  const scheduleResize = () => {
    if (
      isKeyboardResize() ||
      (viewportWidth === window.innerWidth &&
        viewportHeight === window.innerHeight &&
        pixelRatio === window.devicePixelRatio)
    )
      return
    clearTimeout(resizeTimer)
    if (canDraw.value && renderer && !failed) {
      viewportWidth = window.innerWidth
      viewportHeight = window.innerHeight
      pixelRatio = window.devicePixelRatio
      renderer.startResize?.()
      // Resize the backing canvas before the next paint so the browser never
      // displays a stretched frame. Scene layout remains debounced separately.
      viewportDirty = true
      resizeTimer = setTimeout(resize, 180)
    }
  }
  const handleWindowFocus = () => {
    // 新标签页初始焦点在地址栏，用户首次与页面交互会触发 window focus；视口未变化时不应触发缩放。
    if (
      !isKeyboardResize() &&
      (viewportWidth !== window.innerWidth ||
        viewportHeight !== window.innerHeight ||
        pixelRatio !== window.devicePixelRatio)
    )
      scheduleResize()
  }
  useEventListener(window, 'resize', scheduleResize)
  useEventListener(window, 'focus', handleWindowFocus)
  useEventListener(document, 'transitionend', (event: TransitionEvent) => {
    if (
      !isNonLayoutTransition(event.propertyName) &&
      event.target instanceof Element &&
      event.target.closest('.quick-links, .app')
    )
      scheduleLayout()
  })
  watch(canDraw, updateRunning, { flush: 'post' })
  if (dynamicParallax) {
    watch(
      dynamicParallax.inset,
      (inset) => {
        if (inset === 0) {
          smoothParallax.x = 0
          smoothParallax.y = 0
        }
        resize()
      },
      { flush: 'post' },
    )
  }
  watch(options.fps, (fps) => {
    frameInterval = 1000 / fps
    nextFrame = 0
  })
  watch(
    [isSearchLifted, () => settings.quickLinks.showOnSearchFocus],
    ([lifted], [wasLifted]) => {
      if (lifted) {
        clearTimeout(layoutTimer)
        if (!options.freezeBoundsOnSearchLift && !settings.quickLinks.showOnSearchFocus) {
          bounds = null
        } else if (!options.freezeBoundsOnSearchLift) {
          scheduleLayoutAfter(240)
        }
      } else if (wasLifted) {
        // 等 .app 顶部间距过渡结束后再测量，避免恢复途中读到中间位置。
        scheduleLayoutAfter(240)
      }
    },
    { flush: 'post' },
  )
  watch(() => [settings.quickLinks, settings.layout, settings.dock], scheduleLayout, {
    deep: true,
    flush: 'post',
  })
  const initRenderer = () => {
    if (disposed || failed || renderer) return
    try {
      renderer = options.create()
      resizeObserver = new ResizeObserver(scheduleLayout)
      mutationObserver = new MutationObserver(() => {
        if (!settings.quickLinks.enabled || settings.quickLinks.useScroll) return
        const current = document.querySelector(QUICK_LINKS_BOUNDS_SELECTOR)
        if (current !== observed) scheduleLayout()
      })
      mutationObserver.observe(document.body, { childList: true, subtree: true })
      locate()
      updateRunning()
    } catch (error) {
      console.error(`[${options.name}] Could not initialize renderer:`, error)
      fail()
    }
  }
  onMounted(() => {
    // 让出首帧绘制，避免 WebGL 着色器编译或地图初始化阻塞时钟与搜索框上屏。
    initRaf = requestAnimationFrame(() => {
      initRaf = undefined
      initTimer = setTimeout(() => {
        initTimer = undefined
        initRenderer()
      }, 0)
    })
  })
  onBeforeUnmount(() => {
    disposed = true
    if (initRaf !== undefined) cancelAnimationFrame(initRaf)
    clearTimeout(initTimer)
    pauseFrames()
    clearTimeout(layoutTimer)
    clearTimeout(resizeTimer)
    resizeObserver?.disconnect()
    mutationObserver?.disconnect()
    renderer?.dispose()
    renderer = undefined
  })
  return {
    running: canDraw,
    night,
    fail,
    loseContext() {
      if (disposed || failed || contextLost.value) return
      contextLost.value = true
      drawActive = false
      pauseFrames()
      renderer?.dispose(true)
      renderer = undefined
    },
    restoreContext() {
      if (disposed || failed || !contextLost.value) return
      try {
        renderer = options.create()
        contextLost.value = false
      } catch (error) {
        console.error(`[${options.name}] Could not restore renderer:`, error)
        fail()
      }
    },
    getRenderer: () => (failed ? undefined : renderer),
    getParallaxInset: () => dynamicParallax?.inset.value ?? 0,
    toCanvasPoint(x: number, y: number): [number, number] {
      const inset = dynamicParallax?.inset.value ?? 0
      return [x + inset, y + inset]
    },
  }
}
