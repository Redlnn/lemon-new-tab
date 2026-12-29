import { canonicalize, isJsonObject, jsonEquals, stringArraysEqual } from '../json.ts'
import { folderKey, linkKey, topSitesFolderKey } from '../quickLinks/folderViewOrder.ts'
import { enforceSettingsInvariants } from '../settings/projection.ts'

import { pruneInlineImages } from './apply.ts'
import { SYNC_ENTITIES } from './domains.ts'
import { pruneExpiredTombstones } from './lifecycle.ts'
import {
  completeSyncSettings,
  mergeProjectedSettings,
  pickSyncSettings,
} from './settingsWhitelist.ts'
import { cleanOrder, normalizeSnapshotOrder } from './snapshotOrder.ts'
import type {
  JsonObject,
  JsonValue,
  SyncConflict,
  SyncConflictKind,
  SyncCustomSearchEngineV1,
  SyncQuickLinkGroupV1,
  SyncQuickLinkV1,
  SyncNoteV1,
  SyncSnapshotV1,
  SyncWallpapersV1,
  ThreeWayMergeResult,
  TombstoneV1,
} from './types.ts'

function addConflict(
  conflicts: SyncConflict[],
  category: SyncConflict['category'],
  kind: SyncConflictKind,
  path: string,
  base: JsonValue | undefined,
  local: JsonValue | undefined,
  remote: JsonValue | undefined,
  canKeepBoth = false,
) {
  conflicts.push({
    id: `${category}:${path}:${kind}`,
    category,
    kind,
    path,
    base,
    local,
    remote,
    canKeepBoth,
  })
}

function mergeJson(
  category: SyncConflict['category'],
  path: string,
  base: JsonValue | undefined,
  local: JsonValue | undefined,
  remote: JsonValue | undefined,
  conflicts: SyncConflict[],
): JsonValue | undefined {
  if (jsonEquals(local, remote)) return local
  if (jsonEquals(local, base)) return remote
  if (jsonEquals(remote, base)) return local

  if ((isJsonObject(base) || base === undefined) && isJsonObject(local) && isJsonObject(remote)) {
    const result: JsonObject = {}
    const keys = new Set([
      ...(isJsonObject(base) ? Object.keys(base) : []),
      ...Object.keys(local),
      ...Object.keys(remote),
    ])
    for (const key of [...keys].sort()) {
      const merged = mergeJson(
        category,
        path ? `${path}.${key}` : key,
        isJsonObject(base) && Object.hasOwn(base, key) ? base[key] : undefined,
        Object.hasOwn(local, key) ? local[key] : undefined,
        Object.hasOwn(remote, key) ? remote[key] : undefined,
        conflicts,
      )
      if (merged !== undefined) result[key] = merged
    }
    return result
  }

  addConflict(conflicts, category, 'field', path, base, local, remote)
  return local
}

type Entity = { id: string }

function toEntityMap<T extends Entity>(items: readonly T[]): Map<string, T> {
  return new Map(items.map((item) => [item.id, item]))
}

function mergeEntities<T extends Entity>(
  category: SyncConflict['category'],
  path: string,
  baseItems: readonly T[],
  localItems: readonly T[],
  remoteItems: readonly T[],
  conflicts: SyncConflict[],
  canKeepBoth = true,
): T[] {
  const base = toEntityMap(baseItems)
  const local = toEntityMap(localItems)
  const remote = toEntityMap(remoteItems)
  const ids = new Set([...base.keys(), ...local.keys(), ...remote.keys()])
  const result: T[] = []

  for (const id of [...ids].sort()) {
    const baseItem = base.get(id)
    const localItem = local.get(id)
    const remoteItem = remote.get(id)
    const itemPath = `${path}.${id}`

    if (!baseItem) {
      if (localItem && remoteItem) {
        if (!jsonEquals(localItem, remoteItem)) {
          addConflict(
            conflicts,
            category,
            'simultaneous-create',
            itemPath,
            undefined,
            canonicalize(localItem),
            canonicalize(remoteItem),
            canKeepBoth,
          )
        }
        result.push(localItem)
      } else if (localItem) result.push(localItem)
      else if (remoteItem) result.push(remoteItem)
      continue
    }

    if (!localItem || !remoteItem) {
      const survivor = localItem ?? remoteItem
      if (survivor && !jsonEquals(baseItem, survivor)) {
        addConflict(
          conflicts,
          category,
          'delete-vs-modify',
          itemPath,
          canonicalize(baseItem),
          canonicalOrUndefined(localItem),
          canonicalOrUndefined(remoteItem),
          canKeepBoth,
        )
        result.push(survivor)
      }
      continue
    }

    const merged = mergeJson(
      category,
      itemPath,
      canonicalize(baseItem),
      canonicalize(localItem),
      canonicalize(remoteItem),
      conflicts,
    )
    if (merged !== undefined) result.push(merged as T)
  }

  return result
}

function mergeOrder(
  category: SyncConflict['category'],
  path: string,
  base: readonly string[],
  local: readonly string[],
  remote: readonly string[],
  validIds: ReadonlySet<string>,
  conflicts: SyncConflict[],
): string[] {
  const baseOrder = cleanOrder(base, validIds)
  const localOrder = cleanOrder(local, validIds)
  const remoteOrder = cleanOrder(remote, validIds)
  if (stringArraysEqual(localOrder, remoteOrder)) return localOrder
  if (stringArraysEqual(localOrder, baseOrder)) return remoteOrder
  if (stringArraysEqual(remoteOrder, baseOrder)) return localOrder

  addConflict(conflicts, category, 'order', path, baseOrder, localOrder, remoteOrder)
  return localOrder
}

function mergeQuickLinks(
  base: NonNullable<SyncSnapshotV1['quickLinks']>,
  local: NonNullable<SyncSnapshotV1['quickLinks']>,
  remote: NonNullable<SyncSnapshotV1['quickLinks']>,
  conflicts: SyncConflict[],
): NonNullable<SyncSnapshotV1['quickLinks']> {
  const items = mergeEntities<SyncQuickLinkV1>(
    'quick-links',
    'quickLinks.items',
    base.items,
    local.items,
    remote.items,
    conflicts,
  )
  const itemIds = new Set(items.map((item) => item.id))
  type GroupMetadata = Pick<SyncQuickLinkGroupV1, 'id' | 'name'>
  const groups = mergeEntities<GroupMetadata>(
    'quick-links',
    'quickLinks.groups',
    base.groups.map(({ id, name }) => ({ id, name })),
    local.groups.map(({ id, name }) => ({ id, name })),
    remote.groups.map(({ id, name }) => ({ id, name })),
    conflicts,
    false,
  )
  const groupIds = new Set(groups.map((group) => group.id))
  const indexLinks = (value: NonNullable<SyncSnapshotV1['quickLinks']>) => {
    const locations = new Map(value.rootOrder.map((id) => [id, 'root']))
    const groupOrders = new Map<string, readonly string[]>([['root', value.rootOrder]])
    for (const group of value.groups) {
      if (!groupOrders.has(group.id)) groupOrders.set(group.id, group.itemIds)
      for (const id of group.itemIds) locations.set(id, group.id)
    }
    return { locations, groupOrders }
  }
  const baseIndex = indexLinks(base)
  const localIndex = indexLinks(local)
  const remoteIndex = indexLinks(remote)
  const idsByLocation = new Map<string, Set<string>>()
  for (const id of itemIds) {
    const mergedLocation = mergeJson(
      'quick-links',
      `quickLinks.location.${id}`,
      baseIndex.locations.get(id),
      localIndex.locations.get(id),
      remoteIndex.locations.get(id),
      conflicts,
    )
    const location =
      typeof mergedLocation === 'string' && groupIds.has(mergedLocation) ? mergedLocation : 'root'
    let ids = idsByLocation.get(location)
    if (!ids) {
      ids = new Set()
      idsByLocation.set(location, ids)
    }
    ids.add(id)
  }
  const emptyIds: ReadonlySet<string> = new Set()
  const rootOrder = mergeOrder(
    'quick-links',
    'quickLinks.rootOrder',
    base.rootOrder,
    local.rootOrder,
    remote.rootOrder,
    idsByLocation.get('root') ?? emptyIds,
    conflicts,
  )
  const mergedGroups: SyncQuickLinkGroupV1[] = groups.map((group) => {
    return {
      ...group,
      itemIds: mergeOrder(
        'quick-links',
        `quickLinks.groups.${group.id}.itemIds`,
        baseIndex.groupOrders.get(group.id) ?? [],
        localIndex.groupOrders.get(group.id) ?? [],
        remoteIndex.groupOrders.get(group.id) ?? [],
        idsByLocation.get(group.id) ?? emptyIds,
        conflicts,
      ),
    }
  })
  return {
    items,
    rootOrder,
    groups: mergedGroups,
    ...(groups.length && (local.folderViewOrder || remote.folderViewOrder)
      ? {
          folderViewOrder: mergeOrder(
            'quick-links',
            'quickLinks.folderViewOrder',
            base.folderViewOrder ?? [],
            local.folderViewOrder ?? base.folderViewOrder ?? [],
            remote.folderViewOrder ?? base.folderViewOrder ?? [],
            new Set(
              [...(idsByLocation.get('default') ?? []), ...rootOrder].map(linkKey).concat(
                groups.filter((g) => g.id !== 'default').map((g) => folderKey(g.id)),
                topSitesFolderKey,
              ),
            ),
            conflicts,
          ),
        }
      : {}),
    groupOrder: mergeOrder(
      'quick-links',
      'quickLinks.groupOrder',
      base.groupOrder,
      local.groupOrder,
      remote.groupOrder,
      groupIds,
      conflicts,
    ),
  }
}

function mergeSearchEngines(
  base: NonNullable<SyncSnapshotV1['customSearchEngines']>,
  local: NonNullable<SyncSnapshotV1['customSearchEngines']>,
  remote: NonNullable<SyncSnapshotV1['customSearchEngines']>,
  conflicts: SyncConflict[],
): NonNullable<SyncSnapshotV1['customSearchEngines']> {
  const items = mergeEntities<SyncCustomSearchEngineV1>(
    'search-engines',
    'customSearchEngines.items',
    base.items,
    local.items,
    remote.items,
    conflicts,
  )
  return {
    items,
    order: mergeOrder(
      'search-engines',
      'customSearchEngines.order',
      base.order,
      local.order,
      remote.order,
      new Set(items.map((item) => item.id)),
      conflicts,
    ),
  }
}

function mergeNotes(
  base: NonNullable<SyncSnapshotV1['notes']>,
  local: NonNullable<SyncSnapshotV1['notes']>,
  remote: NonNullable<SyncSnapshotV1['notes']>,
  conflicts: SyncConflict[],
): NonNullable<SyncSnapshotV1['notes']> {
  const baseById = toEntityMap(base.items)
  const localById = toEntityMap(local.items)
  const remoteById = toEntityMap(remote.items)
  const normalizeMetadata = (items: readonly SyncNoteV1[]) =>
    items.map((item) => {
      const original = baseById.get(item.id)
      return original
        ? { ...item, createdAt: original.createdAt, updatedAt: original.updatedAt }
        : item
    })
  const conflictOffset = conflicts.length
  const items = mergeEntities<SyncNoteV1>(
    'notes',
    'notes.items',
    base.items,
    normalizeMetadata(local.items),
    normalizeMetadata(remote.items),
    conflicts,
  )
  // 字段冲突按便签合并；实体级的删除/修改与同时创建冲突保留原始语义。
  const noteConflicts = new Map<string, SyncConflict>()
  for (const conflict of conflicts.splice(conflictOffset)) {
    const id = conflict.path.slice('notes.items.'.length).split('.')[0]!
    noteConflicts.set(id, conflict)
  }
  for (const [id, conflict] of noteConflicts) {
    addConflict(
      conflicts,
      'notes',
      conflict.kind,
      `notes.items.${id}`,
      canonicalOrUndefined(baseById.get(id)),
      canonicalOrUndefined(localById.get(id)),
      canonicalOrUndefined(remoteById.get(id)),
      true,
    )
  }
  return {
    items: items.map((item) => {
      const timestamps = [baseById.get(item.id), localById.get(item.id), remoteById.get(item.id)]
        .filter((value): value is SyncNoteV1 => Boolean(value))
        .map((value) => value.updatedAt)
      return { ...item, updatedAt: timestamps.sort().at(-1) ?? item.updatedAt }
    }),
  }
}

function mergeOptional(
  base: SyncSnapshotV1['optional'],
  local: SyncSnapshotV1['optional'],
  remote: SyncSnapshotV1['optional'],
  conflicts: SyncConflict[],
): SyncSnapshotV1['optional'] {
  const result: NonNullable<SyncSnapshotV1['optional']> = {}
  if (local?.blockedTopSites && remote?.blockedTopSites) {
    const baseUrls = new Set(base?.blockedTopSites?.urls ?? [])
    const localUrls = new Set(local.blockedTopSites.urls)
    const remoteUrls = new Set(remote.blockedTopSites.urls)
    const urls = new Set<string>()
    for (const url of new Set([...baseUrls, ...localUrls, ...remoteUrls])) {
      const inBase = baseUrls.has(url)
      const inLocal = localUrls.has(url)
      const inRemote = remoteUrls.has(url)
      if (inLocal === inRemote ? inLocal : inLocal === inBase ? inRemote : inLocal) urls.add(url)
    }
    result.blockedTopSites = { urls: [...urls].sort() }
  } else {
    result.blockedTopSites = local?.blockedTopSites ?? remote?.blockedTopSites
  }

  if (local?.wallpapers && remote?.wallpapers) {
    const wallpapers: NonNullable<SyncSnapshotV1['optional']>['wallpapers'] = {}
    for (const variant of ['light', 'dark'] as const) {
      const empty = { items: [], order: [], fixedId: '' }
      const before = base?.wallpapers?.[variant] ?? empty
      const ours = local.wallpapers[variant] ?? empty
      const theirs = remote.wallpapers[variant] ?? empty
      const path = `optional.wallpapers.${variant}`
      const items = mergeEntities(
        'wallpaper',
        `${path}.items`,
        before.items,
        ours.items,
        theirs.items,
        conflicts,
      )
      const validIds = new Set(items.map((item) => item.id))
      const oursOrderSet = new Set(ours.order)
      const theirsOrderSet = new Set(theirs.order)
      const sharedIds = new Set(
        before.order.filter(
          (id) => validIds.has(id) && oursOrderSet.has(id) && theirsOrderSet.has(id),
        ),
      )
      const order = mergeOrder(
        'wallpaper',
        `${path}.order`,
        before.order,
        ours.order,
        theirs.order,
        sharedIds,
        conflicts,
      )
      const fixedId = before.fixedId
        ? (mergeJson(
            'wallpaper',
            `${path}.fixedId`,
            before.fixedId,
            ours.fixedId,
            theirs.fixedId,
            conflicts,
          ) as string)
        : ours.fixedId || theirs.fixedId
      // 新增项保留在所属列表的相邻项旁，不能因三方合并被统一挪到末尾。
      const mergedOrder = [...order]
      const mergedSet = new Set(mergedOrder)
      for (const sequence of [ours.order, theirs.order]) {
        for (let index = 0; index < sequence.length; index += 1) {
          const id = sequence[index]!
          if (!validIds.has(id) || mergedSet.has(id)) continue
          let next: string | undefined
          for (let cursor = index + 1; cursor < sequence.length; cursor += 1) {
            if (mergedSet.has(sequence[cursor]!)) {
              next = sequence[cursor]
              break
            }
          }
          mergedOrder.splice(next ? mergedOrder.indexOf(next) : mergedOrder.length, 0, id)
          mergedSet.add(id)
        }
      }
      wallpapers[variant] = {
        items,
        order: mergedOrder,
        fixedId: validIds.has(fixedId) ? fixedId : (items[0]?.id ?? ''),
      }
    }
    const mergedRotation = mergeJson(
      'wallpaper',
      'optional.wallpapers.rotation',
      canonicalize(base?.wallpapers?.rotation ?? { enabled: false, order: 'random' }),
      canonicalize(local.wallpapers.rotation ?? { enabled: false, order: 'random' }),
      canonicalize(remote.wallpapers.rotation ?? { enabled: false, order: 'random' }),
      conflicts,
    )
    wallpapers.rotation = normalizeWallpaperRotation(mergedRotation)
    result.wallpapers = wallpapers
  } else {
    result.wallpapers = local?.wallpapers ?? remote?.wallpapers
  }

  const onlineWallpaperUrl = mergeJson(
    'settings',
    'optional.onlineWallpaperUrl',
    base?.onlineWallpaperUrl,
    local?.onlineWallpaperUrl,
    remote?.onlineWallpaperUrl,
    conflicts,
  )
  if (typeof onlineWallpaperUrl === 'string') {
    result.onlineWallpaperUrl = onlineWallpaperUrl
  }

  return result.blockedTopSites || result.wallpapers || result.onlineWallpaperUrl !== undefined
    ? result
    : undefined
}

function normalizeWallpaperRotation(
  value: JsonValue | undefined,
): NonNullable<SyncWallpapersV1['rotation']> {
  return {
    enabled: isJsonObject(value) && typeof value.enabled === 'boolean' ? value.enabled : false,
    order:
      isJsonObject(value) && (value.order === 'random' || value.order === 'ordered')
        ? value.order
        : 'random',
  }
}

function canonicalOrUndefined(value: object | undefined): JsonValue | undefined {
  return value ? canonicalize(value) : undefined
}

function mergedStatus(
  snapshot: SyncSnapshotV1,
  local: SyncSnapshotV1,
  remote: SyncSnapshotV1,
): ThreeWayMergeResult['status'] {
  const matchesLocal = jsonEquals(snapshot, local)
  const matchesRemote = jsonEquals(snapshot, remote)
  if (matchesLocal) return matchesRemote ? 'unchanged' : 'use-local'
  return matchesRemote ? 'use-remote' : 'merged'
}

export function mergeSyncSnapshots(
  base: SyncSnapshotV1,
  local: SyncSnapshotV1,
  remote: SyncSnapshotV1,
  tombstones: readonly TombstoneV1[] = [],
): ThreeWayMergeResult {
  base = normalizeSnapshotOrder(base)
  local = normalizeSnapshotOrder(local)
  remote = normalizeSnapshotOrder(remote)
  const conflicts: SyncConflict[] = []
  const hasSettings = Boolean(base.settings || local.settings || remote.settings)
  let settings: JsonValue | undefined
  if (hasSettings) {
    const baseSettings = pickSyncSettings(base.settings ?? {})
    const completeBase = completeSyncSettings(base.settings ?? {})
    const localSettings = mergeProjectedSettings(
      structuredClone(completeBase),
      pickSyncSettings(local.settings ?? {}),
    )
    const remoteSettings = mergeProjectedSettings(
      completeBase,
      pickSyncSettings(remote.settings ?? {}),
    )
    settings = mergeJson(
      'settings',
      'settings',
      baseSettings,
      localSettings,
      remoteSettings,
      conflicts,
    )
    if (isJsonObject(settings)) enforceSettingsInvariants(settings)
  }
  const ui = mergeJson('ui', 'ui', base.ui, local.ui, remote.ui, conflicts)
  const scope = { ...local.scope }
  const quickLinks =
    local.quickLinks && remote.quickLinks
      ? mergeQuickLinks(
          base.quickLinks ?? { items: [], rootOrder: [], groups: [], groupOrder: [] },
          local.quickLinks,
          remote.quickLinks,
          conflicts,
        )
      : mergeJson(
          'quick-links',
          'quickLinks',
          canonicalOrUndefined(base.quickLinks),
          canonicalOrUndefined(local.quickLinks),
          canonicalOrUndefined(remote.quickLinks),
          conflicts,
        )
  const searchEngines =
    local.customSearchEngines && remote.customSearchEngines
      ? mergeSearchEngines(
          base.customSearchEngines ?? { items: [], order: [] },
          local.customSearchEngines,
          remote.customSearchEngines,
          conflicts,
        )
      : mergeJson(
          'search-engines',
          'customSearchEngines',
          canonicalOrUndefined(base.customSearchEngines),
          canonicalOrUndefined(local.customSearchEngines),
          canonicalOrUndefined(remote.customSearchEngines),
          conflicts,
        )
  const notes =
    local.notes && remote.notes
      ? mergeNotes(base.notes ?? { items: [] }, local.notes, remote.notes, conflicts)
      : mergeJson(
          'notes',
          'notes',
          canonicalOrUndefined(base.notes),
          canonicalOrUndefined(local.notes),
          canonicalOrUndefined(remote.notes),
          conflicts,
        )
  let snapshot: SyncSnapshotV1 = {
    scope,
    optional: mergeOptional(base.optional, local.optional, remote.optional, conflicts),
  }
  if (settings !== undefined) snapshot.settings = settings as JsonObject
  if (quickLinks !== undefined) snapshot.quickLinks = quickLinks as SyncSnapshotV1['quickLinks']
  if (searchEngines !== undefined) {
    snapshot.customSearchEngines = searchEngines as SyncSnapshotV1['customSearchEngines']
  }
  if (notes !== undefined) snapshot.notes = notes as SyncSnapshotV1['notes']
  if (ui !== undefined) snapshot.ui = ui as SyncSnapshotV1['ui']
  // 没有实体基线时，无法判断本机副本是否在删除前修改过，必须显式选择。
  const deleted = new Set(
    pruneExpiredTombstones(tombstones).map((item) => `${item.entityType}\0${item.entityId}`),
  )
  if (deleted.size)
    for (const entity of SYNC_ENTITIES) {
      // 未携带类别表示不共享；显式空集合才表达实体删除。
      if (!entity.items(remote)) continue
      const known = new Set(
        [...(entity.items(base) ?? []), ...(entity.items(remote) ?? [])].map((item) => item.id),
      )
      for (const item of entity.items(local) ?? []) {
        if (!known.has(item.id) && deleted.has(`${entity.type}\0${item.id}`))
          addConflict(
            conflicts,
            entity.category,
            'delete-vs-modify',
            `${entity.path}.${item.id}`,
            undefined,
            canonicalize(item),
            undefined,
            entity.canKeepBoth,
          )
      }
    }
  pruneInlineImages(snapshot, base, local, remote)
  if (!snapshot.optional) delete snapshot.optional
  snapshot = normalizeSnapshotOrder(snapshot)
  return {
    status: conflicts.length ? 'conflict' : mergedStatus(snapshot, local, remote),
    snapshot,
    conflicts,
  }
}
