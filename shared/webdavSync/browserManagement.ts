import { hashCanonicalJson, jsonEquals, sha256Hex } from '../json.ts'

import { preserveExcludedScope, stripSnapshotWallpapers } from './apply.ts'
import { captureBrowserSyncSnapshot } from './browserData.ts'
import {
  applyRemoteRevision,
  cleanupHistory,
  createClient,
  createPendingOperation,
  decryptVaultPayload,
  mergeTombstones,
  openConfiguredVault,
  publishAndFinalize,
  readRevisionPayload,
  type OpenedConfiguredVault,
} from './browserVault.ts'
import { bytesToBase64 } from './crypto.ts'
import { compareSyncSnapshots, type SyncDifference } from './differences.ts'
import { WebDavError } from './errors.ts'
import { deriveSnapshotTombstones, HISTORY_RETENTION_MS } from './lifecycle.ts'
import {
  clearWebDavConnection,
  getBaseline,
  getOrCreateSyncState,
  patchSyncState,
  saveWebDavPassword,
  setBaseline,
  webDavSyncConfigStorage,
} from './localState.ts'
import { DELETE_REMOTE_CONFIRMATION } from './messages.ts'
import { findRevisionHeads, hasConfirmedCorruptionRepair } from './syncDecision.ts'
import type {
  AssetReferenceV1,
  CommitRecordV1,
  LocalSyncStateV1,
  SyncDeviceRecordV1,
  SyncRevisionReason,
  SyncRevisionV1,
  SyncSnapshotV1,
  VaultMetadataV1,
} from './types.ts'
import { MAX_DEVICE_NAME_LENGTH } from './validation.ts'
import {
  parseJsonBytes,
  requireConfiguredVaultInspection,
  WebDavVaultRepository,
  type WebDavStorageInspection,
} from './webdav.ts'

export type { WebDavOrphanEntry, WebDavOrphanKind, WebDavStorageInspection } from './webdav.ts'

export interface BrowserSyncStorageCleanupResult {
  deletedCount: number
  freedBytes: number
  storage: WebDavStorageInspection
}

export interface BrowserSyncHistoryEntry {
  createdAt: string
  deviceId: string
  deviceName: string
  integrity: 'verified'
  reason: SyncRevisionReason
  revisionId: string
  wallpaperAvailable: { dark?: boolean; light?: boolean }
}

export interface BrowserSyncHistoryPreview {
  currentSnapshotHash: string
  differences: SyncDifference[]
  headRevisionId: string
  revisionId: string
  truncated: boolean
  wallpaperUnavailable: Array<'dark' | 'light'>
}

export interface BrowserSyncDeviceEntry {
  deviceId: string
  firstSeenAt: string
  lastRevisionId: string
  lastSeenAt: string
  name: string
  stale: boolean
}

export interface BrowserCorruptionInspection {
  actualPayloadHash?: string
  corruptedRevisionId: string
  encrypted: boolean
  localMatchesPrevious: boolean
  payloadMissing: boolean
  payloadSize?: number
  previousRevisionId?: string
}

export async function updateBrowserWebDavCredentials(input: {
  username?: string
  password: string
  rememberPassword: boolean
}): Promise<LocalSyncStateV1> {
  const config = await webDavSyncConfigStorage.getValue()
  const state = await getOrCreateSyncState()
  if (!config || !state.configured || !input.password)
    throw new WebDavError('authentication', 'WebDAV credentials are required')
  const next = {
    ...config,
    username: input.username?.trim() || config.username,
    rememberPassword: input.rememberPassword,
  }
  const repository = new WebDavVaultRepository(createClient(next, input.password), next.directory)
  requireConfiguredVaultInspection(await repository.inspect(), { vaultId: state.vaultId })
  await saveWebDavPassword(input.password, input.rememberPassword)
  await webDavSyncConfigStorage.setValue(next)
  return patchSyncState({ retry: undefined })
}

export async function updateBrowserSyncPreferences(input: {
  enabled?: boolean
  scope?: Partial<LocalSyncStateV1['scope']>
}): Promise<LocalSyncStateV1> {
  return patchSyncState((state) => ({
    scope: { ...state.scope, ...input.scope },
    ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
  }))
}

export async function disconnectBrowserWebDav(input: {
  deleteRemote: boolean
  confirmationText?: string
  deleteDirectory?: boolean
}): Promise<LocalSyncStateV1> {
  const state = await getOrCreateSyncState()
  if (!state.configured) return state
  if (input.deleteRemote) {
    if (input.confirmationText !== DELETE_REMOTE_CONFIRMATION || !state.vaultId) {
      throw new WebDavError('forbidden', 'Remote deletion confirmation is invalid')
    }
    const opened = await openConfiguredVault({ readRevisions: false })
    await opened.repository.deleteOwnedVault(state.vaultId, input.deleteDirectory)
  }
  await clearWebDavConnection()
  return getOrCreateSyncState()
}

export async function listBrowserSyncHistory(): Promise<BrowserSyncHistoryEntry[]> {
  const opened = await openConfiguredVault()
  const availableAssets = new Set(
    opened.revisions.flatMap((revision) => revision.assets.map((asset) => asset.id)),
  )
  return [...opened.revisions]
    .sort(
      (left, right) =>
        Date.parse(right.createdAt) - Date.parse(left.createdAt) ||
        right.revisionId.localeCompare(left.revisionId),
    )
    .map((revision) => {
      const wallpaperAvailable: { dark?: boolean; light?: boolean } = {}
      for (const variant of ['light', 'dark'] as const) {
        const group = revision.snapshot.optional?.wallpapers?.[variant]
        if (group) {
          wallpaperAvailable[variant] = group.items.every((item) =>
            availableAssets.has(item.assetId),
          )
        }
      }
      return {
        createdAt: revision.createdAt,
        deviceId: revision.device.id,
        deviceName: revision.device.name,
        integrity: 'verified' as const,
        reason: revision.reason,
        revisionId: revision.revisionId,
        wallpaperAvailable,
      }
    })
}

async function inspectCorruptedPayload(opened: OpenedConfiguredVault, commit: CommitRecordV1) {
  try {
    const bytes = await opened.repository.readStoredPayloadUnchecked(commit)
    return { bytes, hash: await sha256Hex(bytes), missing: false as const }
  } catch (error) {
    if (error instanceof WebDavError && error.category === 'not-found') {
      return { missing: true as const }
    }
    throw error
  }
}

async function scanCorruptedRevisions(opened: OpenedConfiguredVault) {
  const commits = await opened.repository.listCommits(opened.metadata)
  const valid: SyncRevisionV1[] = []
  const corrupted: CommitRecordV1[] = []
  for (const commit of commits) {
    try {
      const loaded = await readRevisionPayload(
        opened.repository,
        opened.metadata,
        commit,
        opened.encryptionKey,
        false,
      )
      valid.push(loaded.revision)
    } catch (error) {
      if (error instanceof WebDavError && error.category === 'corrupted') {
        corrupted.push(commit)
        continue
      }
      throw error
    }
  }
  if (corrupted.length > 0) {
    const refreshedIds = await opened.repository.listCommitIds(opened.metadata)
    if (corrupted.some((commit) => !refreshedIds.has(commit.revisionId))) {
      throw new WebDavError(
        'precondition',
        'Committed revisions changed during remote history cleanup',
      )
    }
  }
  return { corrupted, valid }
}

function isRepairConfirmed(
  valid: readonly SyncRevisionV1[],
  corruptedRevisionId: string,
  head: SyncRevisionV1,
  baseRevisionId: string | undefined,
): boolean {
  return (
    hasConfirmedCorruptionRepair(valid, corruptedRevisionId) ||
    (head.reason === 'repair' && head.revisionId === baseRevisionId)
  )
}

function assertCorruptedPayloadMatches(
  payload: Awaited<ReturnType<typeof inspectCorruptedPayload>>,
  expectedHash: string | undefined,
  message: string,
  downloaded?: boolean,
): void {
  if (
    payload.missing
      ? expectedHash !== undefined || Boolean(downloaded)
      : payload.hash !== expectedHash
  ) {
    throw new WebDavError('precondition', message)
  }
}

export async function inspectBrowserSyncCorruption(): Promise<BrowserCorruptionInspection> {
  const opened = await openConfiguredVault({ readRevisions: false })
  const scan = await scanCorruptedRevisions(opened)
  if (scan.corrupted.length === 0) {
    throw new WebDavError('precondition', 'No damaged revision is available for corruption repair')
  }
  if (scan.corrupted.length > 1) {
    throw new WebDavError('corrupted', 'Multiple damaged revisions require manual recovery')
  }
  const commit = scan.corrupted[0]!
  const payload = await inspectCorruptedPayload(opened, commit)
  const validHeads = findRevisionHeads(scan.valid)
  const previous = validHeads.length === 1 ? validHeads[0] : undefined
  const local = await captureBrowserSyncSnapshot(opened.state.scope)
  const comparable = previous
    ? preserveExcludedScope(local, previous.snapshot, opened.state.scope)
    : local
  return {
    ...(payload.missing
      ? {}
      : { actualPayloadHash: payload.hash, payloadSize: payload.bytes.byteLength }),
    corruptedRevisionId: commit.revisionId,
    encrypted: commit.encrypted,
    localMatchesPrevious: Boolean(previous && jsonEquals(comparable, previous.snapshot)),
    payloadMissing: payload.missing,
    previousRevisionId: previous?.revisionId,
  }
}

export async function downloadBrowserCorruptedPayload(input: {
  actualPayloadHash: string
  revisionId: string
}): Promise<{ base64: string; filename: string }> {
  const opened = await openConfiguredVault({ readRevisions: false })
  const commit = (await opened.repository.listCommits(opened.metadata)).find(
    (item) => item.revisionId === input.revisionId,
  )
  if (!commit) throw new WebDavError('not-found', 'Damaged revision no longer exists')
  const bytes = await opened.repository.readStoredPayloadUnchecked(commit)
  if ((await sha256Hex(bytes)) !== input.actualPayloadHash) {
    throw new WebDavError('precondition', 'Damaged revision changed before download')
  }
  return {
    base64: bytesToBase64(bytes),
    filename: `lemon-corrupted-${commit.revisionId}.${commit.encrypted ? 'bin' : 'json'}`,
  }
}

export async function repairBrowserSyncCorruption(input: {
  actualPayloadHash?: string
  choice?: 'local' | 'previous'
  downloaded: boolean
  revisionId: string
}): Promise<LocalSyncStateV1> {
  const opened = await openConfiguredVault({ readRevisions: false })
  const scan = await scanCorruptedRevisions(opened)
  if (scan.corrupted.length !== 1 || scan.corrupted[0]!.revisionId !== input.revisionId) {
    throw new WebDavError('precondition', 'Damaged revision changed before repair')
  }
  const commit = scan.corrupted[0]!
  const payload = await inspectCorruptedPayload(opened, commit)
  if (!payload.missing && !input.downloaded) {
    throw new WebDavError('forbidden', 'Download the damaged file first')
  }
  assertCorruptedPayloadMatches(
    payload,
    input.actualPayloadHash,
    'Damaged revision changed before repair',
    input.downloaded,
  )
  const validHeads = findRevisionHeads(scan.valid)
  if (validHeads.length !== 1) {
    throw new WebDavError('conflict', 'Valid revisions do not have one safe previous version')
  }
  const previous = validHeads[0]!
  const repairAlreadyConfirmed = isRepairConfirmed(
    scan.valid,
    commit.revisionId,
    previous,
    opened.state.baseRevisionId,
  )
  if (repairAlreadyConfirmed && opened.state.baseRevisionId === previous.revisionId) {
    return patchSyncState({ paused: true, pauseReason: 'corrupted-remote' })
  }
  const captured = await captureBrowserSyncSnapshot(opened.state.scope)
  const local = preserveExcludedScope(captured, previous.snapshot, opened.state.scope)
  const choice = jsonEquals(local, previous.snapshot) ? 'previous' : input.choice
  if (choice !== 'local' && choice !== 'previous') {
    throw new WebDavError('conflict', 'Choose local data or the previous cloud version')
  }
  if (repairAlreadyConfirmed && choice === 'previous') {
    await applyRemoteRevision({
      repository: opened.repository,
      metadata: opened.metadata,
      state: opened.state,
      revisionId: previous.revisionId,
      snapshot: previous.snapshot,
      expectedLocal: local,
      assets: previous.assets,
      encryptionKey: opened.encryptionKey,
    })
    return patchSyncState({ paused: true, pauseReason: 'corrupted-remote' })
  }
  const snapshot = choice === 'local' ? local : previous.snapshot
  await publishAndFinalize({
    repository: opened.repository,
    metadata: opened.metadata,
    state: opened.state,
    pending: createPendingOperation(),
    parents: [previous.revisionId],
    reason: repairAlreadyConfirmed ? 'local-change' : 'repair',
    repairedRevisionId: repairAlreadyConfirmed ? undefined : commit.revisionId,
    snapshot,
    expectedLocal: local,
    tombstones: previous.tombstones,
    knownAssets: previous.assets,
    encryptionKey: opened.encryptionKey,
    corruptedRevisionToIgnore: commit.revisionId,
  })
  return patchSyncState({ paused: true, pauseReason: 'corrupted-remote' })
}

export async function deleteBrowserCorruptedRevision(input: {
  actualPayloadHash?: string
  revisionId: string
}): Promise<LocalSyncStateV1> {
  const opened = await openConfiguredVault({ readRevisions: false })
  const scan = await scanCorruptedRevisions(opened)
  const damaged = scan.corrupted.find((commit) => commit.revisionId === input.revisionId)
  const heads = findRevisionHeads(scan.valid)
  const current = heads.length === 1 ? heads[0] : undefined
  if (
    scan.corrupted.length !== 1 ||
    !damaged ||
    !current ||
    current.revisionId !== opened.state.baseRevisionId
  ) {
    throw new WebDavError('precondition', 'Repair state changed before damaged data was deleted')
  }
  const payload = await inspectCorruptedPayload(opened, damaged)
  assertCorruptedPayloadMatches(
    payload,
    input.actualPayloadHash,
    'Damaged revision changed before deletion',
  )
  if (!isRepairConfirmed(scan.valid, damaged.revisionId, current, opened.state.baseRevisionId)) {
    throw new WebDavError('precondition', 'The verified repair revision is no longer current')
  }
  await opened.repository.deleteRevision(opened.metadata, damaged.revisionId)
  await cleanupHistory(opened.repository, opened.metadata, opened.encryptionKey, scan.valid)
  return patchSyncState({
    paused: false,
    pauseReason: undefined,
    lastError: undefined,
  })
}

export async function listBrowserSyncDevices(): Promise<BrowserSyncDeviceEntry[]> {
  const opened = await openConfiguredVault()
  const records = new Map<string, SyncDeviceRecordV1>()
  for (const stored of await opened.repository.listDevicePayloads(opened.metadata)) {
    const bytes = await decryptVaultPayload(
      opened.metadata,
      stored.bytes,
      'device',
      stored.deviceId,
      opened.encryptionKey,
      'Encrypted device record could not be authenticated',
    )
    const value = parseJsonBytes(bytes, 'Device record')
    const record = validateDeviceRecord(value, opened.metadata, stored.deviceId)
    records.set(record.deviceId, record)
  }
  for (const revision of opened.revisions) {
    const existing = records.get(revision.device.id)
    if (!existing) {
      records.set(revision.device.id, {
        deviceId: revision.device.id,
        firstSeenAt: revision.createdAt,
        formatVersion: 1,
        generationId: revision.generationId,
        lastRevisionId: revision.revisionId,
        lastSeenAt: revision.createdAt,
        name: revision.device.name,
        vaultId: revision.vaultId,
      })
    } else {
      if (Date.parse(revision.createdAt) < Date.parse(existing.firstSeenAt)) {
        existing.firstSeenAt = revision.createdAt
      }
      if (Date.parse(revision.createdAt) > Date.parse(existing.lastSeenAt)) {
        existing.lastSeenAt = revision.createdAt
        existing.lastRevisionId = revision.revisionId
        existing.name = revision.device.name
      }
    }
  }
  const staleBefore = Date.now() - HISTORY_RETENTION_MS
  return [...records.values()]
    .sort((left, right) => Date.parse(right.lastSeenAt) - Date.parse(left.lastSeenAt))
    .map((record) => ({
      deviceId: record.deviceId,
      firstSeenAt: record.firstSeenAt,
      lastRevisionId: record.lastRevisionId,
      lastSeenAt: record.lastSeenAt,
      name: record.name,
      stale: Date.parse(record.lastSeenAt) < staleBefore,
    }))
}

export async function removeBrowserRemoteWallpapers(): Promise<LocalSyncStateV1> {
  const opened = await openConfiguredVault()
  const heads = findRevisionHeads(opened.revisions)
  if (heads.length !== 1) throw new WebDavError('conflict', 'Resolve remote branches first')

  const head = heads[0]!
  if (opened.state.baseRevisionId !== head.revisionId) {
    throw new WebDavError('precondition', 'Run a sync check before removing remote wallpapers')
  }
  const scope = { ...opened.state.scope, wallpapers: false }
  await patchSyncState({ scope })
  const local = preserveExcludedScope(await captureBrowserSyncSnapshot(scope), head.snapshot, scope)
  const snapshot = structuredClone(local)
  stripSnapshotWallpapers(snapshot)
  const revisionId = crypto.randomUUID()
  await publishAndFinalize({
    repository: opened.repository,
    metadata: opened.metadata,
    state: { ...opened.state, scope },
    pending: createPendingOperation(revisionId),
    parents: [head.revisionId],
    reason: 'local-change',
    snapshot,
    expectedLocal: local,
    tombstones: mergeTombstones(
      head.tombstones,
      deriveSnapshotTombstones(head.snapshot, snapshot, revisionId),
    ),
    knownAssets: head.assets,
    encryptionKey: opened.encryptionKey,
  })
  // 明确移除远端壁纸后，以“不含壁纸”为基线；再次开启会重新发布本机文件。
  await setBaseline(snapshot)
  return patchSyncState((state) => ({
    resourceOmissions: state.resourceOmissions.filter((item) => item.kind !== 'wallpaper'),
  }))
}

function validateDeviceRecord(
  value: unknown,
  metadata: VaultMetadataV1,
  expectedDeviceId: string,
): SyncDeviceRecordV1 {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new WebDavError('corrupted', 'Device record must be an object')
  }
  const record = value as Record<string, unknown>
  const valid =
    record.formatVersion === 1 &&
    record.vaultId === metadata.vaultId &&
    record.generationId === metadata.generationId &&
    record.deviceId === expectedDeviceId &&
    typeof record.name === 'string' &&
    record.name.length > 0 &&
    record.name.length <= MAX_DEVICE_NAME_LENGTH &&
    typeof record.firstSeenAt === 'string' &&
    Number.isFinite(Date.parse(record.firstSeenAt)) &&
    typeof record.lastSeenAt === 'string' &&
    Number.isFinite(Date.parse(record.lastSeenAt)) &&
    typeof record.lastRevisionId === 'string'
  if (!valid) throw new WebDavError('corrupted', 'Device record fields are invalid')
  return value as SyncDeviceRecordV1
}

function prepareHistoricalSnapshot(
  target: SyncRevisionV1,
  current: SyncRevisionV1,
  knownAssets: ReadonlyMap<string, AssetReferenceV1>,
): { snapshot: SyncSnapshotV1; wallpaperUnavailable: Array<'dark' | 'light'> } {
  const snapshot = structuredClone(target.snapshot)
  const wallpaperUnavailable: Array<'dark' | 'light'> = []
  for (const variant of ['light', 'dark'] as const) {
    const historical = snapshot.optional?.wallpapers?.[variant]
    if (!historical || historical.items.every((item) => knownAssets.has(item.assetId))) continue
    wallpaperUnavailable.push(variant)
    const replacement = current.snapshot.optional?.wallpapers?.[variant]
    if (replacement && replacement.items.every((item) => knownAssets.has(item.assetId))) {
      snapshot.optional!.wallpapers![variant] = structuredClone(replacement)
    } else if (snapshot.optional?.wallpapers) {
      delete snapshot.optional.wallpapers[variant]
    }
  }
  if (snapshot.optional?.wallpapers && Object.keys(snapshot.optional.wallpapers).length === 0) {
    delete snapshot.optional.wallpapers
  }
  if (snapshot.optional && Object.keys(snapshot.optional).length === 0) delete snapshot.optional
  return { snapshot, wallpaperUnavailable }
}

async function prepareHistoryRestore(revisionId: string) {
  const opened = await openConfiguredVault()
  if (opened.state.paused)
    throw new WebDavError('conflict', 'Resolve sync status before restoring history')
  const heads = findRevisionHeads(opened.revisions)
  if (heads.length !== 1) throw new WebDavError('conflict', 'Resolve remote branches first')
  const target = opened.revisions.find((revision) => revision.revisionId === revisionId)
  if (!target) throw new WebDavError('not-found', 'History revision no longer exists')
  const knownAssets = new Map<string, AssetReferenceV1>()
  for (const asset of opened.revisions.flatMap((revision) => revision.assets)) {
    knownAssets.set(asset.id, asset)
  }
  const head = heads[0]!
  const prepared = prepareHistoricalSnapshot(target, head, knownAssets)
  const baseline = await getBaseline()
  const local = preserveExcludedScope(
    await captureBrowserSyncSnapshot(opened.state.scope),
    baseline ?? head.snapshot,
    opened.state.scope,
  )
  return { ...prepared, head, knownAssets, local, opened }
}

export async function previewBrowserSyncHistory(
  revisionId: string,
): Promise<BrowserSyncHistoryPreview> {
  const { head, local, opened, snapshot, wallpaperUnavailable } =
    await prepareHistoryRestore(revisionId)
  const comparison = compareSyncSnapshots(
    local,
    preserveExcludedScope(snapshot, local, opened.state.scope),
  )
  return {
    currentSnapshotHash: await hashCanonicalJson(local),
    differences: comparison.differences,
    headRevisionId: head.revisionId,
    revisionId,
    truncated: comparison.truncated,
    wallpaperUnavailable: opened.state.scope.wallpapers ? wallpaperUnavailable : [],
  }
}

export async function restoreBrowserSyncHistory(
  revisionId: string,
  expected?: { currentSnapshotHash: string; headRevisionId: string },
): Promise<LocalSyncStateV1> {
  const { head, knownAssets, local, opened, snapshot } = await prepareHistoryRestore(revisionId)
  if (
    expected &&
    (head.revisionId !== expected.headRevisionId ||
      (await hashCanonicalJson(local)) !== expected.currentSnapshotHash)
  ) {
    throw new WebDavError('precondition', 'Local or remote data changed after history preview')
  }
  await publishAndFinalize({
    repository: opened.repository,
    metadata: opened.metadata,
    state: opened.state,
    pending: createPendingOperation(),
    parents: [head.revisionId],
    reason: 'restore',
    snapshot: preserveExcludedScope(snapshot, head.snapshot, opened.state.scope),
    expectedLocal: local,
    tombstones: head.tombstones,
    knownAssets: head.assets,
    fallbackAssets: [...knownAssets.values()],
    encryptionKey: opened.encryptionKey,
  })
  return getOrCreateSyncState()
}

export async function inspectBrowserSyncStorage(): Promise<WebDavStorageInspection> {
  const opened = await openConfiguredVault({ readRevisions: 'cached' })
  return opened.repository.inspectStorage(opened.metadata, opened.revisions, opened.state.deviceId)
}

export async function cleanupBrowserSyncOrphans(
  paths: readonly string[],
): Promise<BrowserSyncStorageCleanupResult> {
  const opened = await openConfiguredVault({ readRevisions: 'cached' })
  const result = await opened.repository.deleteOrphans(
    opened.metadata,
    opened.revisions,
    paths,
    opened.state.deviceId,
  )
  const storage = await opened.repository.inspectStorage(
    opened.metadata,
    opened.revisions,
    opened.state.deviceId,
  )
  return { ...result, storage }
}
