import { defineAsyncComponent } from 'vue'

import type { PlatformAsyncComponents } from '../types'

export const platformAsyncComponents: PlatformAsyncComponents = {
  bookmarkBtn: null,
  yiyan: null,
  bookmarkDialog: null,
  permissionDialog: null,
  syncRetirementDialog: null,
  bookmarkSidebarSettings: null,
  yiyanSettings: null,
  webdavSyncSettings: null,
  aboutExtensionPromoCard: defineAsyncComponent(
    () => import('@newtab/components/AboutExtensionPromoCard.vue'),
  ),
  webFaqLimitationsItem: defineAsyncComponent(
    () => import('@newtab/components/WebFaqLimitationsItem.vue'),
  ),
}
