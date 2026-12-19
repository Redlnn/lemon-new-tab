import { useDocumentVisibility } from '@vueuse/core'

import { subscribeWindowFocus } from '@platform/runtime'

import { useSettingsStore } from '@/shared/settings'

export function useWallpaperActivity() {
  const settings = useSettingsStore()
  const visibility = useDocumentVisibility()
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

  return computed(
    () =>
      !settings.background.pauseWhenHidden ||
      (visibility.value === 'visible' && (!settings.background.pauseOnBlur || windowFocused.value)),
  )
}
