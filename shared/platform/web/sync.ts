import { DEFAULT_SYNC_SCOPE } from '@/shared/webdavSync/domains'
import { getPendingApply } from '@/shared/webdavSync/pendingApply'
import type { SyncScopePreferences } from '@/shared/webdavSync/types'

import type {
  PlatformLocalSyncState,
  PlatformSyncPendingApply,
  SyncApplyResumeCheck,
  SyncNotificationCategory,
} from '../types'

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

/** 网页端仅在启动前恢复被中断的本地 JSON 导入，不初始化远程 WebDAV 同步协调器。 */
export async function prepareStartupSync(): Promise<void> {
  if (!(await getPendingApply())) return
  try {
    const { resumePendingBrowserApply } = await import('@/shared/webdavSync/browserData')
    await resumePendingBrowserApply()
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
