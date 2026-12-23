import { defineStorageItem } from '@platform/storage'

import { CAP_FAVICON_CACHE_HINT, CAP_RETIRED_CLOUD_SYNC } from '@/shared/platform/capabilities'

/** 是否已向用户展示过图标缓存提示通知（仅展示一次） */
export const shownFaviconCacheHintStorage = CAP_FAVICON_CACHE_HINT
  ? defineStorageItem<boolean>('local:shownFaviconCacheHint', { fallback: false })
  : null

// TODO(sync-retirement): 与历史云同步启动检查一并删除。
export const retiredCloudSyncNoticeShownStorage = CAP_RETIRED_CLOUD_SYNC
  ? defineStorageItem<boolean>('session:retiredCloudSyncNoticeShown', { fallback: false })
  : null
