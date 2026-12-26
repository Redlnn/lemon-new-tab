import { browser } from 'wxt/browser'

import { hashCanonicalJson, jsonEquals } from '../json.ts'

import { captureBrowserSyncSnapshotResult } from './browserData.ts'
import { persistSyncConflict } from './browserSync.ts'
import {
  applyRemoteRevision,
  createClientFromConnection,
  createPendingOperation,
  firstConnectionBase,
  openConfiguredVault,
  publishAndFinalize,
  readRevisions,
  tryUnlockVault,
} from './browserVault.ts'
import { createVaultEncryption } from './crypto.ts'
import { DEFAULT_SYNC_SCOPE } from './domains.ts'
import { WebDavError } from './errors.ts'
import {
  getOrCreateSyncState,
  patchSyncState,
  saveWebDavPassword,
  setStoredEncryptionKey,
  webDavSyncConfigStorage,
} from './localState.ts'
import type { mergeSyncSnapshots } from './merge.ts'
import { decideInitialization, findRevisionHeads } from './syncDecision.ts'
import type { LocalSyncStateV1, SyncRevisionV1, SyncSnapshotV1, VaultMetadataV1 } from './types.ts'
import { isSyncScope, MAX_DEVICE_NAME_LENGTH } from './validation.ts'
import {
  cleanupWebDavProbes,
  probeWebDavAccess,
  WebDavVaultRepository,
  type WebDavClient,
  type WebDavConnection,
} from './webdav.ts'

export interface BrowserWebDavSetupInput {
  connection: WebDavConnection
  directory?: string
  deviceName?: string
  encryptionPassword?: string
  rememberPassword: boolean
  scope?: Partial<LocalSyncStateV1['scope']>
}

export interface BrowserWebDavSetupPreview {
  conflicts: ReturnType<typeof mergeSyncSnapshots>['conflicts']
  encrypted: boolean
  generationId?: string
  headRevisionIds: string[]
  localSnapshotHash: string
  resourceOmissions: LocalSyncStateV1['resourceOmissions']
  state: 'empty' | 'existing' | 'remote-conflict'
  vaultId?: string
}

interface SetupInspection {
  encryptionKey?: CryptoKey
  local: SyncSnapshotV1
  resourceOmissions: LocalSyncStateV1['resourceOmissions']
  metadata?: VaultMetadataV1
  repository: WebDavVaultRepository
  revisions: SyncRevisionV1[]
}

function setupScope(input: BrowserWebDavSetupInput): LocalSyncStateV1['scope'] {
  const scope = { ...DEFAULT_SYNC_SCOPE, ...input.scope }
  if (!isSyncScope(scope) || !Object.values(scope).some(Boolean)) {
    throw new WebDavError('invalid-response', 'At least one sync category must be enabled')
  }
  return scope
}

async function inspectBrowserWebDavSetup(input: BrowserWebDavSetupInput): Promise<SetupInspection> {
  const client = createClientFromConnection(input.connection)
  const repository = new WebDavVaultRepository(client, input.directory)
  return navigator.locks.request('lemon-webdav-setup', () =>
    inspectBrowserWebDavSetupLocked(input, client, repository),
  )
}

async function inspectBrowserWebDavSetupLocked(
  input: BrowserWebDavSetupInput,
  client: WebDavClient,
  repository: WebDavVaultRepository,
): Promise<SetupInspection> {
  let inspection = await repository.inspect()
  await cleanupWebDavProbes(client, repository.directory)
  if (inspection.state === 'foreign') inspection = await repository.inspect()
  if (inspection.state === 'foreign') {
    throw new WebDavError('foreign-vault', 'WebDAV directory contains unrelated data')
  }
  await probeWebDavAccess(client, repository.directory)
  const scope = setupScope(input)
  if (inspection.state !== 'ready') {
    const capture = await captureBrowserSyncSnapshotResult(scope)
    return {
      local: capture.snapshot,
      resourceOmissions: capture.resourceOmissions,
      repository,
      revisions: [],
    }
  }
  const { metadata } = inspection
  let encryptionKey: CryptoKey | undefined
  if (metadata.encrypted) {
    if (!input.encryptionPassword) {
      throw new WebDavError('encryption-locked', 'Encryption password is required')
    }
    encryptionKey = await tryUnlockVault(input.encryptionPassword, metadata)
  }
  const revisions = await readRevisions(repository, metadata, encryptionKey)
  const capture = await captureBrowserSyncSnapshotResult(scope)
  return {
    encryptionKey,
    local: capture.snapshot,
    resourceOmissions: capture.resourceOmissions,
    metadata,
    repository,
    revisions,
  }
}

export async function previewBrowserWebDavSetup(
  input: BrowserWebDavSetupInput,
): Promise<BrowserWebDavSetupPreview> {
  const scanned = await inspectBrowserWebDavSetup(input)
  const localSnapshotHash = await hashCanonicalJson(scanned.local)
  if (!scanned.metadata || scanned.revisions.length === 0) {
    return {
      conflicts: [],
      encrypted: scanned.metadata?.encrypted ?? Boolean(input.encryptionPassword),
      generationId: scanned.metadata?.generationId,
      headRevisionIds: [],
      localSnapshotHash,
      resourceOmissions: scanned.resourceOmissions,
      state: 'empty',
      vaultId: scanned.metadata?.vaultId,
    }
  }
  const heads = findRevisionHeads(scanned.revisions)
  const decision = decideInitialization({
    base: firstConnectionBase(),
    local: scanned.local,
    revisions: scanned.revisions,
  })
  return {
    conflicts: decision.action === 'conflict' ? decision.conflicts : [],
    encrypted: scanned.metadata.encrypted,
    generationId: scanned.metadata.generationId,
    headRevisionIds: heads.map((revision) => revision.revisionId),
    localSnapshotHash,
    resourceOmissions: scanned.resourceOmissions,
    state: heads.length === 1 ? 'existing' : 'remote-conflict',
    vaultId: scanned.metadata.vaultId,
  }
}

export async function connectBrowserWebDav(
  input: BrowserWebDavSetupInput,
  expected: Pick<
    BrowserWebDavSetupPreview,
    'generationId' | 'headRevisionIds' | 'localSnapshotHash' | 'state' | 'vaultId'
  >,
): Promise<LocalSyncStateV1> {
  const scope = setupScope(input)
  const existingState = await getOrCreateSyncState()
  if (existingState.configured) {
    throw new WebDavError(
      'conflict',
      'Disconnect the current WebDAV vault before connecting another',
    )
  }
  const scanned = await inspectBrowserWebDavSetup(input)
  const heads = findRevisionHeads(scanned.revisions)
  const actualState =
    !scanned.metadata || scanned.revisions.length === 0
      ? 'empty'
      : heads.length === 1
        ? 'existing'
        : 'remote-conflict'
  if (
    actualState !== expected.state ||
    scanned.metadata?.vaultId !== expected.vaultId ||
    scanned.metadata?.generationId !== expected.generationId ||
    !jsonEquals(
      heads.map((revision) => revision.revisionId),
      expected.headRevisionIds,
    ) ||
    (await hashCanonicalJson(scanned.local)) !== expected.localSnapshotHash
  ) {
    throw new WebDavError('precondition', 'WebDAV data changed after the connection preview')
  }
  let { metadata, encryptionKey } = scanned
  if (!metadata) {
    const vaultId = crypto.randomUUID()
    const generationId = crypto.randomUUID()
    if (input.encryptionPassword) {
      const encryption = await createVaultEncryption(
        input.encryptionPassword,
        vaultId,
        generationId,
      )
      encryptionKey = encryption.key
      metadata = {
        product: 'lemon-new-tab',
        formatVersion: 1,
        vaultId,
        generationId,
        encrypted: true,
        encryption: encryption.metadata,
      }
    } else {
      metadata = {
        product: 'lemon-new-tab',
        formatVersion: 1,
        vaultId,
        generationId,
        encrypted: false,
      }
    }
    await scanned.repository.initialize(metadata)
  }

  const deviceName =
    input.deviceName?.trim().slice(0, MAX_DEVICE_NAME_LENGTH) || (await createPrivateDeviceName())
  await webDavSyncConfigStorage.setValue({
    version: 1,
    connection: {
      baseUrl: input.connection.baseUrl,
      insecureHttpApproval: input.connection.insecureHttpApproval,
    },
    username: input.connection.username,
    directory: scanned.repository.directory,
    rememberPassword: input.rememberPassword,
  })
  await saveWebDavPassword(input.connection.password, input.rememberPassword)
  if (encryptionKey) {
    await setStoredEncryptionKey(metadata.vaultId, metadata.generationId, encryptionKey)
  }
  const state = await patchSyncState({
    baseRevisionId: undefined,
    configured: true,
    deviceFirstSeenAt: existingState.deviceFirstSeenAt ?? new Date().toISOString(),
    deviceName,
    encrypted: metadata.encrypted,
    generationId: metadata.generationId,
    lastError: undefined,
    paused: false,
    pauseReason: undefined,
    pending: undefined,
    resourceOmissions: scanned.resourceOmissions,
    scope,
    vaultId: metadata.vaultId,
  })
  if (heads.length === 0) {
    await publishAndFinalize({
      repository: scanned.repository,
      metadata,
      state,
      pending: createPendingOperation(),
      parents: [],
      reason: 'initial',
      snapshot: scanned.local,
      expectedLocal: scanned.local,
      tombstones: [],
      knownAssets: [],
      encryptionKey,
    })
    return getOrCreateSyncState()
  }

  const decision = decideInitialization({
    base: firstConnectionBase(),
    local: scanned.local,
    revisions: scanned.revisions,
  })
  if (decision.action === 'unknown-ancestor') {
    throw new WebDavError('corrupted', 'Remote WebDAV revisions are unavailable')
  }
  if (decision.action === 'conflict') {
    return persistSyncConflict(decision, scanned.revisions, state, true)
  }
  if (decision.action === 'apply-remote') {
    await applyRemoteRevision({
      repository: scanned.repository,
      metadata,
      state,
      revisionId: decision.revisionId,
      snapshot: decision.remote.snapshot,
      expectedLocal: scanned.local,
      assets: decision.remote.assets,
      encryptionKey,
      writePresence: 'always',
    })
    return getOrCreateSyncState()
  }
  if (decision.action === 'publish') {
    await publishAndFinalize({
      repository: scanned.repository,
      metadata,
      state,
      pending: createPendingOperation(),
      parents: decision.parents,
      reason: 'merge',
      snapshot: decision.snapshot,
      expectedLocal: scanned.local,
      tombstones: decision.tombstones,
      knownAssets: decision.assets,
      encryptionKey,
    })
  }
  return getOrCreateSyncState()
}

export async function unlockBrowserEncryption(password: string): Promise<LocalSyncStateV1> {
  const { metadata } = await openConfiguredVault({
    readRevisions: false,
    checkGeneration: false,
  })
  if (!metadata.encrypted || !metadata.encryption) {
    throw new WebDavError('invalid-response', 'WebDAV vault is not encrypted')
  }
  const key = await tryUnlockVault(password, metadata)
  await setStoredEncryptionKey(metadata.vaultId, metadata.generationId, key)
  return patchSyncState({
    encrypted: true,
    generationId: metadata.generationId,
    lastError: undefined,
    paused: false,
    pauseReason: undefined,
  })
}

async function createPrivateDeviceName(): Promise<string> {
  const { userAgent } = navigator
  const browserName = userAgent.includes('Edg/')
    ? 'Edge'
    : userAgent.includes('Firefox/')
      ? 'Firefox'
      : userAgent.includes('Chrome/')
        ? 'Chrome'
        : 'Browser'
  const platform = await browser.runtime.getPlatformInfo().catch(() => undefined)
  const osName =
    platform?.os === 'win'
      ? 'Windows'
      : platform?.os === 'mac'
        ? 'macOS'
        : platform?.os === 'android'
          ? 'Android'
          : platform?.os === 'linux'
            ? 'Linux'
            : 'Device'
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const random = crypto.getRandomValues(new Uint8Array(4))
  const suffix = Array.from(random, (value) => alphabet[value % alphabet.length]).join('')
  return `${browserName} · ${osName} · ${suffix}`
}
