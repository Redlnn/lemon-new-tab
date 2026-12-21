import { useEventListener, useThrottleFn } from '@vueuse/core'
import type { Ref } from 'vue'

import { ElMessage } from 'element-plus'

import { useSettingsStore } from '@/shared/settings'

import { isOnlyTouchDevice } from '@newtab/shared/touch'

type DeviceOrientationPermissionConstructor = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>
}

const PARALLAX_STRENGTH = 20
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
  ElMessage.warning(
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

export function useBackgroundParallax(enabled: Ref<boolean>, paused: Ref<boolean>) {
  const offsetX = ref(0)
  const offsetY = ref(0)

  const commitOffset = useThrottleFn(
    (nx: number, ny: number) => {
      if (Math.abs(nx - offsetX.value) > 0.002) offsetX.value = nx
      if (Math.abs(ny - offsetY.value) > 0.002) offsetY.value = ny
    },
    33,
    true,
  )

  watchEffect((onCleanup) => {
    if (!enabled.value || paused.value) {
      offsetX.value = 0
      offsetY.value = 0
      return
    }

    if (!isOnlyTouchDevice.value) {
      const onMouseMove = (event: MouseEvent) => {
        const nx = (0.5 - event.clientX / window.innerWidth) * 2
        const ny = (0.5 - event.clientY / window.innerHeight) * 2
        commitOffset(nx, ny)
      }
      const onMouseLeave = () => {
        offsetX.value = 0
        offsetY.value = 0
      }

      const stopMove = useEventListener(window, 'mousemove', onMouseMove, { passive: true })
      const stopLeave = useEventListener(document, 'mouseleave', onMouseLeave)

      onCleanup(() => {
        stopMove()
        stopLeave()
        offsetX.value = 0
        offsetY.value = 0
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
      offsetX.value = 0
      offsetY.value = 0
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
      offsetX.value = 0
      offsetY.value = 0
    })
  })

  return computed(() => {
    if (!enabled.value || paused.value) return ''
    if (offsetX.value === 0 && offsetY.value === 0) return ''
    return `${(offsetX.value * PARALLAX_STRENGTH).toFixed(2)}px ${(offsetY.value * PARALLAX_STRENGTH).toFixed(2)}px`
  })
}
