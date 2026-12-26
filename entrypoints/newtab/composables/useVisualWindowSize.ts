import { createSharedComposable, useWindowSize } from '@vueuse/core'

export const useVisualWindowSize = createSharedComposable(() => useWindowSize({ type: 'visual' }))
