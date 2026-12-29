import { isBuiltInAppId } from '../builtinAppIds.ts'
import { isPlainRecord, jsonByteLength, utf8Encoder } from '../json.ts'
import { assertNoteSnapshotSize } from '../notes/model.ts'

import {
  MAX_SYNC_INLINE_IMAGE_BYTES,
  MAX_SYNC_INLINE_IMAGES_BYTES,
  MAX_SYNC_SNAPSHOT_BYTES,
  MAX_SYNC_WALLPAPER_BYTES,
} from './catalog.ts'
import { SYNC_SCOPE_KEYS } from './domains.ts'
import { pickSyncSettings } from './settingsWhitelist.ts'
import type {
  AssetReferenceV1,
  CommitRecordV1,
  SyncRevisionReason,
  SyncRevisionV1,
  SyncScopePreferences,
  SyncSnapshotV1,
  TombstoneV1,
} from './types.ts'
import { compareReleaseVersions } from './version.ts'

export const MAX_METADATA_BYTES = 256 * 1024
export const ENCRYPTION_ENVELOPE_OVERHEAD_BYTES = 64 * 1024
export const MAX_REVISION_BYTES = MAX_SYNC_SNAPSHOT_BYTES
export const MAX_STORED_REVISION_BYTES = MAX_REVISION_BYTES + ENCRYPTION_ENVELOPE_OVERHEAD_BYTES
export const MAX_ENTITY_ID_LENGTH = 128
export const MAX_DEVICE_NAME_LENGTH = 80

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string }

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const HASH_PATTERN = /^[0-9a-f]{64}$/i
const REVISION_REASONS = new Set<SyncRevisionReason>([
  'initial',
  'local-change',
  'merge',
  'restore',
  'repair',
  'import',
])

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}

function isEntityId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_ENTITY_ID_LENGTH
}

function isHash(value: unknown): value is string {
  return typeof value === 'string' && HASH_PATTERN.test(value)
}

function isDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

function hasJsonSizeAtMost(value: unknown, maximum: number): boolean {
  try {
    return jsonByteLength(value) <= maximum
  } catch {
    return false
  }
}

function isSafeRelativePath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 512 &&
    !value.startsWith('/') &&
    !value.startsWith('\\') &&
    !value.split(/[\\/]/).includes('..')
  )
}

function hasExactOrder(value: unknown, ids: ReadonlySet<string>): value is string[] {
  if (!Array.isArray(value) || !value.every(isEntityId)) return false
  const order = new Set(value)
  return order.size === value.length && order.size === ids.size && value.every((id) => ids.has(id))
}

function isUniqueIdList(value: unknown, ids: ReadonlySet<string>): value is string[] {
  return (
    Array.isArray(value) &&
    value.every(isEntityId) &&
    new Set(value).size === value.length &&
    value.every((id) => ids.has(id))
  )
}

function hasUniqueIds(items: readonly { id: string }[]): boolean {
  return new Set(items.map((item) => item.id)).size === items.length
}

function isQuickLinks(value: unknown, images: Readonly<Record<string, string>>): boolean {
  if (!isPlainRecord(value) || !Array.isArray(value.items) || !Array.isArray(value.groups))
    return false
  const { items } = value
  if (
    !items.every(
      (item) =>
        isPlainRecord(item) &&
        isEntityId(item.id) &&
        typeof item.url === 'string' &&
        typeof item.title === 'string' &&
        (item.appId === undefined || isBuiltInAppId(item.appId)) &&
        (item.faviconHash === undefined ||
          (typeof item.faviconHash === 'string' && Object.hasOwn(images, item.faviconHash))) &&
        item.favicon === undefined,
    )
  ) {
    return false
  }
  const typedItems = items as Array<{ id: string }>
  if (!hasUniqueIds(typedItems)) return false
  const itemIds = new Set(typedItems.map((item) => item.id))

  const { groups } = value
  if (
    !groups.every(
      (group) =>
        isPlainRecord(group) &&
        isEntityId(group.id) &&
        typeof group.name === 'string' &&
        isUniqueIdList(group.itemIds, itemIds),
    )
  ) {
    return false
  }
  const typedGroups = groups as Array<{ id: string; itemIds: string[] }>
  if (!hasUniqueIds(typedGroups)) return false
  const groupIds = new Set(typedGroups.map((group) => group.id))
  if (
    value.folderViewOrder !== undefined &&
    (!Array.isArray(value.folderViewOrder) ||
      !value.folderViewOrder.every((key) => typeof key === 'string') ||
      new Set(value.folderViewOrder).size !== value.folderViewOrder.length)
  )
    return false
  if (!hasExactOrder(value.groupOrder, groupIds)) return false

  if (!isUniqueIdList(value.rootOrder, itemIds)) return false
  const referencedItems = [...value.rootOrder, ...typedGroups.flatMap((group) => group.itemIds)]
  return referencedItems.length === itemIds.size && new Set(referencedItems).size === itemIds.size
}

function isNotes(value: unknown): boolean {
  return (
    isPlainRecord(value) &&
    Array.isArray(value.items) &&
    value.items.every(
      (item) =>
        isPlainRecord(item) &&
        isUuid(item.id) &&
        (item.title === undefined || typeof item.title === 'string') &&
        typeof item.markdown === 'string' &&
        (item.pinned === undefined || typeof item.pinned === 'boolean') &&
        isDate(item.createdAt) &&
        isDate(item.updatedAt),
    ) &&
    hasUniqueIds(value.items as Array<{ id: string }>)
  )
}

function isCustomSearchEngines(value: unknown, images: Readonly<Record<string, string>>): boolean {
  if (!isPlainRecord(value) || !Array.isArray(value.items)) return false
  const { items } = value
  if (
    !items.every(
      (item) =>
        isPlainRecord(item) &&
        isEntityId(item.id) &&
        typeof item.name === 'string' &&
        typeof item.url === 'string' &&
        item.icon === undefined &&
        (item.iconHash === undefined ||
          (typeof item.iconHash === 'string' && Object.hasOwn(images, item.iconHash))),
    )
  ) {
    return false
  }
  const typedItems = items as Array<{ id: string }>
  return (
    hasUniqueIds(typedItems) && hasExactOrder(value.order, new Set(typedItems.map(({ id }) => id)))
  )
}

function isBlockedTopSites(value: unknown): boolean {
  if (
    !isPlainRecord(value) ||
    !Array.isArray(value.urls) ||
    !value.urls.every((url) => typeof url === 'string')
  ) {
    return false
  }
  if (new Set(value.urls).size !== value.urls.length) return false
  return value.urls.every((value) => {
    try {
      const url = new URL(value)
      return url.protocol === 'http:' || url.protocol === 'https:'
    } catch {
      return false
    }
  })
}

function isWallpaperBlobMeta(value: Record<string, unknown>): boolean {
  return (
    typeof value.size === 'number' &&
    Number.isSafeInteger(value.size) &&
    value.size >= 0 &&
    value.size <= MAX_SYNC_WALLPAPER_BYTES &&
    typeof value.mimeType === 'string' &&
    value.mimeType.startsWith('image/') &&
    isHash(value.sha256)
  )
}

function isWallpaper(value: unknown): boolean {
  return (
    isPlainRecord(value) &&
    isEntityId(value.id) &&
    /^[a-zA-Z0-9_-]+$/.test(value.id) &&
    typeof value.assetId === 'string' &&
    /^sha256-[0-9a-f]{64}$/i.test(value.assetId) &&
    isWallpaperBlobMeta(value) &&
    value.assetId === `sha256-${value.sha256}`
  )
}

function isWallpaperGroup(value: unknown): boolean {
  if (!isPlainRecord(value) || !Array.isArray(value.items) || !value.items.every(isWallpaper))
    return false
  const typedItems = value.items as Array<{ id: string }>
  if (!hasUniqueIds(typedItems)) return false
  const ids = new Set(typedItems.map((item) => item.id))
  return (
    hasExactOrder(value.order, ids) &&
    typeof value.fixedId === 'string' &&
    (!value.fixedId || ids.has(value.fixedId))
  )
}
function isWallpapers(value: unknown): boolean {
  return (
    isPlainRecord(value) &&
    (value.light === undefined || isWallpaperGroup(value.light)) &&
    (value.dark === undefined || isWallpaperGroup(value.dark)) &&
    (value.rotation === undefined ||
      (isPlainRecord(value.rotation) &&
        typeof value.rotation.enabled === 'boolean' &&
        typeof value.rotation.order === 'string' &&
        ['random', 'ordered'].includes(value.rotation.order)))
  )
}

export function isSyncScope(value: unknown): value is SyncScopePreferences {
  if (!isPlainRecord(value)) return false
  return SYNC_SCOPE_KEYS.every((key) =>
    key === 'notes'
      ? value[key] === undefined || typeof value[key] === 'boolean'
      : typeof value[key] === 'boolean',
  )
}

function isInlineImages(value: unknown): value is Record<string, string> {
  if (value === undefined) return true
  if (!isPlainRecord(value)) return false
  let total = 0
  for (const [hash, image] of Object.entries(value)) {
    if (!HASH_PATTERN.test(hash) || typeof image !== 'string') return false
    const size = utf8Encoder.encode(image).byteLength
    if (size > MAX_SYNC_INLINE_IMAGE_BYTES) return false
    total += size
  }
  return total <= MAX_SYNC_INLINE_IMAGES_BYTES
}

function isRevisionReason(value: unknown): value is SyncRevisionReason {
  return typeof value === 'string' && REVISION_REASONS.has(value as SyncRevisionReason)
}

function isSyncSnapshot(value: unknown): value is SyncSnapshotV1 {
  if (!isPlainRecord(value) || !isSyncScope(value.scope) || !isInlineImages(value.inlineImages))
    return false
  const images = (value.inlineImages ?? {}) as Record<string, string>
  if (value.settings !== undefined && !isPlainRecord(value.settings)) return false
  if (
    value.ui !== undefined &&
    (!isPlainRecord(value.ui) ||
      typeof value.ui.language !== 'string' ||
      value.ui.language.length === 0 ||
      typeof value.ui.colorMode !== 'string' ||
      !['auto', 'dark', 'light'].includes(value.ui.colorMode))
  )
    return false
  if (value.quickLinks !== undefined && !isQuickLinks(value.quickLinks, images)) return false
  if (value.notes !== undefined && !isNotes(value.notes)) return false
  if (
    value.customSearchEngines !== undefined &&
    !isCustomSearchEngines(value.customSearchEngines, images)
  )
    return false
  if (value.optional === undefined) return true
  if (!isPlainRecord(value.optional)) return false
  return (
    (value.optional.blockedTopSites === undefined ||
      isBlockedTopSites(value.optional.blockedTopSites)) &&
    (value.optional.wallpapers === undefined || isWallpapers(value.optional.wallpapers)) &&
    (value.optional.onlineWallpaperUrl === undefined ||
      typeof value.optional.onlineWallpaperUrl === 'string')
  )
}

/** 存储原文先验证结构和体积；设置字段含义在迁移后校验。 */
export function validateStoredSyncSnapshot(value: unknown): ValidationResult<SyncSnapshotV1> {
  if (!isSyncSnapshot(value)) return invalid('Sync snapshot is invalid')
  if (!hasJsonSizeAtMost(value, MAX_REVISION_BYTES)) return invalid('Sync snapshot is too large')
  return { ok: true, value }
}

export function validateSyncSnapshot(value: unknown): ValidationResult<SyncSnapshotV1> {
  const structure = validateStoredSyncSnapshot(value)
  if (!structure.ok) return structure
  try {
    if (structure.value.notes) assertNoteSnapshotSize({ notes: structure.value.notes.items })
  } catch {
    return invalid('Sync notes are too large')
  }
  try {
    if (structure.value.settings) pickSyncSettings(structure.value.settings)
  } catch {
    return invalid('Sync settings are invalid')
  }
  return structure
}

function isTombstone(value: unknown): value is TombstoneV1 {
  if (
    !isPlainRecord(value) ||
    !isEntityId(value.entityType) ||
    !isEntityId(value.entityId) ||
    !isUuid(value.deletedByRevisionId) ||
    !isDate(value.deletedAt) ||
    !isDate(value.expiresAt)
  ) {
    return false
  }
  return Date.parse(value.expiresAt) > Date.parse(value.deletedAt)
}

function isAsset(value: unknown): value is AssetReferenceV1 {
  return (
    isPlainRecord(value) &&
    isEntityId(value.id) &&
    isSafeRelativePath(value.path) &&
    (value.role === 'wallpaper-dark' || value.role === 'wallpaper-light') &&
    isWallpaperBlobMeta(value)
  )
}

function invalid<T>(error: string): ValidationResult<T> {
  return { ok: false, error }
}

export function validateCommitRecord(value: unknown): ValidationResult<CommitRecordV1> {
  if (!isPlainRecord(value)) return invalid('Commit record must be an object')
  if (value.formatVersion !== 1) return invalid('Unsupported commit format')
  if (!hasJsonSizeAtMost(value, MAX_METADATA_BYTES))
    return invalid('Commit record is too large or invalid')
  if (!isUuid(value.vaultId) || !isUuid(value.generationId) || !isUuid(value.revisionId)) {
    return invalid('Commit record contains an invalid ID')
  }
  if (!isSafeRelativePath(value.payloadPath)) return invalid('Commit payload path is unsafe')
  if (!isHash(value.payloadHash)) return invalid('Commit payload hash is invalid')
  const { payloadSize } = value
  if (typeof payloadSize !== 'number' || !Number.isSafeInteger(payloadSize) || payloadSize < 0) {
    return invalid('Commit payload size is invalid')
  }
  if (payloadSize > MAX_STORED_REVISION_BYTES) return invalid('Commit payload is too large')
  if (typeof value.encrypted !== 'boolean' || value.complete !== true) {
    return invalid('Commit completion fields are invalid')
  }
  if (!isSyncScope(value.scope)) return invalid('Commit scope is invalid')
  return {
    ok: true,
    value: {
      formatVersion: 1,
      vaultId: value.vaultId,
      generationId: value.generationId,
      revisionId: value.revisionId,
      payloadPath: value.payloadPath,
      payloadHash: value.payloadHash,
      payloadSize,
      encrypted: value.encrypted,
      scope: value.scope,
      complete: true,
    },
  }
}

export function validateSyncRevision(value: unknown): ValidationResult<SyncRevisionV1> {
  if (!isPlainRecord(value)) return invalid('Revision must be an object')
  if (value.formatVersion !== 1) return invalid('Unsupported revision format')
  if (typeof value.pluginVersion !== 'string') {
    return invalid('Extension source version is invalid')
  }
  try {
    compareReleaseVersions(value.pluginVersion, '0')
  } catch {
    return invalid('Extension source version is invalid')
  }
  if (!hasJsonSizeAtMost(value, MAX_REVISION_BYTES))
    return invalid('Revision is too large or invalid')
  if (
    !isUuid(value.vaultId) ||
    !isUuid(value.generationId) ||
    !isUuid(value.revisionId) ||
    !isUuid(value.operationId)
  ) {
    return invalid('Revision contains an invalid ID')
  }
  const { settingsSchemaVersion } = value
  if (
    typeof settingsSchemaVersion !== 'number' ||
    !Number.isSafeInteger(settingsSchemaVersion) ||
    settingsSchemaVersion < 1
  ) {
    return invalid('Settings schema version is invalid')
  }
  if (
    !Array.isArray(value.parentRevisionIds) ||
    !value.parentRevisionIds.every(isUuid) ||
    new Set(value.parentRevisionIds).size !== value.parentRevisionIds.length ||
    value.parentRevisionIds.includes(value.revisionId)
  ) {
    return invalid('Revision parents are invalid')
  }
  if (
    !isPlainRecord(value.device) ||
    !isUuid(value.device.id) ||
    typeof value.device.name !== 'string'
  ) {
    return invalid('Revision device is invalid')
  }
  if (value.device.name.length < 1 || value.device.name.length > MAX_DEVICE_NAME_LENGTH) {
    return invalid('Revision device name is invalid')
  }
  if (!isDate(value.createdAt)) return invalid('Revision time is invalid')
  if (!isRevisionReason(value.reason)) {
    return invalid('Revision reason is invalid')
  }
  const { repairedRevisionId } = value
  if (
    repairedRevisionId !== undefined &&
    (!isUuid(repairedRevisionId) || value.reason !== 'repair')
  ) {
    return invalid('Repaired revision reference is invalid')
  }
  if (!isSyncSnapshot(value.snapshot)) return invalid('Revision snapshot is invalid')
  if (!Array.isArray(value.tombstones) || !value.tombstones.every(isTombstone)) {
    return invalid('Revision tombstones are invalid')
  }
  const tombstoneKeys = value.tombstones.map(
    (tombstone) => `${tombstone.entityType}\u0000${tombstone.entityId}`,
  )
  if (new Set(tombstoneKeys).size !== tombstoneKeys.length) {
    return invalid('Revision contains duplicate tombstones')
  }
  if (!Array.isArray(value.assets) || !value.assets.every(isAsset)) {
    return invalid('Revision assets are invalid')
  }
  const { assets } = value
  if (
    new Set(assets.map(({ id }) => id)).size !== assets.length ||
    new Set(assets.map(({ path }) => path)).size !== assets.length
  ) {
    return invalid('Revision contains duplicate assets')
  }
  if (!isHash(value.snapshotHash)) return invalid('Revision snapshot hash is invalid')
  // 校验不能补写默认值，否则旧 revision 的内容哈希和 commit scope 会失配。
  return {
    ok: true,
    value: {
      formatVersion: 1,
      settingsSchemaVersion,
      pluginVersion: value.pluginVersion,
      vaultId: value.vaultId,
      generationId: value.generationId,
      revisionId: value.revisionId,
      parentRevisionIds: value.parentRevisionIds,
      operationId: value.operationId,
      device: {
        id: value.device.id,
        name: value.device.name,
      },
      createdAt: value.createdAt,
      reason: value.reason,
      ...(repairedRevisionId !== undefined ? { repairedRevisionId } : {}),
      snapshot: value.snapshot,
      tombstones: value.tombstones,
      assets,
      snapshotHash: value.snapshotHash,
    },
  }
}
