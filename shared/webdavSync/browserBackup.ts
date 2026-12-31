import { getAppVersion } from '@platform/runtime'
import { finalizeBulkStorageReplace, runBulkStorageReplace } from '@platform/storage'

import { customSearchEngineStorage } from '@/shared/customSearchEngines/storage'
import { createRandomId } from '@/shared/id'
import { withNotesLock } from '@/shared/notes'
import {
  ensureQuickLinksStableIds,
  getQuickLinksStorageValue,
  quickLinksStorage,
  type QuickLink,
  type QuickLinksData,
} from '@/shared/quickLinks/quickLinksStorage'
import { CURRENT_CONFIG_VERSION } from '@/shared/settings/current'
import {
  isMigratableSettings,
  migrateSettingsToCurrent,
} from '@/shared/settings/migrateToCurrent'
import { withSyncWriteLock } from '@/shared/storage/syncWrite'
import { getUiPreferences } from '@/shared/uiPreferences'

import { canonicalJson, fatalUtf8Decoder, isPlainRecord } from '../json.ts'

import { mergeImportedSnapshot, stripSnapshotWallpapers } from './apply.ts'
import {
  captureBrowserSyncSnapshotResult,
  prepareBrowserApply,
  applyPreparedBrowserSnapshot,
} from './browserData.ts'
import { captureSyncSnapshot, deduplicateInlineImages } from './capture.ts'
import { JSON_BACKUP_SCOPE } from './catalog.ts'
import { DEFAULT_SYNC_SCOPE, snapshotCoverage } from './domains.ts'
import { decodeSyncSnapshot } from './snapshotCodec.ts'
import type { SyncScopePreferences, SyncSnapshotV1 } from './types.ts'
import { validateStoredSyncSnapshot } from './validation.ts'
import { requireSupportedSource, type SyncSource } from './version.ts'

const FORMAT_VERSION = 1
const MAX_JSON_BACKUP_BYTES = 25 * 1024 * 1024

export interface ParsedLocalBackup {
  snapshot: SyncSnapshotV1
}

function validateSnapshot(value: unknown): SyncSnapshotV1 {
  const validation = validateStoredSyncSnapshot(value)
  if (!validation.ok) throw new TypeError(validation.error)
  return validation.value
}

export function serializeJsonBackup(snapshot: SyncSnapshotV1, pluginVersion: string): string {
  const cleaned = decodeSyncSnapshot(
    validateSnapshot(snapshot),
    {
      formatVersion: FORMAT_VERSION,
      settingsSchemaVersion: CURRENT_CONFIG_VERSION,
      pluginVersion,
    },
    pluginVersion,
  )
  cleaned.scope.wallpapers = false
  stripSnapshotWallpapers(cleaned)
  return canonicalJson({
    product: 'lemon-new-tab',
    formatVersion: FORMAT_VERSION,
    pluginVersion,
    settingsSchemaVersion: CURRENT_CONFIG_VERSION,
    snapshot: cleaned,
  })
}

function parseSyncSource(record: Record<string, unknown>): SyncSource {
  const { formatVersion, settingsSchemaVersion, pluginVersion } = record
  if (typeof formatVersion !== 'number' || typeof settingsSchemaVersion !== 'number') {
    throw new TypeError('Invalid sync source')
  }
  if (typeof pluginVersion !== 'string') {
    throw new TypeError('Invalid extension version')
  }
  return { formatVersion, settingsSchemaVersion, pluginVersion }
}

export function parseJsonBackup(value: unknown, pluginVersion: string): ParsedLocalBackup {
  if (!isPlainRecord(value)) {
    throw new TypeError('Backup must be an object')
  }
  const source = parseSyncSource(value)
  requireSupportedSource(source, pluginVersion)
  if (value.product !== 'lemon-new-tab' || value.formatVersion !== FORMAT_VERSION) {
    throw new TypeError('Backup format is unsupported')
  }
  return {
    snapshot: decodeSyncSnapshot(validateSnapshot(value.snapshot), source, pluginVersion),
  }
}

interface PreparedBrowserImport extends ParsedLocalBackup {
  scope: SyncScopePreferences
  legacyIcons?: LegacyLocalIcons
}

interface LegacyLocalIcons {
  quickLinks: Record<string, { favicon: string; url: string }>
  searchEngines: Record<string, { icon: string; url: string }>
}

export async function createBrowserJsonBackup() {
  const capture = await captureBrowserSyncSnapshotResult({ ...JSON_BACKUP_SCOPE })
  return {
    json: serializeJsonBackup(capture.snapshot, getAppVersion()),
    omissions: capture.resourceOmissions,
  }
}

export async function prepareBrowserImport(file: Blob): Promise<PreparedBrowserImport> {
  if (file.size > MAX_JSON_BACKUP_BYTES) throw new TypeError('JSON backup is too large')
  let value: unknown
  try {
    value = JSON.parse(fatalUtf8Decoder.decode(await file.arrayBuffer())) as unknown
  } catch {
    throw new TypeError('JSON backup is invalid')
  }
  if (isPlainRecord(value) && value.product === 'lemon-new-tab') {
    const parsed = parseJsonBackup(value, getAppVersion())
    return {
      ...parsed,
      scope: { ...snapshotCoverage(parsed.snapshot), wallpapers: false },
    }
  }
  return prepareLegacyImport(value)
}

export async function applyPreparedBrowserImport(
  input: PreparedBrowserImport,
  merge = false,
): Promise<void> {
  return withNotesLock(() =>
    withSyncWriteLock(async () => {
      const localBefore = merge
        ? (await captureBrowserSyncSnapshotResult(input.scope, undefined, true)).snapshot
        : undefined
      const snapshot = localBefore
        ? mergeImportedSnapshot(localBefore, input.snapshot)
        : input.snapshot
      await runBulkStorageReplace(async () => {
        await applyPreparedBrowserSnapshot(
          await prepareBrowserApply(
            createRandomId(),
            createRandomId(),
            snapshot,
            input.scope,
            undefined,
            'import',
          ),
          undefined,
          localBefore,
          async () => {
            try {
              if (input.legacyIcons) await restoreLegacyIcons(input.legacyIcons)
            } finally {
              // 无论旧版图标恢复是否成功，主导入数据已落盘；先推进 epoch 并广播其他标签页重载，再由调用方清理恢复日志。
              await finalizeBulkStorageReplace()
            }
          },
        )
      })
    }),
  )
}

async function prepareLegacyImport(value: unknown): Promise<PreparedBrowserImport> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('Legacy backup must be an object')
  }
  const record = value as Record<string, unknown>
  const quickLinksValue =
    record.quickLinks ?? record.bookmark ?? record.bookmarks ?? record.shortcuts
  const hasKnownField =
    record.settings !== undefined ||
    quickLinksValue !== undefined ||
    record.customSearchEngines !== undefined
  if (!hasKnownField) throw new TypeError('Backup format is unsupported')

  let importedSettings: unknown
  if (record.settings !== undefined) {
    if (!isMigratableSettings(record.settings))
      throw new TypeError('Legacy settings version is invalid')
    importedSettings = migrateSettingsToCurrent(record.settings)
  }
  let importedLinks: QuickLinksData | undefined
  if (quickLinksValue !== undefined) {
    if (!isQuickLinksData(quickLinksValue)) throw new TypeError('Legacy Quick Links are invalid')
    importedLinks = ensureQuickLinksStableIds(structuredClone(quickLinksValue)).value
  }
  const importedEngines = record.customSearchEngines
  if (importedEngines !== undefined && !isCustomSearchEngines(importedEngines))
    throw new TypeError('Legacy custom search engines are invalid')

  const needsSettings = record.settings === undefined
  const needsLinks = importedLinks === undefined
  const [current, customSearchEngines, ui] = await Promise.all([
    needsSettings || needsLinks
      ? captureBrowserSyncSnapshotResult({
          ...DEFAULT_SYNC_SCOPE,
          settings: needsSettings,
          quickLinks: needsLinks,
          notes: false,
          customSearchEngines: false,
          uiPreferences: false,
        }).then((result) => result.snapshot)
      : undefined,
    importedEngines === undefined
      ? customSearchEngineStorage.getValue()
      : structuredClone(importedEngines),
    getUiPreferences(),
  ])
  const quickLinks = importedLinks ?? materializeLegacyQuickLinks(current?.quickLinks)
  const snapshot = captureSyncSnapshot({
    settings: needsSettings ? current?.settings : importedSettings,
    quickLinks,
    customSearchEngines,
    ui: {
      language: ui.language || 'en',
      colorMode: ui.colorMode || 'auto',
    },
    scope: { ...DEFAULT_SYNC_SCOPE, userIcons: false },
  })
  await deduplicateInlineImages(snapshot)
  return {
    snapshot,
    scope: { ...DEFAULT_SYNC_SCOPE, userIcons: false },
    legacyIcons: collectLegacyIcons(quickLinks, customSearchEngines),
  }
}

function collectLegacyIcons(
  quickLinks: QuickLinksData,
  searchEngines: { items: Array<{ id: string; icon?: string; url: string }> },
): LegacyLocalIcons {
  const items = quickLinks.groups?.length
    ? quickLinks.groups.flatMap((group) => group.items)
    : quickLinks.items
  return {
    quickLinks: Object.fromEntries(
      items.flatMap((item) =>
        item.id && item.favicon ? [[item.id, { favicon: item.favicon, url: item.url }]] : [],
      ),
    ),
    searchEngines: Object.fromEntries(
      searchEngines.items.flatMap((item) =>
        item.icon ? [[item.id, { icon: item.icon, url: item.url }]] : [],
      ),
    ),
  }
}

async function restoreLegacyIcons(icons: LegacyLocalIcons): Promise<void> {
  const [quickLinks, searchEngines] = await Promise.all([
    getQuickLinksStorageValue(true),
    customSearchEngineStorage.getValue(),
  ])
  let quickLinksChanged = false
  const restoreQuickLink = (item: QuickLink) => {
    const icon = item.id ? icons.quickLinks[item.id] : undefined
    if (!icon || icon.url !== item.url || item.favicon === icon.favicon) return item
    quickLinksChanged = true
    const restored = { ...item, favicon: icon.favicon }
    delete restored.faviconSource
    return restored
  }
  const restoredQuickLinks = {
    ...quickLinks,
    items: quickLinks.items.map(restoreQuickLink),
    groups: quickLinks.groups?.map((group) => ({
      ...group,
      items: group.items.map(restoreQuickLink),
    })),
  }
  let searchEnginesChanged = false
  const restoredSearchEngines = {
    items: searchEngines.items.map((item) => {
      const icon = icons.searchEngines[item.id]
      if (!icon || icon.url !== item.url || item.icon === icon.icon) return item
      searchEnginesChanged = true
      return { ...item, icon: icon.icon }
    }),
  }
  await Promise.all([
    quickLinksChanged ? quickLinksStorage.raw.setValue(restoredQuickLinks) : undefined,
    searchEnginesChanged
      ? customSearchEngineStorage.raw.setValue(restoredSearchEngines)
      : undefined,
  ])
}

function materializeLegacyQuickLinks(
  quickLinks: SyncSnapshotV1['quickLinks'] = {
    items: [],
    rootOrder: [],
    groups: [],
    groupOrder: [],
  },
): QuickLinksData {
  const items = new Map(quickLinks.items.map((item) => [item.id, { ...item }]))
  return quickLinks.groups.length
    ? {
        items: quickLinks.items.map((item) => ({ ...item })),
        ...(quickLinks.folderViewOrder ? { folderViewOrder: [...quickLinks.folderViewOrder] } : {}),
        groups: quickLinks.groupOrder.map((id) => {
          const group = quickLinks.groups.find((item) => item.id === id)!
          return {
            id: group.id,
            name: group.name,
            items: group.itemIds.map((itemId) => items.get(itemId)!),
          }
        }),
      }
    : {
        items: quickLinks.rootOrder.map((id) => items.get(id)!),
        groups: [],
      }
}

function isQuickLinkRecord(item: unknown): boolean {
  return isPlainRecord(item) && typeof item.url === 'string' && typeof item.title === 'string'
}

function isQuickLinksData(value: unknown): value is QuickLinksData {
  if (!isPlainRecord(value) || !Array.isArray(value.items)) return false
  const itemsValid = value.items.every(isQuickLinkRecord)
  const groupsValid =
    value.groups === undefined ||
    (Array.isArray(value.groups) &&
      value.groups.every(
        (group) =>
          isPlainRecord(group) &&
          typeof group.id === 'string' &&
          typeof group.name === 'string' &&
          Array.isArray(group.items) &&
          group.items.every(isQuickLinkRecord),
      ))
  return itemsValid && groupsValid
}

function isCustomSearchEngines(
  value: unknown,
): value is { items: Array<{ id: string; name: string; url: string; icon?: string }> } {
  return (
    isPlainRecord(value) &&
    Array.isArray(value.items) &&
    value.items.every(
      (item) =>
        isPlainRecord(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.url === 'string' &&
        (item.icon === undefined || typeof item.icon === 'string'),
    )
  )
}
