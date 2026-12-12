import { createSyncConflictDisplayContext } from './conflictPresentation.ts'
import type { SyncConflict, SyncSnapshotV1 } from './types.ts'

interface StoredSyncConflictDetailsSource {
  base: SyncSnapshotV1
  conflicts: SyncConflict[]
  local: SyncSnapshotV1
  remote: SyncSnapshotV1
  remoteBranchConflicts?: SyncConflict[]
  remoteRevisionIds: string[]
  remoteVersions?: Array<{
    revisionId: string
    deviceName: string
    modifiedAt: string
  }>
}

export function createSyncConflictDetails(stored: StoredSyncConflictDetailsSource) {
  return {
    conflicts: stored.remoteBranchConflicts ?? stored.conflicts,
    remoteRevisionIds: stored.remoteRevisionIds,
    remoteVersions: stored.remoteVersions ?? [],
    context: createSyncConflictDisplayContext([stored.base, stored.local, stored.remote]),
  }
}
