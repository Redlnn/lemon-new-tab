import { useEventListener } from '@vueuse/core'
import { inject, provide, type InjectionKey, type Ref } from 'vue'

import { ensureI18nNamespaces } from '@/shared/i18n'
import { useSettingsStore } from '@/shared/settings'

import { showMessage } from '@newtab/shared/feedback'
import { isOnlyTouchDevice } from '@newtab/shared/touch'

type DeviceOrientationPermissionConstructor = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>
}

export interface ParallaxOffset {
  x: number
  y: number
}

export interface DynamicParallaxContext {
  offset: Readonly<ParallaxOffset>
  inset: Ref<number>
}

const DYNAMIC_PARALLAX_KEY: InjectionKey<DynamicParallaxContext> = Symbol('dynamic-parallax')

export function provideDynamicParallax(offset: Readonly<ParallaxOffset>, inset: Ref<number>) {
  provide(DYNAMIC_PARALLAX_KEY, { offset, inset })
}

export function injectDynamicParallax(): DynamicParallaxContext | null {
  return inject(DYNAMIC_PARALLAX_KEY, null)
}

export const PARALLAX_STRENGTH = 20
export const MAP_PARALLAX_STRENGTH = 10
export const DYNAMIC_PARALLAX_STRENGTH = 24
export const DYNAMIC_PARALLAX_INSET = 28

function formatParallaxTranslate(offset: ParallaxOffset, strength: number): string {
  if (strength <= 0 || (offset.x === 0 && offset.y === 0)) return ''
  return `${(offset.x * strength).toFixed(2)}px ${(offset.y * strength).toFixed(2)}px`
}
const MAX_TILT_DEG = 20
const BASELINE_FOLLOW = 0.015
const TILT_SMOOTHING = 0.18
const GIMBAL_LOCK_BETA = 85
const GIMBAL_JUMP_THRESHOLD = 60

export const isMotionParallaxSupported =
  typeof window !== 'undefined' && 'DeviceOrientationEvent' in window

function getRequestPermissionFn() {
  if (!isMotionParallaxSupported) return undefined
  const ctor = window.DeviceOrientationEvent as DeviceOrientationPermissionConstructor
  return typeof ctor.requestPermission === 'function'
    ? ctor.requestPermission.bind(ctor)
    : undefined
}

export async function requestMotionParallaxPermission(): Promise<
  'granted' | 'denied' | 'unsupported'
> {
  if (!isMotionParallaxSupported) return 'unsupported'

  const requestPermission = getRequestPermissionFn()
  if (requestPermission) {
    try {
      return (await requestPermission()) === 'granted' ? 'granted' : 'denied'
    } catch {
      return 'denied'
    }
  }

  try {
    const status = await navigator.permissions?.query({ name: 'accelerometer' as PermissionName })
    if (status?.state === 'denied') return 'denied'
  } catch {
    // Firefox 与部分移动端 WebView 不支持通过 Permissions API 查询传感器权限，直接监听即可。
  }
  return 'granted'
}

export async function applyBackgroundParallaxSetting(
  enabled: boolean,
  t: (key: string) => string,
): Promise<boolean> {
  const settings = useSettingsStore()
  if (!enabled || !isOnlyTouchDevice.value) {
    settings.background.parallax = enabled
    return true
  }

  const permission = await requestMotionParallaxPermission()
  if (permission === 'granted') {
    settings.background.parallax = true
    return true
  }

  settings.background.parallax = false
  await ensureI18nNamespaces('settings')
  void showMessage.warning(
    t(
      permission === 'unsupported'
        ? 'settings:background.parallaxUnsupported'
        : 'settings:background.parallaxPermissionDenied',
    ),
  )
  return false
}

function getScreenAngle(): number {
  const angle = window.screen?.orientation?.angle
  if (typeof angle === 'number') return ((angle % 360) + 360) % 360
  const legacy = (window as Window & { orientation?: number }).orientation
  return typeof legacy === 'number' ? ((legacy % 360) + 360) % 360 : 0
}

function wrapDelta(delta: number): number {
  if (delta > 180) return delta - 360
  if (delta < -180) return delta + 360
  return delta
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

export function useBackgroundParallax(
  enabled: Ref<boolean>,
  paused: Ref<boolean>,
  cssStrength?: Ref<number>,
) {
  // 纯可变对象供动态壁纸 RAF 直接读取，避免鼠标/传感器高频更新触发 Vue 组件树重渲染。
  const offset: ParallaxOffset = { x: 0, y: 0 }
  const translate = ref('')

  let throttleTimer: ReturnType<typeof setTimeout> | null = null
  let pendingX = 0
  let pendingY = 0
  let hasPending = false
  let lastCommitTime = 0

  const cancelPendingCommit = () => {
    if (throttleTimer !== null) {
      clearTimeout(throttleTimer)
      throttleTimer = null
    }
    hasPending = false
  }

  const syncTranslate = () => {
    const strength = cssStrength ? cssStrength.value : PARALLAX_STRENGTH
    translate.value =
      !enabled.value || paused.value ? '' : formatParallaxTranslate(offset, strength)
  }

  const resetOffset = () => {
    cancelPendingCommit()
    offset.x = 0
    offset.y = 0
    translate.value = ''
  }

  const applyOffset = (nx: number, ny: number) => {
    if (!enabled.value || paused.value) return
    let changed = false
    if (Math.abs(nx - offset.x) > 0.002) {
      offset.x = nx
      changed = true
    }
    if (Math.abs(ny - offset.y) > 0.002) {
      offset.y = ny
      changed = true
    }
    if (changed) syncTranslate()
  }

  const commitOffset = (nx: number, ny: number) => {
    if (!enabled.value || paused.value) return
    const now = performance.now()
    const remaining = 33 - (now - lastCommitTime)
    if (remaining <= 0) {
      cancelPendingCommit()
      lastCommitTime = now
      applyOffset(nx, ny)
      return
    }
    pendingX = nx
    pendingY = ny
    hasPending = true
    if (throttleTimer === null) {
      throttleTimer = setTimeout(() => {
        throttleTimer = null
        if (!hasPending) return
        hasPending = false
        lastCommitTime = performance.now()
        applyOffset(pendingX, pendingY)
      }, remaining)
    }
  }

  if (cssStrength) watch(cssStrength, syncTranslate)

  watchEffect((onCleanup) => {
    if (!enabled.value || paused.value) {
      resetOffset()
      return
    }

    if (!isOnlyTouchDevice.value) {
      const onMouseMove = (event: MouseEvent) => {
        const nx = (0.5 - event.clientX / window.innerWidth) * 2
        const ny = (0.5 - event.clientY / window.innerHeight) * 2
        commitOffset(nx, ny)
      }

      const stopMove = useEventListener(window, 'mousemove', onMouseMove, { passive: true })
      const stopLeave = useEventListener(document, 'mouseleave', resetOffset)

      onCleanup(() => {
        stopMove()
        stopLeave()
        resetOffset()
      })
      return
    }

    if (!isMotionParallaxSupported) return

    let baseX: number | null = null
    let baseY: number | null = null
    let smoothX = 0
    let smoothY = 0

    const resetBaseline = () => {
      baseX = null
      baseY = null
      smoothX = 0
      smoothY = 0
      resetOffset()
    }

    const onOrientation = (event: DeviceOrientationEvent) => {
      if (event.beta === null || event.gamma === null) return

      const angle = getScreenAngle()
      let tiltX = event.gamma
      let tiltY = event.beta
      if (angle === 90) {
        tiltX = event.beta
        tiltY = -event.gamma
      } else if (angle === 270) {
        tiltX = -event.beta
        tiltY = event.gamma
      } else if (angle === 180) {
        tiltX = -event.gamma
        tiltY = -event.beta
      }

      if (baseX === null || baseY === null) {
        baseX = tiltX
        baseY = tiltY
        return
      }

      const rawDeltaX = wrapDelta(tiltX - baseX)
      const rawDeltaY = wrapDelta(tiltY - baseY)

      // 竖直持握接近 ±90° 时欧拉角 gamma 容易跳变，丢弃单帧异常跳变避免画面抽动。
      if (
        Math.abs(event.beta) > GIMBAL_LOCK_BETA &&
        (Math.abs(rawDeltaX) > GIMBAL_JUMP_THRESHOLD || Math.abs(rawDeltaY) > GIMBAL_JUMP_THRESHOLD)
      ) {
        return
      }

      baseX += rawDeltaX * BASELINE_FOLLOW
      baseY += rawDeltaY * BASELINE_FOLLOW

      const targetX = clamp(rawDeltaX, -MAX_TILT_DEG, MAX_TILT_DEG) / MAX_TILT_DEG
      const targetY = clamp(rawDeltaY, -MAX_TILT_DEG, MAX_TILT_DEG) / MAX_TILT_DEG

      smoothX += (targetX - smoothX) * TILT_SMOOTHING
      smoothY += (targetY - smoothY) * TILT_SMOOTHING
      commitOffset(smoothX, smoothY)
    }

    const stopOrientation = useEventListener(window, 'deviceorientation', onOrientation, {
      passive: true,
    })
    const stopRotate = useEventListener(window, 'orientationchange', resetBaseline)

    onCleanup(() => {
      stopOrientation()
      stopRotate()
      resetOffset()
    })
  })

  return { offset: offset as Readonly<ParallaxOffset>, translate: readonly(translate) }
}
