import { getAppVersion } from '@platform/runtime'

import { getDB, idbDelete, idbGet, idbSet } from '@/shared/storage/idb'

import { jsonEquals } from '../json.ts'
import { CURRENT_CONFIG_VERSION } from '../settings/current.ts'

import { decodeWorkingRecord, type WorkingRecord } from './recovery.ts'
import type { SyncScopePreferences, SyncSnapshotV1 } from './types.ts'
import type { SyncSource } from './version.ts'

export interface PendingApplyV1 {
  origin: 'sync' | 'import'
  localBefore?: SyncSnapshotV1
  version: 1
  operationId: string
  wallpaperSignature?: string
  revisionId: string
  phase: 'validated' | 'wallpapers'
  snapshot: SyncSnapshotV1
  scope: SyncScopePreferences
  wallpapers?: Record<string, PendingWallpaperApplyV1>
}

export interface PendingWallpaperApplyV1 {
  variant: 'light' | 'dark'
  itemId: string
  assetId: string
  mimeType: string
  sha256: string
  size: number
  temporaryKey: string
}

const PENDING_APPLY_KEY = 'pending-apply-v1'

export function currentSyncSource(): SyncSource {
  return {
    formatVersion: 1,
    settingsSchemaVersion: CURRENT_CONFIG_VERSION,
    pluginVersion: getAppVersion(),
  }
}

export async function readWorking<T extends object>(key: string): Promise<T | undefined> {
  const stored = (await idbGet('webdavSync', key)) as WorkingRecord<T> | undefined
  if (!stored) return undefined
  const source = currentSyncSource()
  const value = decodeWorkingRecord(stored, source.pluginVersion)
  if (!jsonEquals(stored.value, value) || !jsonEquals(stored.source, source)) {
    await idbSet('webdavSync', key, { source, value })
  }
  return value
}

function workingRecord<T extends object>(value: T): WorkingRecord<T> {
  const source = currentSyncSource()
  return { source, value: decodeWorkingRecord({ source, value }, source.pluginVersion) }
}

export function writeWorking<T extends object>(key: string, value: T): Promise<void> {
  return idbSet('webdavSync', key, workingRecord(value))
}

export function getPendingApply(): Promise<PendingApplyV1 | undefined> {
  return readWorking<PendingApplyV1>(PENDING_APPLY_KEY)
}

export async function hasPendingApply(): Promise<boolean> {
  return (await (await getDB()).getKey('webdavSync', PENDING_APPLY_KEY)) !== undefined
}

export async function setPendingApply(
  value: PendingApplyV1,
  resources: ReadonlyArray<readonly [string, Blob]> = [],
): Promise<void> {
  const record = workingRecord(value)
  const db = await getDB()
  const tx = db.transaction(['webdavSync', 'wallpaperLibrary'], 'readwrite')
  try {
    const store = tx.objectStore('webdavSync')
    const previous = (await store.get(PENDING_APPLY_KEY)) as
      | WorkingRecord<PendingApplyV1>
      | undefined
    if (previous) {
      const old = decodeWorkingRecord(previous, record.source.pluginVersion)
      const retained = new Set(
        Object.values(value.wallpapers ?? {}).map((item) => item.temporaryKey),
      )
      for (const item of Object.values(old.wallpapers ?? {}))
        if (!retained.has(item.temporaryKey)) await store.delete(item.temporaryKey)
      if (old.operationId !== value.operationId)
        await tx.objectStore('wallpaperLibrary').delete(`applied:${old.operationId}`)
    }
    // 新日志与资源替换、旧临时文件回收一起提交，中断时保留完整的旧计划。
    await Promise.all([
      ...resources.map(([key, blob]) => store.put(blob, key)),
      store.put(record, PENDING_APPLY_KEY),
    ])
    await tx.done
  } catch (error) {
    try {
      tx.abort()
    } catch {
      /* 事务可能已因存储错误自动中止。 */
    }
    await tx.done.catch(() => undefined)
    throw error
  }
}

export function clearPendingApply(): Promise<void> {
  return idbDelete('webdavSync', PENDING_APPLY_KEY)
}
