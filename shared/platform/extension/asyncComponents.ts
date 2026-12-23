import { defineAsyncComponent } from 'vue'

import { ensureI18nNamespaces } from '@/shared/i18n'

import BookmarkBtn from '@newtab/components/ActionBtn/BookmarkBtn.vue'
import YiYan from '@newtab/components/YiYan.vue'

import type { PlatformAsyncComponents } from '../types'

export const platformAsyncComponents: PlatformAsyncComponents = {
  bookmarkBtn: BookmarkBtn,
  yiyan: YiYan,
  bookmarkDialog: defineAsyncComponent(() => import('@newtab/components/Bookmark/index.vue')),
  permissionDialog: defineAsyncComponent(() => import('@newtab/components/PermissionDialog.vue')),
  syncRetirementDialog: defineAsyncComponent(
    () => import('@newtab/components/SyncRetirementDialog.vue'),
  ),
  bookmarkSidebarSettings: defineAsyncComponent(
    () => import('@newtab/components/SettingsPage/Settings/BookmarkSidebarSettings.vue'),
  ),
  yiyanSettings: defineAsyncComponent(
    () => import('@newtab/components/SettingsPage/Settings/YiyanSettings.vue'),
  ),
  webdavSyncSettings: defineAsyncComponent(async () => {
    const [, mod] = await Promise.all([
      ensureI18nNamespaces('webdav'),
      import('@newtab/components/SettingsPage/Settings/WebDavSyncSettings.vue'),
    ])
    return mod
  }),
  aboutExtensionPromoCard: null,
  webFaqLimitationsItem: null,
}
