import { browser } from 'wxt/browser'

import {
  prepareSyncBeforeNewTabStartup,
  sendSyncDataChanged,
  setupOnlineSyncTrigger,
} from '@/shared/webdavSync/notifications'
import type { LocalSyncStateV1, SyncScopePreferences } from '@/shared/webdavSync/types'

import type {
  PlatformLocalSyncState,
  PlatformSyncPendingApply,
  SyncApplyResumeCheck,
  SyncNotificationCategory,
} from '../types'

export async function prepareStartupSync(): Promise<void> {
  await prepareSyncBeforeNewTabStartup()
  setupOnlineSyncTrigger()
}

export function notifySyncDataChanged(): void {
  sendSyncDataChanged()
}

export async function getPlatformSyncState(): Promise<PlatformLocalSyncState | null> {
  const { getSyncState } = await import('@/shared/webdavSync/bridge')
  return getSyncState()
}

export async function disconnectPlatformSync(
  deleteRemote: boolean,
  confirmationText?: string,
  deleteDirectory = false,
): Promise<void> {
  const { disconnectSyncConnection } = await import('@/shared/webdavSync/bridge')
  await disconnectSyncConnection(deleteRemote, confirmationText, deleteDirectory)
}

export async function shouldIncludeSyncWallpapersInNoteCheck(): Promise<boolean> {
  const stored = (await browser.storage.local.get('webdavSyncState')) as {
    webdavSyncState?: LocalSyncStateV1
  }
  return Boolean(stored.webdavSyncState?.configured && stored.webdavSyncState.scope?.wallpapers)
}

export async function recordAppliedSyncSnapshotIfPending(
  pending: PlatformSyncPendingApply,
): Promise<void> {
  const { getOrCreateSyncState, setAppliedSyncSnapshot } =
    await import('@/shared/webdavSync/localState')
  if ((await getOrCreateSyncState()).pending?.operationId === pending.operationId) {
    await setAppliedSyncSnapshot({
      operationId: pending.operationId,
      revisionId: pending.revisionId,
      snapshot: pending.snapshot,
    })
  }
}

export async function checkRemoteSyncApplyResumable(
  scope: SyncScopePreferences,
): Promise<SyncApplyResumeCheck> {
  const [{ jsonEquals }, { getOrCreateSyncState }] = await Promise.all([
    import('@/shared/json'),
    import('@/shared/webdavSync/localState'),
  ])
  const state = await getOrCreateSyncState()
  // 手动暂停保留日志。范围改变则撤销旧计划，让正常同步重新做三方比较。
  if (!state.configured || !state.enabled) return { action: 'skip' }
  if (!jsonEquals(state.scope, scope)) return { action: 'discard' }
  return { action: 'resume' }
}

export async function isSyncApplyingLocal(): Promise<boolean> {
  const stored = (await browser.storage.local.get('webdavSyncState')) as {
    webdavSyncState?: LocalSyncStateV1
  }
  return stored.webdavSyncState?.pending?.phase === 'applying-local'
}

export function watchSyncApplyingLocal(onChange: (applying: boolean) => void): () => void {
  const listener: Parameters<typeof browser.storage.onChanged.addListener>[0] = (changes, area) => {
    if (area !== 'local' || !changes.webdavSyncState) return
    const state = changes.webdavSyncState.newValue as LocalSyncStateV1 | undefined
    onChange(state?.pending?.phase === 'applying-local')
  }
  browser.storage.onChanged.addListener(listener)
  return () => browser.storage.onChanged.removeListener(listener)
}

export async function getSyncNotificationCategory(): Promise<SyncNotificationCategory | undefined> {
  const stored = await browser.storage.local.get('webdavSyncState')
  const state = stored.webdavSyncState as LocalSyncStateV1 | undefined
  if (!state?.configured) return undefined
  if (state.pauseReason === 'conflict') return 'conflict'
  if (state.pauseReason === 'corrupted-remote') return 'corrupted'
  if (state.lastError?.category === 'server') return 'server'
  return undefined
}

export function subscribeSyncNotificationChanges(onChange: () => void): () => void {
  const listener: Parameters<typeof browser.storage.onChanged.addListener>[0] = (changes, area) => {
    if (area === 'local' && changes.webdavSyncState) onChange()
  }
  browser.storage.onChanged.addListener(listener)
  return () => browser.storage.onChanged.removeListener(listener)
}

export async function getLocalWebDavSyncState(): Promise<PlatformLocalSyncState> {
  const { normalizeLocalSyncState, webDavSyncStateStorage } =
    await import('@/shared/webdavSync/localState')
  return normalizeLocalSyncState(await webDavSyncStateStorage.getValue())
}

export function watchLocalWebDavSyncState(
  onChange: (state: PlatformLocalSyncState) => void,
): () => void {
  let disposed = false
  let unwatch: (() => void) | null = null
  void import('@/shared/webdavSync/localState').then(
    ({ normalizeLocalSyncState, webDavSyncStateStorage }) => {
      if (disposed) return
      unwatch = webDavSyncStateStorage.watch((value) => {
        onChange(normalizeLocalSyncState(value))
      })
    },
  )
  return () => {
    disposed = true
    unwatch?.()
    unwatch = null
  }
}
