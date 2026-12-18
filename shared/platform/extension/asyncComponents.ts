import { defineAsyncComponent } from 'vue'

import type { PlatformAsyncComponents } from '../types'

export const platformAsyncComponents: PlatformAsyncComponents = {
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
  webdavSyncSettings: defineAsyncComponent(
    () => import('@newtab/components/SettingsPage/Settings/WebDavSyncSettings.vue'),
  ),
}
