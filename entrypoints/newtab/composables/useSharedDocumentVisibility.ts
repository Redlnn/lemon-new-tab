import { createSharedComposable, useDocumentVisibility } from '@vueuse/core'

export const useSharedDocumentVisibility = createSharedComposable(useDocumentVisibility)
