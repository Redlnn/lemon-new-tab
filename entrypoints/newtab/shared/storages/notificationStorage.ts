import { defineStorageItem } from '@platform/storage'

/** 是否已向用户展示过图标缓存提示通知（仅展示一次） */
export const shownFaviconCacheHintStorage = defineStorageItem<boolean>(
  'local:shownFaviconCacheHint',
  { fallback: false },
)

// TODO(sync-retirement): 与历史云同步启动检查一并删除。
export const retiredCloudSyncNoticeShownStorage = defineStorageItem<boolean>(
  'session:retiredCloudSyncNoticeShown',
  { fallback: false },
)
