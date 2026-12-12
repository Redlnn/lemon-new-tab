import { NoteSaveError } from '@/shared/notes'

import { jsonEquals, stringArraysEqual } from '../json.ts'

import { preserveExcludedScope } from './apply.ts'
import {
  captureBrowserSyncSnapshot,
  captureBrowserSyncSnapshotResult,
  resumePendingBrowserApply,
} from './browserData.ts'
import {
  applyRemoteRevision,
  createClient,
  createPendingOperation,
  firstConnectionBase,
  mergeTombstones,
  openConfiguredVault,
  publishAndFinalize,
  readRevisions,
} from './browserVault.ts'
import { resolveSyncConflicts } from './conflicts.ts'
import { WebDavError } from './errors.ts'
import { deriveSnapshotTombstones, mustReinitializeDevice } from './lifecycle.ts'
import {
  getAppliedSyncSnapshot,
  getBaseline,
  getOrCreateSyncState,
  getPublishRecovery,
  getStoredConflict,
  getStoredEncryptionKey,
  getWebDavPassword,
  patchSyncState,
  setBaseline,
  setStoredConflict,
  webDavSyncConfigStorage,
} from './localState.ts'
import { mergeSyncSnapshots } from './merge.ts'
import {
  collectRemoteBranchConflicts,
  decideInitialization,
  decideSynchronization,
  findRevisionHeads,
  resolveRemoteBranchConflicts,
  type SyncDecision,
} from './syncDecision.ts'
import type {
  LocalSyncStateV1,
  PendingSyncOperation,
  SanitizedSyncError,
  SyncConflictResolution,
  SyncPauseReason,
  SyncRevisionV1,
} from './types.ts'
import { SyncVersionError } from './version.ts'
import { WebDavVaultRepository } from './webdav.ts'

const MAX_CONCURRENCY_RESCANS = 3

function describeConflictRevisions(
  revisions: readonly SyncRevisionV1[],
  revisionIds: readonly string[],
) {
  const selected = new Set(revisionIds)
  return revisions
    .filter((revision) => selected.has(revision.revisionId))
    .map((revision) => ({
      revisionId: revision.revisionId,
      deviceName: revision.device.name,
      modifiedAt: revision.createdAt,
    }))
}

export async function persistSyncConflict(
  decision: Extract<SyncDecision, { action: 'conflict' }>,
  revisions: readonly SyncRevisionV1[],
  state: LocalSyncStateV1,
  saveBaseline: boolean,
): Promise<LocalSyncStateV1> {
  if (saveBaseline) await setBaseline(decision.base)
  await setStoredConflict({
    version: 1,
    base: decision.base,
    conflicts: decision.conflicts,
    deviceLocal: decision.deviceLocal,
    local: decision.local,
    remote: decision.remote,
    remoteRevisionIds: decision.remoteRevisionIds,
    ...(decision.stage === 'remote-branches'
      ? {
          remoteBranchConflicts: collectRemoteBranchConflicts(decision.base, revisions, {
            deviceName: state.deviceName,
            snapshot: decision.deviceLocal,
          }),
        }
      : {}),
    remainingRemoteRevisionIds: decision.remainingRemoteRevisionIds,
    remoteVersions: describeConflictRevisions(revisions, decision.remoteRevisionIds),
    stage: decision.stage,
    tombstones: decision.tombstones,
  })
  return patchSyncState({ paused: true, pauseReason: 'conflict' })
}

async function runSynchronizationOnce(): Promise<void> {
  const [config, state, password] = await Promise.all([
    webDavSyncConfigStorage.getValue(),
    getOrCreateSyncState(),
    getWebDavPassword(),
  ])
  if (!config || !state.configured) return
  if (!state.enabled || !Object.values(state.scope).some(Boolean)) return
  if (!password) {
    await patchSyncState({ paused: true, pauseReason: 'authentication' })
    return
  }
  await resumePendingBrowserApply()
  let baselineAtStart = await getBaseline()
  const lastDeviceRecord = state.deviceRecordAt ?? state.lastSuccessAt
  const reinitialize = Boolean(
    !baselineAtStart && lastDeviceRecord && mustReinitializeDevice(lastDeviceRecord),
  )
  let pending: PendingSyncOperation = state.pending ?? createPendingOperation()
  const resumeRevisionId = state.pending?.revisionId
  await patchSyncState({ pending })

  const repository = new WebDavVaultRepository(createClient(config, password), config.directory)
  const inspection = await repository.inspect()
  if (inspection.state !== 'ready') {
    if (inspection.state === 'foreign') {
      throw new WebDavError(
        'foreign-vault',
        'Configured WebDAV directory lost its ownership marker',
      )
    }
    throw new WebDavError('not-found', 'Configured WebDAV vault was deleted')
  }
  const { metadata } = inspection
  if (metadata.vaultId !== state.vaultId) {
    throw new WebDavError('foreign-vault', 'Configured WebDAV vault identity changed')
  }
  if (metadata.generationId !== state.generationId) {
    throw new WebDavError(
      metadata.encrypted ? 'encryption-locked' : 'format-too-new',
      metadata.encrypted
        ? 'WebDAV vault uses a new encrypted generation'
        : 'WebDAV vault generation changed',
    )
  }
  if (metadata.encrypted !== state.encrypted) {
    throw new WebDavError(
      metadata.encrypted ? 'encryption-locked' : 'format-too-new',
      'WebDAV vault encryption mode changed',
    )
  }
  const encryptionKey = metadata.encrypted
    ? await getStoredEncryptionKey(metadata.vaultId, metadata.generationId)
    : undefined
  if (metadata.encrypted && !encryptionKey) {
    throw new WebDavError('encryption-locked', 'Encrypted WebDAV vault is locked')
  }

  const revisions = await readRevisions(repository, metadata, encryptionKey)
  if (resumeRevisionId) {
    const resumed = revisions.find((revision) => revision.revisionId === resumeRevisionId)
    const recovery = await getPublishRecovery()
    const applied = await getAppliedSyncSnapshot()
    if (
      resumed &&
      applied?.revisionId === resumeRevisionId &&
      applied.operationId === pending.operationId &&
      jsonEquals(preserveExcludedScope(resumed.snapshot, applied.snapshot, state.scope), {
        ...applied.snapshot,
        scope: state.scope,
      })
    ) {
      baselineAtStart = resumed.snapshot
      state.baseRevisionId = resumed.revisionId
    } else if (
      resumed &&
      recovery?.revisionId === resumeRevisionId &&
      recovery.operationId === pending.operationId &&
      resumed.operationId === pending.operationId &&
      resumed.device.id === state.deviceId &&
      resumed.snapshotHash === recovery.snapshotHash
    ) {
      // 上传前的本机快照是此次编辑的比较基点。合并结果可能还没应用，不能直接当成本机基线。
      if (!baselineAtStart || !jsonEquals(baselineAtStart, resumed.snapshot))
        baselineAtStart = recovery.expectedLocal
      state.baseRevisionId = resumed.revisionId
    } else if (
      resumed &&
      !baselineAtStart &&
      resumed.operationId === pending.operationId &&
      resumed.device.id === state.deviceId
    ) {
      baselineAtStart = resumed.snapshot
      state.baseRevisionId = resumed.revisionId
    }
    // 后续发布使用新的身份；持久化的旧任务保留到确认成功或下一次发布准备完成。
    pending = {
      ...pending,
      operationId: crypto.randomUUID(),
      phase: 'captured',
      revisionId: undefined,
    }
  }
  if (revisions.length === 0) {
    if (state.baseRevisionId || baselineAtStart) {
      throw new WebDavError('not-found', 'WebDAV vault no longer has a committed revision')
    }
    const capture = await captureBrowserSyncSnapshotResult(state.scope)
    await patchSyncState({ resourceOmissions: capture.resourceOmissions })
    await publishAndFinalize({
      repository,
      metadata,
      state,
      pending,
      parents: [],
      reason: 'initial',
      snapshot: capture.snapshot,
      expectedLocal: capture.snapshot,
      tombstones: [],
      knownAssets: [],
      encryptionKey,
    })
    return
  }

  const baseline = baselineAtStart
  if ((!baseline || !state.baseRevisionId) && !reinitialize) {
    await patchSyncState({ paused: true, pauseReason: 'conflict' })
    return
  }
  const { scope } = state
  const comparisonBase = {
    ...(reinitialize ? firstConnectionBase() : baseline!),
    scope: { ...scope },
  }
  const heads = findRevisionHeads(revisions)
  const headIds = new Set(heads.map((revision) => revision.revisionId))
  const comparisonRevisions = revisions.map((revision) =>
    headIds.has(revision.revisionId)
      ? { ...revision, snapshot: preserveExcludedScope(revision.snapshot, comparisonBase, scope) }
      : revision,
  )
  const capture = await captureBrowserSyncSnapshotResult(scope, reinitialize ? undefined : baseline)
  await patchSyncState({ resourceOmissions: capture.resourceOmissions })
  const local =
    baseline && !reinitialize
      ? preserveExcludedScope(capture.snapshot, baseline, scope)
      : capture.snapshot
  let decision = reinitialize
    ? decideInitialization({ base: comparisonBase, local, revisions: comparisonRevisions })
    : decideSynchronization({
        baseRevisionId: state.baseRevisionId!,
        baseline: comparisonBase,
        local,
        revisions: comparisonRevisions,
      })

  let recoveredFromPrunedHistory = false
  if (decision.action === 'unknown-ancestor') {
    decision = decideInitialization({ base: comparisonBase, local, revisions: comparisonRevisions })
    recoveredFromPrunedHistory = true
  }
  if (decision.action === 'unknown-ancestor') {
    await patchSyncState({ paused: true, pauseReason: 'conflict' })
    return
  }
  if (decision.action === 'conflict') {
    await persistSyncConflict(
      decision,
      revisions,
      state,
      reinitialize || recoveredFromPrunedHistory,
    )
    return
  }
  if (decision.action === 'up-to-date' || decision.action === 'apply-remote') {
    const snapshot =
      decision.action === 'apply-remote' ? decision.remote.snapshot : decision.snapshot
    const head = revisions.find((revision) => revision.revisionId === decision.revisionId)!
    if (head.needsRewrite) {
      await publishAndFinalize({
        repository,
        metadata,
        state,
        pending,
        parents: [head.revisionId],
        reason: 'merge',
        snapshot: preserveExcludedScope(snapshot, head.snapshot, scope),
        expectedLocal: local,
        tombstones: head.tombstones,
        knownAssets: head.assets,
        encryptionKey,
      })
      return
    }
    await applyRemoteRevision({
      repository,
      metadata,
      state,
      operationId: pending.operationId,
      revisionId: decision.revisionId,
      snapshot,
      expectedLocal: local,
      assets: decision.action === 'apply-remote' ? decision.remote.assets : head.assets,
      apply: !jsonEquals(local, snapshot),
      encryptionKey,
      writePresence: 'if-stale',
    })
    return
  }

  const revisionId = pending.revisionId ?? crypto.randomUUID()
  const tombstones = mergeTombstones(
    decision.tombstones,
    deriveSnapshotTombstones(comparisonBase, decision.snapshot, revisionId),
  )
  await publishAndFinalize({
    repository,
    metadata,
    state,
    pending: { ...pending, revisionId },
    parents: decision.parents,
    reason: decision.reason,
    snapshot: preserveExcludedScope(decision.snapshot, heads[0]!.snapshot, scope),
    expectedLocal: local,
    tombstones,
    knownAssets: decision.assets,
    encryptionKey,
  })
}

const PAUSE_REASON_BY_CATEGORY: Partial<Record<WebDavError['category'], SyncPauseReason>> = {
  'permission-required': 'permission',
  authentication: 'authentication',
  forbidden: 'authentication',
  corrupted: 'corrupted-remote',
  'foreign-vault': 'corrupted-remote',
  'format-too-new': 'format-too-new',
  'encryption-locked': 'encryption-password',
  'not-found': 'remote-deleted',
  'storage-full': 'storage-full',
  'data-too-large': 'data-too-large',
}

export async function recordSyncFailure(error: unknown): Promise<void> {
  const state = await getOrCreateSyncState()
  const webDavError =
    error instanceof WebDavError
      ? error
      : error instanceof SyncVersionError
        ? new WebDavError('format-too-new', error.message)
        : error instanceof NoteSaveError
          ? new WebDavError('data-too-large', error.message)
          : new WebDavError('invalid-response', 'Unexpected synchronization failure')
  const lastError: SanitizedSyncError = {
    category: webDavError.category,
    operationId: state.pending?.operationId ?? crypto.randomUUID(),
    occurredAt: new Date().toISOString(),
    phase: state.pending?.phase ?? 'unknown',
    status: webDavError.status,
  }
  console.error('[webdav-sync] Synchronization failed', {
    ...lastError,
    ...(webDavError.category === 'precondition' ? { reason: webDavError.message } : {}),
  })
  const pauseReason = PAUSE_REASON_BY_CATEGORY[webDavError.category]
  await patchSyncState({
    lastError,
    ...(pauseReason ? { paused: true, pauseReason } : {}),
  })
}

export async function synchronizeBrowser(): Promise<void> {
  for (let attempt = 0; attempt < MAX_CONCURRENCY_RESCANS; attempt += 1) {
    try {
      await runSynchronizationOnce()
      return
    } catch (error) {
      if (
        error instanceof WebDavError &&
        error.category === 'precondition' &&
        attempt + 1 < MAX_CONCURRENCY_RESCANS
      ) {
        continue
      }
      await recordSyncFailure(error)
      return
    }
  }
}

export async function resolveBrowserSyncConflict(
  resolutions: readonly SyncConflictResolution[],
): Promise<LocalSyncStateV1> {
  const [stored, baseline, currentState] = await Promise.all([
    getStoredConflict(),
    getBaseline(),
    getOrCreateSyncState(),
  ])
  if (currentState.pauseReason !== 'conflict' || !stored || !baseline) {
    throw new WebDavError('conflict', 'No resolvable synchronization conflict exists')
  }
  const opened = await openConfiguredVault({ readRevisions: 'cached' })
  const { repository, metadata, encryptionKey, revisions, state } = opened
  const captured = await captureBrowserSyncSnapshot(state.scope)
  const local = preserveExcludedScope(captured, baseline, state.scope)
  const expectedLocal = stored.stage === 'remote-branches' ? stored.deviceLocal : stored.local
  if (!jsonEquals(local, expectedLocal)) {
    throw new WebDavError('precondition', 'Local data changed while resolving the conflict')
  }
  const heads = findRevisionHeads(revisions)
  const headIds = heads.map((revision) => revision.revisionId)
  if (!stringArraysEqual(headIds, [...stored.remoteRevisionIds].sort())) {
    throw new WebDavError('precondition', 'Remote data changed while resolving the conflict')
  }
  let snapshot =
    stored.stage === 'remote-branches' && stored.remoteBranchConflicts
      ? resolveRemoteBranchConflicts({
          baseline: stored.base,
          revisions: heads,
          local: { deviceName: state.deviceName, snapshot: stored.deviceLocal },
          resolutions,
        })
      : resolveSyncConflicts({
          base: stored.base,
          local: stored.local,
          remote: stored.remote,
          tombstones: stored.tombstones,
          resolutions,
        })
  if (stored.stage === 'remote-branches' && !stored.remoteBranchConflicts) {
    const byId = new Map(heads.map((revision) => [revision.revisionId, revision]))
    for (const [index, revisionId] of stored.remainingRemoteRevisionIds.entries()) {
      const revision = byId.get(revisionId)
      if (!revision)
        throw new WebDavError('precondition', 'Remote branch changed while resolving the conflict')
      const merge = mergeSyncSnapshots(stored.base, snapshot, revision.snapshot)
      if (merge.conflicts.length > 0) {
        await setStoredConflict({
          ...stored,
          conflicts: merge.conflicts,
          local: snapshot,
          remote: revision.snapshot,
          remainingRemoteRevisionIds: stored.remainingRemoteRevisionIds.slice(index + 1),
        })
        return patchSyncState({ paused: true, pauseReason: 'conflict' })
      }
      snapshot = merge.snapshot
    }
    const merge = mergeSyncSnapshots(stored.base, stored.deviceLocal, snapshot)
    if (merge.conflicts.length > 0) {
      await setStoredConflict({
        ...stored,
        conflicts: merge.conflicts,
        local: stored.deviceLocal,
        remote: snapshot,
        remainingRemoteRevisionIds: [],
        stage: 'local-remote',
      })
      return patchSyncState({ paused: true, pauseReason: 'conflict' })
    }
    snapshot = merge.snapshot
  }
  // 冲突工作副本中的停用类别来自旧基线；发布时沿用最新远端数据。
  if (heads.length === 1)
    snapshot = preserveExcludedScope(snapshot, heads[0]!.snapshot, state.scope)
  const revisionId = crypto.randomUUID()
  const pending = createPendingOperation(revisionId)
  await patchSyncState({ pending })
  await publishAndFinalize({
    repository,
    metadata,
    state,
    pending,
    parents: headIds,
    reason: 'merge',
    snapshot,
    expectedLocal: local,
    tombstones: mergeTombstones(
      heads.flatMap((revision) => revision.tombstones),
      deriveSnapshotTombstones(baseline, snapshot, revisionId),
    ),
    knownAssets: heads.flatMap((revision) => revision.assets),
    encryptionKey,
  })
  return getOrCreateSyncState()
}
