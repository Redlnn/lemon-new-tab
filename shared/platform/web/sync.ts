import { getDB } from '@/shared/storage/idb'
import { DEFAULT_SYNC_SCOPE } from '@/shared/webdavSync/domains'
import type { SyncScopePreferences } from '@/shared/webdavSync/types'

import type {
  PlatformLocalSyncState,
  PlatformSyncPendingApply,
  SyncApplyResumeCheck,
  SyncNotificationCategory,
} from '../types'

import { finalizeBulkStorageReplace, runBulkStorageReplace } from './storage'

const PENDING_APPLY_KEY = 'pending-apply-v1'

function createDisconnectedSyncState(): PlatformLocalSyncState {
  return {
    configured: false,
    enabled: false,
    paused: false,
    deviceId: '',
    deviceName: '',
    resourceOmissions: [],
    scope: { ...DEFAULT_SYNC_SCOPE },
    encrypted: false,
  }
}

/** 网页端仅在启动前做轻量键探测，仅存在被中断的本地导入时再按需加载恢复逻辑。 */
export async function prepareStartupSync(): Promise<void> {
  try {
    const db = await getDB()
    const pendingKey = await db.getKey('webdavSync', PENDING_APPLY_KEY)
    if (!pendingKey) return
    const { resumePendingBrowserApply } = await import('@/shared/webdavSync/browserData')
    const resumed = await runBulkStorageReplace(() => resumePendingBrowserApply())
    if (resumed) {
      await finalizeBulkStorageReplace({ suspendCurrentTab: false })
    }
  } catch (error) {
    console.error('[web-import] Failed to resume pending local import:', error)
  }
}

export function notifySyncDataChanged(): void {}

export async function getPlatformSyncState(): Promise<PlatformLocalSyncState | null> {
  return null
}

export const disconnectPlatformSync: (
  deleteRemote: boolean,
  confirmationText?: string,
  deleteDirectory?: boolean,
) => Promise<void> = async () => {}

export async function shouldIncludeSyncWallpapersInNoteCheck(): Promise<boolean> {
  return false
}

export const recordAppliedSyncSnapshotIfPending: (
  pending: PlatformSyncPendingApply,
) => Promise<void> = async () => {}

export const checkRemoteSyncApplyResumable: (
  scope: SyncScopePreferences,
) => Promise<SyncApplyResumeCheck> = async () => ({ action: 'discard' })

export async function isSyncApplyingLocal(): Promise<boolean> {
  return false
}

export const watchSyncApplyingLocal: (onChange: (applying: boolean) => void) => () => void =
  () => () => {}

export async function getSyncNotificationCategory(): Promise<SyncNotificationCategory | undefined> {
  return undefined
}

export const subscribeSyncNotificationChanges: (onChange: () => void) => () => void = () => () => {}

export async function getLocalWebDavSyncState(): Promise<PlatformLocalSyncState> {
  return createDisconnectedSyncState()
}

export const watchLocalWebDavSyncState: (
  onChange: (state: PlatformLocalSyncState) => void,
) => () => void = () => () => {}
