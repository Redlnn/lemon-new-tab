import { jsonEquals } from '../json.ts'

import { pruneInlineImages } from './apply.ts'
import {
  applyConflictCandidate,
  createConflictOrderTracker,
  flushConflictOrders,
  readConflictValue,
} from './conflicts.ts'
import { mergeSyncSnapshots } from './merge.ts'
import { normalizeRemoteSyncSettings } from './settingsWhitelist.ts'
import { normalizeSnapshotOrder, repairSnapshotOrders } from './snapshotOrder.ts'
import type {
  AssetReferenceV1,
  SyncConflict,
  SyncConflictResolution,
  SyncRevisionV1,
  SyncSnapshotV1,
  TombstoneV1,
} from './types.ts'
import { validateSyncSnapshot } from './validation.ts'

export interface RemoteSyncState {
  headRevisionIds: string[]
  snapshot: SyncSnapshotV1
  tombstones: TombstoneV1[]
  assets: AssetReferenceV1[]
}

export type RemoteBuildResult =
  | {
      kind: 'conflict'
      conflicts: SyncConflict[]
      headRevisionIds: string[]
      local: SyncSnapshotV1
      remote: SyncSnapshotV1
      remainingRemoteRevisionIds: string[]
    }
  | { kind: 'ready'; state: RemoteSyncState }

export type SyncDecision =
  | { action: 'apply-remote'; remote: RemoteSyncState; revisionId: string }
  | {
      action: 'conflict'
      base: SyncSnapshotV1
      deviceLocal: SyncSnapshotV1
      local: SyncSnapshotV1
      remote: SyncSnapshotV1
      remoteRevisionIds: string[]
      remainingRemoteRevisionIds: string[]
      conflicts: SyncConflict[]
      stage: 'local-remote' | 'remote-branches'
      tombstones?: TombstoneV1[]
    }
  | {
      action: 'publish'
      parents: string[]
      snapshot: SyncSnapshotV1
      reason: 'local-change' | 'merge'
      tombstones: TombstoneV1[]
      assets: AssetReferenceV1[]
    }
  | { action: 'up-to-date'; revisionId: string; snapshot: SyncSnapshotV1 }
  | { action: 'unknown-ancestor'; remoteRevisionIds: string[] }

export function findRevisionHeads(revisions: readonly SyncRevisionV1[]): SyncRevisionV1[] {
  const byId = new Map(revisions.map((revision) => [revision.revisionId, revision]))
  if (byId.size !== revisions.length) throw new Error('Duplicate remote revision ID')
  const parents = new Set(revisions.flatMap((revision) => revision.parentRevisionIds))
  return revisions
    .filter((revision) => !parents.has(revision.revisionId))
    .sort((left, right) => left.revisionId.localeCompare(right.revisionId))
}

/** 当前唯一分支是否继承了针对指定损坏版本的已验证修复。 */
export function hasConfirmedCorruptionRepair(
  revisions: readonly SyncRevisionV1[],
  corruptedRevisionId: string,
): boolean {
  const heads = findRevisionHeads(revisions)
  if (heads.length !== 1) return false
  const byId = new Map(revisions.map((revision) => [revision.revisionId, revision]))
  const pending = [heads[0]!.revisionId]
  const visited = new Set<string>()
  while (pending.length) {
    const revisionId = pending.pop()!
    if (visited.has(revisionId)) continue
    visited.add(revisionId)
    const revision = byId.get(revisionId)
    if (!revision) continue
    if (revision.repairedRevisionId === corruptedRevisionId) return true
    pending.push(...revision.parentRevisionIds)
  }
  return false
}

function descendsFrom(
  revisionId: string,
  baseRevisionId: string,
  byId: ReadonlyMap<string, SyncRevisionV1>,
  visited = new Set<string>(),
): boolean {
  if (revisionId === baseRevisionId) return true
  if (visited.has(revisionId)) return false
  visited.add(revisionId)
  const revision = byId.get(revisionId)
  return Boolean(
    revision?.parentRevisionIds.some(
      (parentId) =>
        parentId === baseRevisionId || descendsFrom(parentId, baseRevisionId, byId, visited),
    ),
  )
}

function mergeHeads(
  baseline: SyncSnapshotV1,
  heads: readonly SyncRevisionV1[],
): RemoteBuildResult | undefined {
  if (heads.length === 0) return undefined

  let snapshot = baseline
  const tombstones = new Map<string, TombstoneV1>()
  const assets = new Map<string, AssetReferenceV1>()
  for (const [index, head] of heads.entries()) {
    const headSnapshot = structuredClone(head.snapshot)
    if (baseline.settings || headSnapshot.settings) {
      headSnapshot.settings = normalizeRemoteSyncSettings(
        baseline.settings ?? {},
        headSnapshot.settings ?? {},
      )
    }
    // 首个远端快照直接采用；以默认值自合并会把首次连接误判为远端分支冲突。
    const merge =
      index === 0
        ? { snapshot: headSnapshot, conflicts: [] }
        : mergeSyncSnapshots(baseline, snapshot, headSnapshot)
    if (merge.conflicts.length > 0) {
      return {
        kind: 'conflict',
        conflicts: merge.conflicts,
        headRevisionIds: heads.map((item) => item.revisionId),
        local: snapshot,
        remote: headSnapshot,
        remainingRemoteRevisionIds: heads.slice(index + 1).map((item) => item.revisionId),
      }
    }
    snapshot = merge.snapshot
    for (const item of head.tombstones) tombstones.set(`${item.entityType}\0${item.entityId}`, item)
    for (const item of head.assets) assets.set(item.id, item)
  }
  return {
    kind: 'ready',
    state: {
      headRevisionIds: heads.map((head) => head.revisionId),
      snapshot,
      tombstones: [...tombstones.values()],
      assets: [...assets.values()],
    },
  }
}

export const LOCAL_CONFLICT_CANDIDATE_ID = 'local'

interface MultiDeviceConflictInput {
  deviceName: string
  snapshot: SyncSnapshotV1
}

export function collectRemoteBranchConflicts(
  baseline: SyncSnapshotV1,
  revisions: readonly SyncRevisionV1[],
  local: MultiDeviceConflictInput,
): SyncConflict[] {
  const heads = findRevisionHeads(revisions)
  const conflicts = new Map<string, SyncConflict>()
  for (const [index, local] of heads.entries()) {
    for (const remote of heads.slice(index + 1)) {
      for (const conflict of mergeSyncSnapshots(baseline, local.snapshot, remote.snapshot)
        .conflicts) {
        const current = conflicts.get(conflict.id) ?? {
          ...conflict,
          candidates: [],
        }
        addRevisionConflictCandidate(current, local, conflict)
        addRevisionConflictCandidate(current, remote, conflict)
        conflicts.set(conflict.id, current)
      }
    }
  }

  for (const remote of heads) {
    for (const conflict of mergeSyncSnapshots(baseline, local.snapshot, remote.snapshot)
      .conflicts) {
      const current = conflicts.get(conflict.id) ?? { ...conflict, candidates: [] }
      addLocalConflictCandidate(current, local)
      addRevisionConflictCandidate(current, remote, conflict)
      conflicts.set(conflict.id, current)
    }
  }
  for (const conflict of conflicts.values()) {
    if (!conflict.candidates?.some((candidate) => candidate.source === 'local')) {
      addLocalConflictCandidate(conflict, local)
    }
  }
  return [...conflicts.values()]
}

export function resolveRemoteBranchConflicts(input: {
  baseline: SyncSnapshotV1
  revisions: readonly SyncRevisionV1[]
  local: MultiDeviceConflictInput
  resolutions: readonly SyncConflictResolution[]
}): SyncSnapshotV1 {
  const selections = new Map(
    input.resolutions.map((resolution) => [resolution.conflictId, resolution]),
  )
  const conflicts = collectRemoteBranchConflicts(input.baseline, input.revisions, input.local)
  if (selections.size !== input.resolutions.length || selections.size !== conflicts.length)
    throw new TypeError('Multi-device conflict resolution is invalid')
  for (const conflict of conflicts) {
    const selection = selections.get(conflict.id)
    if (
      !selection ||
      selection.choice !== 'candidate' ||
      !conflict.candidates?.some((candidate) => candidate.id === selection.candidateId)
    ) {
      throw new TypeError(`Multi-device conflict resolution is missing: ${conflict.id}`)
    }
  }
  const candidates = new Map(
    input.revisions.map((revision) => [revision.revisionId, revision.snapshot]),
  )
  candidates.set(LOCAL_CONFLICT_CANDIDATE_ID, input.local.snapshot)
  let snapshot = structuredClone(input.local.snapshot)
  for (const revision of findRevisionHeads(input.revisions)) {
    snapshot = mergeSyncSnapshots(input.baseline, snapshot, revision.snapshot).snapshot
  }
  const orderTracker = createConflictOrderTracker()
  for (const conflict of conflicts) {
    const selection = selections.get(conflict.id) as Extract<
      SyncConflictResolution,
      { choice: 'candidate' }
    >
    applyConflictCandidate(
      snapshot,
      candidates.get(selection.candidateId)!,
      conflict,
      undefined,
      orderTracker,
    )
  }
  flushConflictOrders(snapshot, orderTracker)
  // 规范化删除后的顺序及图标引用，移除未选中候选的内嵌资源。
  pruneInlineImages(snapshot)
  snapshot = repairSnapshotOrders(snapshot)
  const validation = validateSyncSnapshot(snapshot)
  if (!validation.ok) throw new TypeError(validation.error)
  return snapshot
}

function addRevisionConflictCandidate(
  conflict: SyncConflict,
  revision: SyncRevisionV1,
  sourceConflict: SyncConflict,
): void {
  const candidates = conflict.candidates ?? (conflict.candidates = [])
  if (candidates.some((candidate) => candidate.id === revision.revisionId)) return
  const value = readConflictValue(revision.snapshot, sourceConflict)
  candidates.push({
    id: revision.revisionId,
    deviceName: revision.device.name,
    source: 'remote',
    ...(value !== undefined ? { value } : {}),
  })
}

function addLocalConflictCandidate(conflict: SyncConflict, local: MultiDeviceConflictInput): void {
  const candidates = conflict.candidates ?? (conflict.candidates = [])
  if (candidates.some((candidate) => candidate.source === 'local')) return
  const value = readConflictValue(local.snapshot, conflict)
  candidates.push({
    id: LOCAL_CONFLICT_CANDIDATE_ID,
    deviceName: local.deviceName,
    source: 'local',
    ...(value !== undefined ? { value } : {}),
  })
}

export function decideSynchronization(input: {
  baseRevisionId: string
  baseline: SyncSnapshotV1
  local: SyncSnapshotV1
  revisions: readonly SyncRevisionV1[]
}): SyncDecision {
  const heads = findRevisionHeads(input.revisions)
  if (input.revisions.some((revision) => revision.revisionId === input.baseRevisionId)) {
    const byId = new Map(input.revisions.map((revision) => [revision.revisionId, revision]))
    if (heads.some((head) => !descendsFrom(head.revisionId, input.baseRevisionId, byId))) {
      return { action: 'unknown-ancestor', remoteRevisionIds: heads.map((head) => head.revisionId) }
    }
  }
  return decideMerge(
    normalizeSnapshotOrder(input.baseline),
    normalizeSnapshotOrder(input.local),
    heads,
    false,
  )
}

export function decideInitialization(input: {
  base: SyncSnapshotV1
  local: SyncSnapshotV1
  revisions: readonly SyncRevisionV1[]
}): SyncDecision {
  return decideMerge(input.base, input.local, findRevisionHeads(input.revisions), true)
}

function decideMerge(
  base: SyncSnapshotV1,
  local: SyncSnapshotV1,
  heads: readonly SyncRevisionV1[],
  initializing: boolean,
): SyncDecision {
  const builtRemote = mergeHeads(base, heads)
  if (!builtRemote) return { action: 'unknown-ancestor', remoteRevisionIds: [] }
  if (builtRemote.kind === 'conflict') {
    return {
      action: 'conflict',
      base,
      deviceLocal: local,
      local: builtRemote.local,
      remote: builtRemote.remote,
      remoteRevisionIds: builtRemote.headRevisionIds,
      remainingRemoteRevisionIds: builtRemote.remainingRemoteRevisionIds,
      conflicts: builtRemote.conflicts,
      stage: 'remote-branches',
    }
  }
  const remote = builtRemote.state

  const singleHead = heads.length === 1
  const { revisionId } = heads[0]!
  if (singleHead && !initializing) {
    if (jsonEquals(local, remote.snapshot)) {
      return { action: 'up-to-date', revisionId, snapshot: remote.snapshot }
    }
    if (jsonEquals(local, base)) return { action: 'apply-remote', remote, revisionId }
  }

  const merge = mergeSyncSnapshots(base, local, remote.snapshot, remote.tombstones)
  if (merge.conflicts.length > 0) {
    return {
      action: 'conflict',
      base,
      deviceLocal: local,
      local,
      remote: remote.snapshot,
      remoteRevisionIds: remote.headRevisionIds,
      remainingRemoteRevisionIds: [],
      conflicts: merge.conflicts,
      stage: 'local-remote',
      tombstones: remote.tombstones,
    }
  }
  if (singleHead && jsonEquals(merge.snapshot, remote.snapshot)) {
    return initializing
      ? { action: 'apply-remote', remote, revisionId }
      : { action: 'up-to-date', revisionId, snapshot: remote.snapshot }
  }
  return {
    action: 'publish',
    parents: remote.headRevisionIds,
    snapshot: merge.snapshot,
    reason:
      singleHead && !initializing && jsonEquals(remote.snapshot, base) ? 'local-change' : 'merge',
    tombstones: remote.tombstones,
    assets: remote.assets,
  }
}
