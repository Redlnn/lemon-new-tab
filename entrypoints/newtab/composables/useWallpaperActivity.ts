import { toValue, type MaybeRefOrGetter } from 'vue'

import { subscribeWindowFocus } from '@platform/runtime'

import { useSettingsStore } from '@/shared/settings'

import { useSharedDocumentVisibility } from './useSharedDocumentVisibility'

export function useWallpaperActivity(options?: { ignoreBlurPause?: MaybeRefOrGetter<boolean> }) {
  const settings = useSettingsStore()
  const visibility = useSharedDocumentVisibility()
  const windowFocused = ref(true)
  let stopWindowFocus: (() => void) | null = null

  onMounted(() => {
    stopWindowFocus = subscribeWindowFocus((focused) => {
      windowFocused.value = focused
    })
  })

  onBeforeUnmount(() => {
    stopWindowFocus?.()
    stopWindowFocus = null
  })

  return computed(() => {
    if (!settings.background.pauseWhenHidden) return true
    if (visibility.value !== 'visible') return false
    if (!settings.background.pauseOnBlur || toValue(options?.ignoreBlurPause)) return true
    return windowFocused.value
  })
}
