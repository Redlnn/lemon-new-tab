import { browser } from 'wxt/browser'

import { NoteSaveError, withNotesLock } from '@/shared/notes'
import { CURRENT_CONFIG_VERSION } from '@/shared/settings/current'
import { normalizeCurrentSettings } from '@/shared/settings/normalize'
import { settingsStorage } from '@/shared/settings/settingsStorage'
import { withSyncWriteLock } from '@/shared/storage/syncWrite'
import { readWallpaperLibrary, wallpaperLibrarySignature } from '@/shared/wallpaperLibrary'

import { canonicalJson, hashCanonicalJson, jsonEquals, sha256Hex, utf8Encoder } from '../json.ts'

import {
  expectedAppliedSnapshot,
  preserveBaselineWallpapers,
  preserveExcludedScope,
} from './apply.ts'
import {
  applyPreparedBrowserSnapshot,
  captureBrowserSyncSnapshot,
  captureBrowserSyncSnapshotResult,
  getLocalWallpaperBlob,
  getLocalWallpaperData,
  prepareBrowserApply,
  prepareRevisionSnapshot,
  type IncomingWallpaperResources,
} from './browserData.ts'
import { inlineImageHashesAreValid } from './capture.ts'
import {
  createEncryptionAad,
  decryptSyncBytes,
  encryptSyncBytes,
  unlockVaultEncryption,
} from './crypto.ts'
import { DEFAULT_SYNC_SCOPE, snapshotCoverage } from './domains.ts'
import { WebDavError } from './errors.ts'
import { DAY_MS, pruneExpiredTombstones } from './lifecycle.ts'
import {
  clearAppliedSyncSnapshot,
  clearPublishRecovery,
  clearStoredConflict,
  getBaseline,
  getOrCreateSyncState,
  getStoredEncryptionKey,
  getWebDavPassword,
  patchSyncState,
  setBaseline,
  setPublishRecovery,
  webDavSyncConfigStorage,
} from './localState.ts'
import { hasExactWebDavPermission } from './permissions.ts'
import { decodeSyncSnapshot } from './snapshotCodec.ts'
import { normalizeSnapshotOrder } from './snapshotOrder.ts'
import { findRevisionHeads } from './syncDecision.ts'
import type {
  AssetReferenceV1,
  CommitRecordV1,
  LocalSyncStateV1,
  PendingSyncOperation,
  SyncDeviceRecordV1,
  SyncRevisionReason,
  SyncRevisionV1,
  SyncSnapshotV1,
  TombstoneV1,
  VaultMetadataV1,
} from './types.ts'
import { validateSyncRevision } from './validation.ts'
import {
  compareReleaseVersions,
  requireSupportedSource,
  SyncVersionError,
  type SyncSource,
} from './version.ts'
import {
  parseJsonBytes,
  requireConfiguredVaultInspection,
  WebDavClient,
  WebDavVaultRepository,
  type WebDavConnection,
  type WebDavRequestObserver,
} from './webdav.ts'

const MAX_CACHE_BYTES = 16 * 1024 * 1024
const MAX_CACHE_ITEMS = 8
const revisionCache = new Map<string, { revision: SyncRevisionV1; bytes: number }>()
let cachedRevisionBytes = 0

/** 仅缓存已校验、已清理的不可变工作副本；头版本及显式历史检查仍重新读取。 */
function cachedRevision(key: string): SyncRevisionV1 | undefined {
  const item = revisionCache.get(key)
  if (!item) return undefined
  revisionCache.delete(key)
  revisionCache.set(key, item)
  return structuredClone(item.revision)
}

function cacheRevision(key: string, revision: SyncRevisionV1): void {
  const size = utf8Encoder.encode(JSON.stringify(revision)).byteLength
  if (size > MAX_CACHE_BYTES) return
  const previous = revisionCache.get(key)
  if (previous) {
    cachedRevisionBytes -= previous.bytes
    revisionCache.delete(key)
  }
  revisionCache.set(key, { revision: structuredClone(revision), bytes: size })
  cachedRevisionBytes += size
  while (revisionCache.size > MAX_CACHE_ITEMS || cachedRevisionBytes > MAX_CACHE_BYTES) {
    const first = revisionCache.entries().next().value!
    cachedRevisionBytes -= first[1].bytes
    revisionCache.delete(first[0])
  }
}

/** 仅在单次 WebDAV 请求期间读取浏览器已拦截的跳转目标。 */
const observeBrowserWebDavRequest: WebDavRequestObserver = async (url, method, request) => {
  let redirectUrl: string | undefined
  const listener = (details: { method: string; redirectUrl: string; url: string }) => {
    if (details.url === url.href && details.method === method) redirectUrl = details.redirectUrl
  }
  browser.webRequest.onBeforeRedirect.addListener(listener, {
    urls: [`${url.protocol}//${url.hostname}/*`],
  })
  try {
    return { response: await request(), redirectUrl }
  } finally {
    browser.webRequest.onBeforeRedirect.removeListener(listener)
  }
}

/** 每个客户端操作只检查一次权限；下次操作重新读取，支持权限收回与重新授权。 */
function createBrowserWebDavRequestObserver(address: string): WebDavRequestObserver {
  let permission: Promise<boolean> | undefined
  return async (url, method, request) => {
    permission ??= hasExactWebDavPermission(address)
    if (!(await permission))
      throw new WebDavError('permission-required', 'WebDAV permission is required')
    return observeBrowserWebDavRequest(url, method, request)
  }
}

export function createClientFromConnection(connection: WebDavConnection): WebDavClient {
  return new WebDavClient(connection, {
    observeRequest: createBrowserWebDavRequestObserver(connection.baseUrl),
  })
}

export function createClient(
  config: NonNullable<Awaited<ReturnType<typeof webDavSyncConfigStorage.getValue>>>,
  password: string,
): WebDavClient {
  return createClientFromConnection({
    ...config.connection,
    username: config.username,
    password,
  })
}

export function firstConnectionBase(): SyncSnapshotV1 {
  return {
    scope: { ...DEFAULT_SYNC_SCOPE },
  }
}

export async function decryptVaultPayload(
  metadata: VaultMetadataV1,
  bytes: Uint8Array<ArrayBuffer>,
  objectType: 'asset' | 'device' | 'revision',
  objectId: string,
  encryptionKey: CryptoKey | undefined,
  errorMessage: string,
): Promise<Uint8Array<ArrayBuffer>> {
  if (!metadata.encrypted) return bytes
  if (!encryptionKey) throw new WebDavError('encryption-locked', 'Encrypted WebDAV vault is locked')
  try {
    return await decryptSyncBytes(
      encryptionKey,
      bytes,
      createEncryptionAad({
        vaultId: metadata.vaultId,
        generationId: metadata.generationId,
        objectType,
        objectId,
      }),
    )
  } catch (error) {
    if (error instanceof WebDavError) throw error
    throw new WebDavError('corrupted', errorMessage)
  }
}

export async function tryUnlockVault(
  password: string,
  metadata: VaultMetadataV1,
): Promise<CryptoKey> {
  if (!metadata.encryption) {
    throw new WebDavError('encryption-locked', 'Encryption password is required')
  }
  try {
    return await unlockVaultEncryption(
      password,
      metadata.vaultId,
      metadata.generationId,
      metadata.encryption,
    )
  } catch {
    throw new WebDavError('encryption-locked', 'Encryption password is incorrect')
  }
}

export interface OpenedConfiguredVault {
  encryptionKey?: CryptoKey
  metadata: VaultMetadataV1
  repository: WebDavVaultRepository
  revisions: SyncRevisionV1[]
  state: LocalSyncStateV1
}

export async function openConfiguredVault(options?: {
  readRevisions?: boolean | 'cached'
  checkGeneration?: boolean
}): Promise<OpenedConfiguredVault> {
  const readMode = options?.readRevisions ?? true
  const checkGeneration = options?.checkGeneration ?? true
  const [config, state, webDavPassword] = await Promise.all([
    webDavSyncConfigStorage.getValue(),
    getOrCreateSyncState(),
    getWebDavPassword(),
  ])
  if (!config || !state.configured || !webDavPassword) {
    throw new WebDavError('authentication', 'WebDAV connection is not configured')
  }
  const repository = new WebDavVaultRepository(
    createClient(config, webDavPassword),
    config.directory,
  )
  const inspection = requireConfiguredVaultInspection(await repository.inspect(), {
    ...(checkGeneration ? { generationId: state.generationId } : {}),
    vaultId: state.vaultId,
  })
  const { metadata } = inspection
  const encryptionKey = metadata.encrypted
    ? await getStoredEncryptionKey(metadata.vaultId, metadata.generationId)
    : undefined
  const revisions =
    readMode === 'cached'
      ? await readRevisions(repository, metadata, encryptionKey)
      : readMode
        ? await readRevisions(
            repository,
            metadata,
            encryptionKey,
            await repository.listCommits(metadata),
          )
        : []
  return { encryptionKey, metadata, repository, revisions, state }
}

export async function readRevisionPayload(
  repository: WebDavVaultRepository,
  metadata: VaultMetadataV1,
  commit: CommitRecordV1,
  encryptionKey: CryptoKey | undefined,
  useCache: boolean,
): Promise<{ revision: SyncRevisionV1; fromCache: boolean }> {
  const pluginVersion = browser.runtime.getManifest().version
  const cacheKey = `${canonicalJson(commit)}:${pluginVersion}`
  const cached = useCache ? cachedRevision(cacheKey) : undefined
  if (cached) return { revision: cached, fromCache: true }

  if (commit.encrypted !== metadata.encrypted) {
    throw new WebDavError('corrupted', 'Commit encryption mode does not match its vault')
  }
  const payload = await repository.readCommittedPayload(commit)
  const plaintext = await decryptVaultPayload(
    metadata,
    payload,
    'revision',
    commit.revisionId,
    encryptionKey,
    'Encrypted revision could not be authenticated',
  )
  const value = parseJsonBytes(plaintext, 'Revision payload')
  try {
    requireSupportedSource(value as SyncSource, pluginVersion)
  } catch (error) {
    throw new WebDavError(
      error instanceof SyncVersionError ? 'format-too-new' : 'corrupted',
      'Unsupported sync source',
    )
  }
  const validation = validateSyncRevision(value)
  if (!validation.ok) throw new WebDavError('corrupted', validation.error)
  const revision = validation.value
  if (revision.vaultId !== metadata.vaultId || revision.generationId !== metadata.generationId) {
    throw new WebDavError('corrupted', 'Committed revision belongs to another vault')
  }
  if ((await hashCanonicalJson(revision.snapshot)) !== revision.snapshotHash) {
    throw new WebDavError('corrupted', 'Revision snapshot hash is invalid')
  }
  if (revision.revisionId !== commit.revisionId) {
    throw new WebDavError('corrupted', 'Commit and revision identifiers do not match')
  }
  if (!jsonEquals(revision.snapshot.scope, commit.scope)) {
    throw new WebDavError('corrupted', 'Commit and revision scope do not match')
  }
  if (!(await inlineImageHashesAreValid(revision.snapshot))) {
    throw new WebDavError('corrupted', 'Quick Link icon hash does not match its content')
  }
  try {
    const referencedAssetIds = new Set<string>()
    for (const variant of ['light', 'dark'] as const) {
      for (const item of revision.snapshot.optional?.wallpapers?.[variant]?.items ?? []) {
        referencedAssetIds.add(item.assetId)
      }
    }
    const working: SyncRevisionV1 = {
      formatVersion: revision.formatVersion,
      settingsSchemaVersion: revision.settingsSchemaVersion,
      pluginVersion: revision.pluginVersion,
      vaultId: revision.vaultId,
      generationId: revision.generationId,
      revisionId: revision.revisionId,
      parentRevisionIds: revision.parentRevisionIds,
      operationId: revision.operationId,
      device: { id: revision.device.id, name: revision.device.name },
      createdAt: revision.createdAt,
      reason: revision.reason,
      ...(revision.repairedRevisionId !== undefined
        ? { repairedRevisionId: revision.repairedRevisionId }
        : {}),
      snapshotHash: revision.snapshotHash,
      snapshot: decodeSyncSnapshot(revision.snapshot, revision, pluginVersion),
      tombstones: pruneExpiredTombstones(revision.tombstones),
      assets: revision.assets
        .filter((asset) => referencedAssetIds.has(asset.id))
        .map(({ id, path, role, size, mimeType, sha256 }) => ({
          id,
          path,
          role,
          size,
          mimeType,
          sha256,
        })),
    }
    working.needsRewrite =
      !jsonEquals({ ...revision, snapshot: normalizeSnapshotOrder(revision.snapshot) }, working) ||
      revision.settingsSchemaVersion < CURRENT_CONFIG_VERSION ||
      compareReleaseVersions(revision.pluginVersion, pluginVersion) < 0
    cacheRevision(cacheKey, working)
    return { revision: working, fromCache: false }
  } catch (error) {
    throw new WebDavError(
      error instanceof SyncVersionError
        ? 'format-too-new'
        : error instanceof NoteSaveError
          ? 'data-too-large'
          : 'corrupted',
      error instanceof Error ? error.message : 'Invalid sync snapshot',
    )
  }
}

export async function readRevisions(
  repository: WebDavVaultRepository,
  metadata: VaultMetadataV1,
  encryptionKey?: CryptoKey,
  providedCommits?: CommitRecordV1[],
): Promise<SyncRevisionV1[]> {
  const commits = providedCommits ?? (await repository.listCommits(metadata))
  const useCache = providedCommits === undefined
  try {
    const revisions: SyncRevisionV1[] = []
    const cachedIds = new Set<string>()
    for (const commit of commits) {
      const loaded = await readRevisionPayload(
        repository,
        metadata,
        commit,
        encryptionKey,
        useCache,
      )
      revisions.push(loaded.revision)
      if (loaded.fromCache) cachedIds.add(commit.revisionId)
    }
    if (useCache && cachedIds.size > 0) {
      const cachedHeadIds = new Set(
        findRevisionHeads(revisions)
          .map((revision) => revision.revisionId)
          .filter((id) => cachedIds.has(id)),
      )
      if (cachedHeadIds.size > 0) {
        const verifiedById = new Map<string, SyncRevisionV1>()
        for (const commit of commits) {
          if (!cachedHeadIds.has(commit.revisionId)) continue
          const loaded = await readRevisionPayload(
            repository,
            metadata,
            commit,
            encryptionKey,
            false,
          )
          verifiedById.set(commit.revisionId, loaded.revision)
        }
        return revisions.map((revision) => verifiedById.get(revision.revisionId) ?? revision)
      }
    }
    return revisions
  } catch (error) {
    if (!(error instanceof WebDavError) || error.category !== 'corrupted') {
      throw error
    }
    const refreshedIds = await repository.listCommitIds(metadata)
    if (commits.some((commit) => !refreshedIds.has(commit.revisionId))) {
      throw new WebDavError(
        'precondition',
        'Committed revisions changed during remote history cleanup',
      )
    }
    throw error
  }
}

export function mergeTombstones(
  existing: readonly TombstoneV1[],
  derived: readonly TombstoneV1[],
): TombstoneV1[] {
  const values = new Map<string, TombstoneV1>()
  for (const item of [...existing, ...derived])
    values.set(`${item.entityType}\0${item.entityId}`, item)
  return pruneExpiredTombstones([...values.values()])
}

async function createRevision(input: {
  metadata: VaultMetadataV1
  state: LocalSyncStateV1
  operationId: string
  revisionId: string
  parents: string[]
  reason: SyncRevisionReason
  repairedRevisionId?: string
  snapshot: SyncSnapshotV1
  tombstones: TombstoneV1[]
  assets: AssetReferenceV1[]
}): Promise<SyncRevisionV1> {
  const snapshot = { ...input.snapshot, scope: snapshotCoverage(input.snapshot) }
  return {
    formatVersion: 1,
    settingsSchemaVersion: CURRENT_CONFIG_VERSION,
    pluginVersion: browser.runtime.getManifest().version,
    vaultId: input.metadata.vaultId,
    generationId: input.metadata.generationId,
    revisionId: input.revisionId,
    parentRevisionIds: input.parents,
    operationId: input.operationId,
    device: {
      id: input.state.deviceId,
      name:
        input.state.deviceName ||
        `Browser · Device · ${input.state.deviceId.slice(0, 4).toUpperCase()}`,
    },
    createdAt: new Date().toISOString(),
    reason: input.reason,
    ...(input.repairedRevisionId ? { repairedRevisionId: input.repairedRevisionId } : {}),
    snapshot,
    tombstones: pruneExpiredTombstones(input.tombstones),
    assets: input.assets,
    snapshotHash: await hashCanonicalJson(snapshot),
  }
}

export function createPendingOperation(revisionId?: string): PendingSyncOperation {
  return {
    operationId: crypto.randomUUID(),
    phase: 'captured',
    ...(revisionId ? { revisionId } : {}),
    startedAt: new Date().toISOString(),
  }
}

async function setPendingPhase(
  current: PendingSyncOperation,
  phase: PendingSyncOperation['phase'],
  revisionId = current.revisionId,
): Promise<PendingSyncOperation> {
  const pending = { ...current, phase, revisionId }
  await patchSyncState({ pending })
  return pending
}

export async function finalizeSnapshot(input: {
  operationId: string
  revisionId: string
  snapshot: SyncSnapshotV1
  expectedLocal: SyncSnapshotV1
  state: LocalSyncStateV1
  apply: boolean
  wallpapers?: IncomingWallpaperResources
  preserveLocalWallpapers?: boolean
}): Promise<void> {
  input = {
    ...input,
    snapshot: { ...input.snapshot, scope: { ...input.state.scope } },
    expectedLocal: normalizeSnapshotOrder(input.expectedLocal),
  }
  const prepared = input.apply
    ? await prepareBrowserApply(
        input.operationId,
        input.revisionId,
        input.snapshot,
        input.state.scope,
        input.wallpapers,
      )
    : undefined
  return withNotesLock(() =>
    withSyncWriteLock(async () => {
      const wallpaperSignature = wallpaperLibrarySignature(await readWallpaperLibrary())
      const capture = await captureBrowserSyncSnapshotResult(
        input.expectedLocal.scope,
        input.expectedLocal,
        true,
      )
      const local = preserveExcludedScope(
        capture.snapshot,
        input.expectedLocal,
        input.expectedLocal.scope,
      )
      if (!jsonEquals(local, input.expectedLocal)) {
        throw new WebDavError(
          'precondition',
          'Local data changed before applying the synchronized snapshot',
        )
      }
      if (input.apply) {
        const verificationScope = input.preserveLocalWallpapers
          ? { ...input.state.scope, wallpapers: false }
          : input.state.scope
        const localBefore =
          capture.resourceOmissions.length === 0 &&
          jsonEquals(input.expectedLocal.scope, input.state.scope)
            ? capture.snapshot
            : await captureBrowserSyncSnapshot(input.state.scope, true)
        const expected = preserveExcludedScope(
          expectedAppliedSnapshot(localBefore, input.snapshot),
          input.snapshot,
          verificationScope,
        )
        await patchSyncState({
          pending: {
            operationId: input.operationId,
            phase: 'applying-local',
            revisionId: input.revisionId,
            startedAt: new Date().toISOString(),
          },
          scope: { ...input.state.scope },
        })
        await applyPreparedBrowserSnapshot(prepared!, wallpaperSignature, localBefore)
        const captured = (
          await captureBrowserSyncSnapshotResult(input.state.scope, input.snapshot, true)
        ).snapshot
        const applied = preserveExcludedScope(captured, input.snapshot, verificationScope)
        if (!jsonEquals(applied, expected)) {
          throw new WebDavError('precondition', 'Applied local snapshot did not pass verification')
        }
      }

      const settings = await settingsStorage.raw.getValue()
      const currentSettings = normalizeCurrentSettings(settings)
      if (!jsonEquals(settings, currentSettings))
        await settingsStorage.raw.setValue(currentSettings)
      await setBaseline(
        preserveExcludedScope(
          input.snapshot,
          (await getBaseline()) ?? firstConnectionBase(),
          input.state.scope,
        ),
      )
      await clearStoredConflict()
      await patchSyncState({
        baseRevisionId: input.revisionId,
        lastSuccessAt: new Date().toISOString(),
        lastError: undefined,
        retry: undefined,
        paused: false,
        pauseReason: undefined,
        pending: undefined,
        scope: { ...input.state.scope },
      })
      await clearPublishRecovery()
      await clearAppliedSyncSnapshot()
    }),
  )
}

export async function applyRemoteRevision(input: {
  repository: WebDavVaultRepository
  metadata: VaultMetadataV1
  state: LocalSyncStateV1
  operationId?: string
  revisionId: string
  snapshot: SyncSnapshotV1
  expectedLocal: SyncSnapshotV1
  assets: readonly AssetReferenceV1[]
  apply?: boolean
  encryptionKey?: CryptoKey
  writePresence?: 'always' | 'if-stale' | 'none'
}): Promise<void> {
  const apply = input.apply ?? true
  const wallpapers = apply
    ? await prepareIncomingWallpapers(
        input.repository,
        input.metadata,
        input.state,
        input.snapshot,
        input.assets,
        input.encryptionKey,
      )
    : undefined
  await finalizeSnapshot({
    operationId: input.operationId ?? crypto.randomUUID(),
    revisionId: input.revisionId,
    snapshot: input.snapshot,
    expectedLocal: input.expectedLocal,
    state: input.state,
    apply,
    wallpapers,
  })
  const presence = input.writePresence ?? 'none'
  if (presence !== 'none') {
    await writeDevicePresence(
      input.repository,
      input.metadata,
      input.state,
      input.revisionId,
      input.encryptionKey,
      presence === 'always',
    )
  }
}

export async function publishAndFinalize(input: {
  repository: WebDavVaultRepository
  metadata: VaultMetadataV1
  state: LocalSyncStateV1
  pending: PendingSyncOperation
  parents: string[]
  reason: SyncRevisionReason
  repairedRevisionId?: string
  snapshot: SyncSnapshotV1
  expectedLocal: SyncSnapshotV1
  tombstones: TombstoneV1[]
  knownAssets: AssetReferenceV1[]
  fallbackAssets?: AssetReferenceV1[]
  encryptionKey?: CryptoKey
  corruptedRevisionToIgnore?: string
}): Promise<void> {
  // 合并结果必须在上传任何资源及提交之前通过同一份当前结构和容量校验。
  let snapshot = prepareRevisionSnapshot(input.snapshot)
  let revisionId = input.pending.revisionId ?? crypto.randomUUID()
  let pending = await setPendingPhase(input.pending, 'captured', revisionId)
  let assets: AssetReferenceV1[]
  let preservingLocalWallpapers = false
  const resolveAssets = () =>
    resolveRevisionAssets(
      input.repository,
      input.metadata,
      snapshot,
      input.knownAssets,
      input.encryptionKey,
      input.fallbackAssets,
    )
  const preserveWallpapers = async () => {
    snapshot = prepareRevisionSnapshot(preserveBaselineWallpapers(snapshot, await getBaseline()))
    preservingLocalWallpapers = true
    return resolveAssets()
  }
  const recordStorageFull = () =>
    patchSyncState({
      resourceOmissions: [
        { kind: 'wallpaper', variant: 'light', reason: 'storage-full' },
        { kind: 'wallpaper', variant: 'dark', reason: 'storage-full' },
      ],
    })
  try {
    assets = await resolveAssets()
  } catch (error) {
    if (
      !(error instanceof WebDavError) ||
      error.category !== 'storage-full' ||
      !snapshot.optional?.wallpapers
    ) {
      throw error
    }
    assets = await preserveWallpapers()
    await recordStorageFull()
  }
  pending = await setPendingPhase(pending, 'assets-uploaded', revisionId)
  const prepareCommit = async () => {
    const revision = await createRevision({
      ...input,
      operationId: pending.operationId,
      revisionId,
      snapshot,
      assets,
    })
    const storedRevision = input.metadata.encrypted
      ? await encryptRevision(input.metadata, revision, input.encryptionKey)
      : undefined
    return { revision, storedRevision }
  }
  const publish = async (commit: Awaited<ReturnType<typeof prepareCommit>>) => {
    await setPublishRecovery({
      operationId: pending.operationId,
      revisionId,
      snapshotHash: commit.revision.snapshotHash,
      expectedLocal: input.expectedLocal,
    })
    await input.repository.publishRevision(input.metadata, commit.revision, commit.storedRevision)
  }
  const commit = await prepareCommit()
  try {
    await publish(commit)
  } catch (error) {
    if (
      !(error instanceof WebDavError) ||
      error.category !== 'storage-full' ||
      preservingLocalWallpapers ||
      !snapshot.optional?.wallpapers
    ) {
      throw error
    }
    const published = await input.repository.hasPublishedRevision(
      input.metadata,
      commit.revision,
      commit.storedRevision,
    )
    // A storage error may arrive after the immutable commit was persisted.
    if (!published) {
      const knownPaths = new Set(input.knownAssets.map((asset) => asset.path))
      const orphanAssets = assets.filter((asset) => !knownPaths.has(asset.path))
      await input.repository.deleteRevision(input.metadata, revisionId).catch(() => undefined)
      revisionId = crypto.randomUUID()
      pending = await setPendingPhase(pending, 'assets-uploaded', revisionId)
      assets = await preserveWallpapers()
      await publish(await prepareCommit())
      for (const asset of orphanAssets) {
        await input.repository.deleteAsset(asset).catch(() => undefined)
      }
    }
    await recordStorageFull()
  }
  pending = await setPendingPhase(pending, 'committed', revisionId)

  const commitsAfterPublish = await input.repository.listCommits(input.metadata)
  const revisionsAfterPublish = await readRevisions(
    input.repository,
    input.metadata,
    input.encryptionKey,
    input.corruptedRevisionToIgnore
      ? commitsAfterPublish.filter((item) => item.revisionId !== input.corruptedRevisionToIgnore)
      : commitsAfterPublish,
  )
  const heads = findRevisionHeads(revisionsAfterPublish)
  if (heads.length !== 1 || heads[0]?.revisionId !== revisionId) {
    throw new WebDavError('precondition', 'A concurrent remote branch must be merged')
  }
  const wallpapers = preservingLocalWallpapers
    ? undefined
    : await prepareIncomingWallpapers(
        input.repository,
        input.metadata,
        input.state,
        snapshot,
        assets,
        input.encryptionKey,
      )
  await finalizeSnapshot({
    operationId: pending.operationId,
    revisionId,
    snapshot,
    expectedLocal: input.expectedLocal,
    state: input.state,
    apply: true,
    wallpapers,
    preserveLocalWallpapers: preservingLocalWallpapers,
  })
  await writeDevicePresence(
    input.repository,
    input.metadata,
    input.state,
    revisionId,
    input.encryptionKey,
    true,
  )
  if (!input.corruptedRevisionToIgnore) {
    await cleanupHistory(
      input.repository,
      input.metadata,
      input.encryptionKey,
      revisionsAfterPublish,
    )
  }
}

async function encryptRevision(
  metadata: VaultMetadataV1,
  revision: SyncRevisionV1,
  key?: CryptoKey,
): Promise<Uint8Array<ArrayBuffer>> {
  if (!key) throw new WebDavError('encryption-locked', 'Encrypted WebDAV vault is locked')
  return encryptSyncBytes(
    key,
    utf8Encoder.encode(canonicalJson(revision)),
    createEncryptionAad({
      vaultId: metadata.vaultId,
      generationId: metadata.generationId,
      objectType: 'revision',
      objectId: revision.revisionId,
    }),
  )
}

export async function cleanupHistory(
  repository: WebDavVaultRepository,
  metadata: VaultMetadataV1,
  encryptionKey?: CryptoKey,
  preloadedRevisions?: readonly SyncRevisionV1[],
): Promise<void> {
  try {
    const revisions =
      preloadedRevisions ?? (await readRevisions(repository, metadata, encryptionKey))
    await repository.pruneHistory(metadata, revisions)
  } catch {
    // 清理失败不改变已验证的同步结果；下一次自然触发会重新尝试。
  }
}

function wallpaperRole(variant: 'dark' | 'light'): AssetReferenceV1['role'] {
  return variant === 'light' ? 'wallpaper-light' : 'wallpaper-dark'
}

export async function resolveRevisionAssets(
  repository: WebDavVaultRepository,
  metadata: VaultMetadataV1,
  snapshot: SyncSnapshotV1,
  knownAssets: readonly AssetReferenceV1[],
  encryptionKey?: CryptoKey,
  fallbackAssets: readonly AssetReferenceV1[] = [],
): Promise<AssetReferenceV1[]> {
  const wallpapers = snapshot.optional?.wallpapers
  if (!wallpapers?.light?.items.length && !wallpapers?.dark?.items.length) return []
  const keyOf = (id: string, hash: string) => `${id}:${hash}`
  const knownByKey = new Map<string, AssetReferenceV1>()
  for (const asset of knownAssets) {
    const key = keyOf(asset.id, asset.sha256)
    if (!knownByKey.has(key)) knownByKey.set(key, asset)
  }
  const fallbackByKey = new Map<string, AssetReferenceV1>()
  for (const asset of fallbackAssets) {
    const key = keyOf(asset.id, asset.sha256)
    if (!fallbackByKey.has(key)) fallbackByKey.set(key, asset)
  }
  const resolvedKeys = new Set<string>()
  const result: AssetReferenceV1[] = []
  for (const variant of ['light', 'dark'] as const) {
    for (const reference of wallpapers[variant]?.items ?? []) {
      const key = keyOf(reference.assetId, reference.sha256)
      if (resolvedKeys.has(key)) continue
      const known = knownByKey.get(key)
      if (known) {
        result.push(known)
        resolvedKeys.add(key)
        continue
      }
      const role = wallpaperRole(variant)
      let localWallpaper = await getLocalWallpaperData(variant, reference.sha256)
      if (!localWallpaper) {
        // 历史恢复引用非 head 素材时，不复用可能即将被清理的旧路径，改为读取后按新 UUID 重传。
        const fallback = fallbackByKey.get(key)
        if (fallback) {
          const blob = await readWallpaperAsset(repository, metadata, fallback, encryptionKey)
          localWallpaper = {
            blob,
            bytes: new Uint8Array(await blob.arrayBuffer()),
            sha256: fallback.sha256,
          }
        }
      }
      if (!localWallpaper) {
        throw new WebDavError('corrupted', 'Selected local wallpaper is unavailable')
      }
      const precomputed = {
        bytes: localWallpaper.bytes,
        mimeType: localWallpaper.blob.type,
        sha256: localWallpaper.sha256,
      }
      let uploaded: AssetReferenceV1
      if (metadata.encrypted) {
        if (!encryptionKey) {
          throw new WebDavError('encryption-locked', 'Encrypted WebDAV vault is locked')
        }
        const storageId = crypto.randomUUID()
        const encrypted = await encryptSyncBytes(
          encryptionKey,
          localWallpaper.bytes,
          createEncryptionAad({
            vaultId: metadata.vaultId,
            generationId: metadata.generationId,
            objectType: 'asset',
            objectId: storageId,
          }),
        )
        uploaded = await repository.publishEncryptedAsset(
          metadata,
          role,
          localWallpaper.blob,
          storageId,
          encrypted,
          precomputed,
        )
      } else {
        uploaded = await repository.publishAsset(metadata, role, localWallpaper.blob, precomputed)
      }
      if (
        uploaded.id !== reference.assetId ||
        uploaded.size !== reference.size ||
        uploaded.mimeType !== reference.mimeType
      ) {
        throw new WebDavError('corrupted', 'Uploaded wallpaper does not match its snapshot')
      }
      result.push(uploaded)
      resolvedKeys.add(keyOf(uploaded.id, uploaded.sha256))
    }
  }
  return result
}

export async function prepareIncomingWallpapers(
  repository: WebDavVaultRepository,
  metadata: VaultMetadataV1,
  state: LocalSyncStateV1,
  snapshot: SyncSnapshotV1,
  assets: readonly AssetReferenceV1[],
  encryptionKey?: CryptoKey,
): Promise<IncomingWallpaperResources | undefined> {
  const wallpapers = snapshot.optional?.wallpapers
  if (
    !state.scope.wallpapers ||
    (!wallpapers?.light?.items.length && !wallpapers?.dark?.items.length)
  )
    return undefined
  let assetsById: Map<string, AssetReferenceV1> | undefined
  const downloaded = new Map<string, Blob>()
  const result: IncomingWallpaperResources = {}
  for (const variant of ['light', 'dark'] as const) {
    for (const reference of wallpapers[variant]?.items ?? []) {
      let blob = await getLocalWallpaperBlob(variant, reference.sha256)
      if (!blob) {
        blob = downloaded.get(reference.assetId)
        if (!blob) {
          if (!assetsById) {
            assetsById = new Map()
            for (const asset of assets)
              if (!assetsById.has(asset.id)) assetsById.set(asset.id, asset)
          }
          const asset = assetsById.get(reference.assetId)
          if (!asset) throw new WebDavError('corrupted', 'Revision wallpaper reference is missing')
          blob = await readWallpaperAsset(repository, metadata, asset, encryptionKey)
          downloaded.set(reference.assetId, blob)
        }
      }
      result[`${variant}:${reference.id}`] = {
        variant,
        itemId: reference.id,
        assetId: reference.assetId,
        blob,
        sha256: reference.sha256,
      }
    }
  }

  return result
}

function encryptedAssetStorageId(metadata: VaultMetadataV1, asset: AssetReferenceV1): string {
  const prefix = `generations/${metadata.generationId}/assets/`
  const match = asset.path.startsWith(prefix)
    ? asset.path.slice(prefix.length).match(/^([0-9a-f-]{36})\.bin$/i)
    : null
  if (!match || !match[1]) {
    throw new WebDavError('corrupted', 'Encrypted wallpaper path is outside its generation')
  }
  return match[1]
}

async function readWallpaperAsset(
  repository: WebDavVaultRepository,
  metadata: VaultMetadataV1,
  asset: AssetReferenceV1,
  encryptionKey?: CryptoKey,
): Promise<Blob> {
  if (!metadata.encrypted) return repository.readAsset(asset)
  const plaintext = await decryptVaultPayload(
    metadata,
    await repository.readEncryptedAsset(asset),
    'asset',
    encryptedAssetStorageId(metadata, asset),
    encryptionKey,
    'Encrypted wallpaper could not be authenticated',
  )
  if (plaintext.byteLength !== asset.size || (await sha256Hex(plaintext)) !== asset.sha256) {
    throw new WebDavError('corrupted', 'Encrypted wallpaper failed integrity validation')
  }
  return new Blob([plaintext], { type: asset.mimeType })
}

export async function writeDevicePresence(
  repository: WebDavVaultRepository,
  metadata: VaultMetadataV1,
  state: LocalSyncStateV1,
  revisionId: string,
  encryptionKey: CryptoKey | undefined,
  force: boolean,
): Promise<void> {
  const now = new Date().toISOString()
  if (!force && state.deviceRecordAt && Date.now() - Date.parse(state.deviceRecordAt) < DAY_MS) {
    return
  }
  const record: SyncDeviceRecordV1 = {
    deviceId: state.deviceId,
    firstSeenAt: state.deviceFirstSeenAt ?? now,
    formatVersion: 1,
    generationId: metadata.generationId,
    lastRevisionId: revisionId,
    lastSeenAt: now,
    name: state.deviceName,
    vaultId: metadata.vaultId,
  }
  let bytes = utf8Encoder.encode(canonicalJson(record))
  if (metadata.encrypted) {
    if (!encryptionKey)
      throw new WebDavError('encryption-locked', 'Encrypted WebDAV vault is locked')
    bytes = await encryptSyncBytes(
      encryptionKey,
      bytes,
      createEncryptionAad({
        vaultId: metadata.vaultId,
        generationId: metadata.generationId,
        objectType: 'device',
        objectId: state.deviceId,
      }),
    )
  }
  try {
    await repository.writeDevicePayload(metadata, state.deviceId, bytes)
    await patchSyncState({
      deviceFirstSeenAt: record.firstSeenAt,
      deviceRecordAt: now,
    })
  } catch {
    // 设备列表是辅助信息；写入失败不回滚已经验证的用户数据版本。
  }
}
