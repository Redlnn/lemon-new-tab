import { useColorMode, useStorage } from '@vueuse/core'

import { IS_WEB } from '@/shared/platform/capabilities'
import {
  getUiPreferences,
  patchUiPreferences,
  type UiPreferencesV1,
  uiPreferencesStorage,
} from '@/shared/uiPreferences'
import type { ColorModePreference } from '@/shared/webdavSync/types'

const COLOR_SCHEME_STORAGE_KEY = 'lemon-color-scheme'
const LEGACY_COLOR_SCHEME_STORAGE_KEY = 'vueuse-color-scheme'

function isColorMode(value: string): value is ColorModePreference {
  return value === 'auto' || value === 'dark' || value === 'light'
}

// 扩展版独占扩展源，首次读取时平滑迁移历史默认键；网页版仅读写应用专属键，避免干扰同源其他应用。
if (!IS_WEB && typeof localStorage !== 'undefined') {
  try {
    if (localStorage.getItem(COLOR_SCHEME_STORAGE_KEY) === null) {
      const legacy = localStorage.getItem(LEGACY_COLOR_SCHEME_STORAGE_KEY)
      if (legacy && isColorMode(legacy)) {
        localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, legacy)
      }
    }
  } catch {
    // 忽略受限环境异常。
  }
}

// 同步写入启动缓存；所有组件共享此状态，避免多个 useDark 实例重写根元素。
const preference = useStorage<ColorModePreference>(COLOR_SCHEME_STORAGE_KEY, 'auto', undefined, {
  flush: 'sync',
  serializer: {
    read: (value) => (isColorMode(value) ? value : 'auto'),
    write: (value) => value,
  },
})

export const colorMode = useColorMode({
  storageRef: preference,
  // 单例统一更新主题，保留 CSS 渐变，避免 VueUse 的全局过渡禁用样式打断动画。
  disableTransition: false,
  modes: {
    dark: 'dark',
    light: 'light',
    auto: '',
  },
})

export const currentColorMode = readonly(preference)
export const isDark = computed(() => colorMode.value === 'dark')

export function setColorMode(value: ColorModePreference) {
  if (value === currentColorMode.value) return
  preference.value = value
  void patchUiPreferences({ colorMode: value })
}

let initialized = false

export async function initColorModePreference(initialPreferences?: UiPreferencesV1) {
  if (initialized) return
  initialized = true

  const stored = initialPreferences ?? (await getUiPreferences())
  if (stored.colorMode) {
    preference.value = stored.colorMode
  } else {
    await patchUiPreferences({ colorMode: preference.value })
  }

  uiPreferencesStorage.watch((next) => {
    if (next?.colorMode) preference.value = next.colorMode
  })
}
