import {
  defineStorageItem,
  getSessionValue,
  removeSessionValue,
  setSessionValue,
} from '@platform/storage'

import { idbClear, idbDelete, idbGet, idbSet } from '@/shared/storage/idb'

import { isPlainRecord, jsonEquals } from '../json.ts'

import { DEFAULT_SYNC_SCOPE, SYNC_SCOPE_KEYS } from './domains.ts'
import {
  clearPendingApply,
  currentSyncSource,
  getPendingApply,
  hasPendingApply,
  readWorking,
  setPendingApply,
  writeWorking,
  type PendingApplyV1,
  type PendingWallpaperApplyV1,
} from './pendingApply.ts'
import type {
  LocalSyncStateV1,
  SyncConflict,
  SyncScopePreferences,
  SyncSnapshotV1,
  TombstoneV1,
} from './types.ts'
import type { WebDavConnection } from './webdav.ts'

export {
  clearPendingApply,
  currentSyncSource,
  getPendingApply,
  hasPendingApply,
  setPendingApply,
  type PendingApplyV1,
  type PendingWallpaperApplyV1,
}

function normalizeScope(value: Partial<SyncScopePreferences> | undefined): SyncScopePreferences {
  return Object.fromEntries(
    SYNC_SCOPE_KEYS.map((key) => [
      key,
      typeof value?.[key] === 'boolean' ? value[key] : DEFAULT_SYNC_SCOPE[key],
    ]),
  ) as unknown as SyncScopePreferences
}

export function normalizeLocalSyncState(value: unknown): LocalSyncStateV1 {
  const current = isPlainRecord(value) ? (value as Partial<LocalSyncStateV1>) : {}
  return {
    ...Object.fromEntries(
      [
        'vaultId',
        'generationId',
        'deviceFirstSeenAt',
        'deviceRecordAt',
        'baseRevisionId',
        'lastSuccessAt',
        'pending',
        'lastError',
        'pauseReason',
        'retry',
      ]
        .filter((key) => Object.hasOwn(current, key))
        .map((key) => [key, current[key as keyof LocalSyncStateV1]]),
    ),
    configured: current.configured === true,
    enabled: current.enabled !== false,
    paused: current.paused === true,
    deviceId: typeof current.deviceId === 'string' ? current.deviceId : '',
    deviceName: typeof current.deviceName === 'string' ? current.deviceName : '',
    resourceOmissions: Array.isArray(current.resourceOmissions) ? current.resourceOmissions : [],
    scope: normalizeScope(current.scope),
    encrypted: current.encrypted === true,
  }
}

export interface WebDavSyncConfigV1 {
  version: 1
  connection: Omit<WebDavConnection, 'password' | 'username'>
  username: string
  directory: string
  rememberPassword: boolean
}

interface StoredWebDavSecretV1 {
  version: 1
  password: string
}

export interface StoredSyncConflictV1 {
  version: 1
  base: SyncSnapshotV1
  conflicts: SyncConflict[]
  deviceLocal: SyncSnapshotV1
  local: SyncSnapshotV1
  remote: SyncSnapshotV1
  tombstones?: TombstoneV1[]
  remoteRevisionIds: string[]
  remoteBranchConflicts?: SyncConflict[]
  remainingRemoteRevisionIds: string[]
  stage: 'local-remote' | 'remote-branches'
  remoteVersions?: Array<{
    revisionId: string
    deviceName: string
    modifiedAt: string
  }>
}

const BASELINE_KEY = 'baseline-v1'
const CONFLICT_KEY = 'conflict-v1'
const ENCRYPTION_KEY_PREFIX = 'encryption-key-v1:'
const SESSION_SECRET_KEY = 'webdavSyncSecret'

export const webDavSyncConfigStorage = defineStorageItem<WebDavSyncConfigV1 | null>(
  'local:webdavSyncConfig',
  { fallback: null },
)

const webDavSyncSecretStorage = defineStorageItem<StoredWebDavSecretV1 | null>(
  'local:webdavSyncSecret',
  { fallback: null },
)

export const webDavSyncStateStorage = defineStorageItem<LocalSyncStateV1>(
  'local:webdavSyncState',
  {
    fallback: {
      configured: false,
      enabled: true,
      paused: false,
      deviceId: '',
      deviceName: '',
      resourceOmissions: [],
      scope: { ...DEFAULT_SYNC_SCOPE },
      encrypted: false,
    },
  },
)

async function readSyncState(): Promise<LocalSyncStateV1> {
  const stored = await webDavSyncStateStorage.getValue()
  const current = normalizeLocalSyncState(stored)
  const state: LocalSyncStateV1 = {
    ...current,
    deviceId: current.deviceId || crypto.randomUUID(),
  }
  if (!jsonEquals(stored, state)) await webDavSyncStateStorage.setValue(state)
  return state
}

export function getOrCreateSyncState(): Promise<LocalSyncStateV1> {
  return navigator.locks.request('lemon-webdav-state', readSyncState)
}

export async function patchSyncState(
  patch: Partial<LocalSyncStateV1> | ((current: LocalSyncStateV1) => Partial<LocalSyncStateV1>),
): Promise<LocalSyncStateV1> {
  return navigator.locks.request('lemon-webdav-state', async () => {
    const current = await readSyncState()
    const changes = typeof patch === 'function' ? patch(current) : patch
    const next = { ...current, ...changes }
    await webDavSyncStateStorage.setValue(next)
    return next
  })
}

export async function saveWebDavPassword(password: string, remember: boolean): Promise<void> {
  const value: StoredWebDavSecretV1 = { version: 1, password }
  if (remember) {
    await webDavSyncSecretStorage.setValue(value)
    await removeSessionValue(SESSION_SECRET_KEY)
  } else {
    await webDavSyncSecretStorage.setValue(null)
    await setSessionValue(SESSION_SECRET_KEY, value)
  }
}

export async function getWebDavPassword(): Promise<string | null> {
  const stored = await webDavSyncSecretStorage.getValue()
  if (stored?.version === 1) return stored.password
  const value = await getSessionValue<StoredWebDavSecretV1>(SESSION_SECRET_KEY)
  return value?.version === 1 ? value.password : null
}

export async function clearWebDavConnection(): Promise<void> {
  await Promise.all([
    webDavSyncConfigStorage.setValue(null),
    webDavSyncSecretStorage.setValue(null),
    removeSessionValue(SESSION_SECRET_KEY),
  ])
  await webDavSyncStateStorage.setValue({
    configured: false,
    enabled: true,
    paused: false,
    deviceId: crypto.randomUUID(),
    deviceName: '',
    resourceOmissions: [],
    scope: { ...DEFAULT_SYNC_SCOPE },
    encrypted: false,
  })
  await idbClear('webdavSync')
}

function encryptionKeyId(vaultId: string, generationId: string): string {
  return `${ENCRYPTION_KEY_PREFIX}${vaultId}:${generationId}`
}

function isStoredEncryptionKey(value: unknown): value is CryptoKey {
  if (!value || typeof value !== 'object') return false
  const key = value as CryptoKey
  return (
    key.type === 'secret' &&
    key.extractable === false &&
    key.algorithm?.name === 'AES-GCM' &&
    key.usages.includes('decrypt') &&
    key.usages.includes('encrypt')
  )
}

export async function getStoredEncryptionKey(
  vaultId: string,
  generationId: string,
): Promise<CryptoKey | undefined> {
  const value = await idbGet('webdavSync', encryptionKeyId(vaultId, generationId))
  return isStoredEncryptionKey(value) ? value : undefined
}

export function setStoredEncryptionKey(
  vaultId: string,
  generationId: string,
  key: CryptoKey,
): Promise<void> {
  if (!isStoredEncryptionKey(key)) throw new TypeError('Encryption key is not a safe AES key')
  return idbSet('webdavSync', encryptionKeyId(vaultId, generationId), key)
}

export async function getBaseline(): Promise<SyncSnapshotV1 | undefined> {
  return (await readWorking<{ snapshot: SyncSnapshotV1 }>(BASELINE_KEY))?.snapshot
}

export function setBaseline(snapshot: SyncSnapshotV1): Promise<void> {
  return writeWorking(BASELINE_KEY, { snapshot })
}

export interface PublishRecovery {
  operationId: string
  revisionId: string
  snapshotHash: string
  expectedLocal: SyncSnapshotV1
}

export function getPublishRecovery() {
  return readWorking<PublishRecovery>('publish-recovery')
}

export function setPublishRecovery(value: PublishRecovery) {
  return writeWorking('publish-recovery', value)
}

export function clearPublishRecovery() {
  return idbDelete('webdavSync', 'publish-recovery')
}

export interface AppliedSyncSnapshot {
  operationId: string
  revisionId: string
  snapshot: SyncSnapshotV1
}

export function getAppliedSyncSnapshot() {
  return readWorking<AppliedSyncSnapshot>('applied-sync-snapshot')
}

export function setAppliedSyncSnapshot(value: AppliedSyncSnapshot) {
  return writeWorking('applied-sync-snapshot', value)
}

export function clearAppliedSyncSnapshot() {
  return idbDelete('webdavSync', 'applied-sync-snapshot')
}

export function getStoredConflict(): Promise<StoredSyncConflictV1 | undefined> {
  return readWorking<StoredSyncConflictV1>(CONFLICT_KEY)
}

export function setStoredConflict(value: StoredSyncConflictV1): Promise<void> {
  return writeWorking(CONFLICT_KEY, value)
}

export function clearStoredConflict(): Promise<void> {
  return idbDelete('webdavSync', CONFLICT_KEY)
}
