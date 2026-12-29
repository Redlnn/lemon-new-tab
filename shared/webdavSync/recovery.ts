import { SYNC_SCOPE_KEYS } from './domains.ts'
import { pruneExpiredTombstones } from './lifecycle.ts'
import type { StoredSyncConflictV1 } from './localState.ts'
import { mergeSyncSnapshots } from './merge.ts'
import { decodeSyncSnapshot } from './snapshotCodec.ts'
import type { SyncSnapshotV1, TombstoneV1 } from './types.ts'
import { requireSupportedSource, type SyncSource } from './version.ts'

export interface WorkingRecord<T> {
  source: SyncSource
  value: T
}

const SNAPSHOT_MEMBERS = [
  'snapshot',
  'localBefore',
  'expectedLocal',
  'base',
  'deviceLocal',
  'local',
  'remote',
] as const
const RECORD_MEMBERS = new Set([
  ...SNAPSHOT_MEMBERS,
  'version',
  'origin',
  'operationId',
  'revisionId',
  'snapshotHash',
  'scope',
  'phase',
  'wallpaperSignature',
  'wallpapers',
  'tombstones',
  'conflicts',
  'remoteRevisionIds',
  'remoteBranchConflicts',
  'remainingRemoteRevisionIds',
  'stage',
  'remoteVersions',
])

const SNAPSHOT_MEMBER_SET = new Set<string>(SNAPSHOT_MEMBERS)

/** 工作日志与历史分开：工作副本升级后移除废弃字段，操作身份及原始哈希保持不变。 */
export function decodeWorkingRecord<T extends object>(
  record: WorkingRecord<T>,
  pluginVersion: string,
): T {
  requireSupportedSource(record.source, pluginVersion)
  const members: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(record.value)) {
    if (!RECORD_MEMBERS.has(key)) continue
    if (SNAPSHOT_MEMBER_SET.has(key)) {
      members[key] = item
        ? decodeSyncSnapshot(item as SyncSnapshotV1, record.source, pluginVersion)
        : item
    } else {
      members[key] = item !== null && typeof item === 'object' ? structuredClone(item) : item
    }
  }
  const value = members as T
  if (members.scope)
    members.scope = Object.fromEntries(
      SYNC_SCOPE_KEYS.map((key) => [key, (members.scope as SyncSnapshotV1['scope'])[key]]),
    )
  if (members.tombstones)
    members.tombstones = pruneExpiredTombstones(members.tombstones as TombstoneV1[])
  if (members.wallpapers)
    members.wallpapers = Object.fromEntries(
      Object.entries(members.wallpapers).map(([key, item]) => [
        key,
        Object.fromEntries(
          ['variant', 'itemId', 'assetId', 'mimeType', 'sha256', 'size', 'temporaryKey'].map(
            (field) => [field, (item as Record<string, unknown>)[field]],
          ),
        ),
      ]),
    )
  if (members.remoteVersions)
    members.remoteVersions = (
      members.remoteVersions as NonNullable<StoredSyncConflictV1['remoteVersions']>
    ).map(({ revisionId, deviceName, modifiedAt }) => ({ revisionId, deviceName, modifiedAt }))
  if (members.stage === 'local-remote') {
    members.conflicts = mergeSyncSnapshots(
      members.base as SyncSnapshotV1,
      members.local as SyncSnapshotV1,
      members.remote as SyncSnapshotV1,
      members.tombstones as TombstoneV1[] | undefined,
    ).conflicts
  }
  return value
}
