import { createSharedComposable, useEventListener } from '@vueuse/core'

export const useImeAwareDialog = createSharedComposable(() => {
  const isComposing = ref(false)

  useEventListener(document, 'compositionstart', () => {
    isComposing.value = true
  })
  useEventListener(document, 'compositionend', () => {
    isComposing.value = false
  })

  return { isComposing }
})
