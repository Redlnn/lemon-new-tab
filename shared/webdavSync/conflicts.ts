import { isJsonObject } from '../json.ts'

import { pruneInlineImages } from './apply.ts'
import { mergeSyncSnapshots } from './merge.ts'
import { repairWallpaperGroupOrders } from './snapshotOrder.ts'
import type {
  JsonObject,
  JsonValue,
  SyncConflict,
  SyncConflictResolution,
  SyncSnapshotV1,
  TombstoneV1,
} from './types.ts'
import { validateSyncSnapshot } from './validation.ts'

type EntityValue = { id: string; [key: string]: JsonValue }
type QuickLinks = NonNullable<SyncSnapshotV1['quickLinks']>
type SearchEngines = NonNullable<SyncSnapshotV1['customSearchEngines']>
type Notes = NonNullable<SyncSnapshotV1['notes']>

function quickLinks(snapshot: SyncSnapshotV1): QuickLinks {
  if (!snapshot.quickLinks) throw new TypeError('Quick Link conflict has no data')
  return snapshot.quickLinks
}

function searchEngines(snapshot: SyncSnapshotV1): SearchEngines {
  if (!snapshot.customSearchEngines) throw new TypeError('Search engine conflict has no data')
  return snapshot.customSearchEngines
}

function notes(snapshot: SyncSnapshotV1): Notes {
  if (!snapshot.notes) throw new TypeError('Note conflict has no data')
  return snapshot.notes
}

interface OrderReinsertionSpec {
  target: string[]
  source: readonly string[]
}

interface DeferredOrderInsertion {
  descriptor: ConflictEntityDescriptor
  source: SyncSnapshotV1
  sourceId: string
  insertedId: string
}

export interface ConflictOrderTracker {
  deferred: DeferredOrderInsertion[]
  explicitPaths: Set<string>
}

export function createConflictOrderTracker(): ConflictOrderTracker {
  return { deferred: [], explicitPaths: new Set() }
}

interface ConflictEntityDescriptor {
  kind:
    | 'wallpaper-light'
    | 'wallpaper-dark'
    | 'quick-link'
    | 'quick-link-group'
    | 'custom-search-engine'
    | 'note'
  prefix: string
  readItems: (snapshot: SyncSnapshotV1) => readonly { id: string }[] | undefined
  target: (snapshot: SyncSnapshotV1) => { items: EntityValue[]; order: string[] }
  resolveOrder?: (
    target: SyncSnapshotV1,
    source: SyncSnapshotV1,
    sourceId: string,
  ) => OrderReinsertionSpec & { orderPath?: string }
}

function wallpaperDescriptor(variant: 'light' | 'dark'): ConflictEntityDescriptor {
  return {
    kind: variant === 'light' ? 'wallpaper-light' : 'wallpaper-dark',
    prefix: `optional.wallpapers.${variant}.items.`,
    readItems: (snapshot) => snapshot.optional?.wallpapers?.[variant]?.items,
    target(snapshot) {
      const group = snapshot.optional?.wallpapers?.[variant]
      if (!group) throw new TypeError('Wallpaper conflict has no group')
      return { items: group.items as unknown as EntityValue[], order: group.order }
    },
    resolveOrder(target, source) {
      const group = target.optional?.wallpapers?.[variant]
      if (!group) throw new TypeError('Wallpaper conflict has no group')
      return {
        target: group.order,
        source: source.optional?.wallpapers?.[variant]?.order ?? [],
        orderPath: `optional.wallpapers.${variant}.order`,
      }
    },
  }
}

const CONFLICT_ENTITY_DESCRIPTORS: readonly ConflictEntityDescriptor[] = [
  wallpaperDescriptor('light'),
  wallpaperDescriptor('dark'),
  {
    kind: 'quick-link',
    prefix: 'quickLinks.items.',
    readItems: (snapshot) => snapshot.quickLinks?.items,
    target(snapshot) {
      const links = quickLinks(snapshot)
      return { items: links.items as unknown as EntityValue[], order: links.rootOrder }
    },
    resolveOrder(target, source, sourceId) {
      const targetLinks = quickLinks(target)
      const sourceLinks = quickLinks(source)
      const sourceGroup = sourceLinks.groups.find((group) => group.itemIds.includes(sourceId))
      if (!sourceGroup) {
        return {
          target: targetLinks.rootOrder,
          source: sourceLinks.rootOrder,
          orderPath: 'quickLinks.rootOrder',
        }
      }
      const targetGroup = targetLinks.groups.find((group) => group.id === sourceGroup.id)
      if (targetGroup) {
        return {
          target: targetGroup.itemIds,
          source: sourceGroup.itemIds,
          orderPath: `quickLinks.groups.${targetGroup.id}.itemIds`,
        }
      }
      return { target: targetLinks.rootOrder, source: [] }
    },
  },
  {
    kind: 'quick-link-group',
    prefix: 'quickLinks.groups.',
    readItems: (snapshot) => snapshot.quickLinks?.groups,
    target(snapshot) {
      const links = quickLinks(snapshot)
      return { items: links.groups as unknown as EntityValue[], order: links.groupOrder }
    },
    resolveOrder(target, source) {
      return {
        target: quickLinks(target).groupOrder,
        source: quickLinks(source).groupOrder,
        orderPath: 'quickLinks.groupOrder',
      }
    },
  },
  {
    kind: 'custom-search-engine',
    prefix: 'customSearchEngines.items.',
    readItems: (snapshot) => snapshot.customSearchEngines?.items,
    target(snapshot) {
      const engines = searchEngines(snapshot)
      return { items: engines.items as unknown as EntityValue[], order: engines.order }
    },
    resolveOrder(target, source) {
      return {
        target: searchEngines(target).order,
        source: searchEngines(source).order,
        orderPath: 'customSearchEngines.order',
      }
    },
  },
  {
    kind: 'note',
    prefix: 'notes.items.',
    readItems: (snapshot) => snapshot.notes?.items,
    target: (snapshot) => ({ items: notes(snapshot).items as unknown as EntityValue[], order: [] }),
  },
]

function matchEntityPath(
  path: string,
): { descriptor: ConflictEntityDescriptor; rest: string } | undefined {
  for (const descriptor of CONFLICT_ENTITY_DESCRIPTORS) {
    if (path.startsWith(descriptor.prefix)) {
      return { descriptor, rest: path.slice(descriptor.prefix.length) }
    }
  }
  return undefined
}

function requireEntityMatch(path: string) {
  const matched = matchEntityPath(path)
  if (!matched) throw new TypeError(`Unsupported entity conflict: ${path}`)
  return matched
}

export function resolveSyncConflicts(input: {
  base: SyncSnapshotV1
  local: SyncSnapshotV1
  remote: SyncSnapshotV1
  tombstones?: readonly TombstoneV1[]
  resolutions: readonly SyncConflictResolution[]
}): SyncSnapshotV1 {
  if (
    input.resolutions.some(
      (item) =>
        !item ||
        typeof item.conflictId !== 'string' ||
        !['both', 'local', 'remote'].includes(item.choice) ||
        (item.choice === 'both' && typeof item.duplicateId !== 'string'),
    )
  ) {
    throw new TypeError('Conflict resolution is invalid')
  }
  const merged = mergeSyncSnapshots(input.base, input.local, input.remote, input.tombstones)
  if (merged.conflicts.length === 0) return merged.snapshot
  const choices = new Map(input.resolutions.map((item) => [item.conflictId, item]))
  if (choices.size !== input.resolutions.length)
    throw new TypeError('Conflict resolution is duplicated')
  const snapshot = structuredClone(merged.snapshot)
  const orderTracker = createConflictOrderTracker()
  for (const conflict of merged.conflicts) {
    const resolution = choices.get(conflict.id)
    if (!resolution) throw new TypeError(`Conflict resolution is missing: ${conflict.id}`)
    if (resolution.choice === 'both') {
      if (!conflict.canKeepBoth) {
        throw new TypeError(`Conflict cannot keep both values: ${conflict.id}`)
      }
      keepBothEntities(
        snapshot,
        input.local,
        input.remote,
        conflict,
        resolution.duplicateId,
        orderTracker,
      )
    } else {
      applyConflictCandidate(
        snapshot,
        resolution.choice === 'local' ? input.local : input.remote,
        conflict,
        resolution.choice === 'local' ? conflict.local : conflict.remote,
        orderTracker,
      )
    }
  }
  if (choices.size !== merged.conflicts.length) throw new TypeError('Unknown conflict resolution')
  flushConflictOrders(snapshot, orderTracker)
  repairWallpaperGroupOrders(snapshot)
  pruneInlineImages(snapshot)
  const validation = validateSyncSnapshot(snapshot)
  if (!validation.ok) throw new TypeError(validation.error)
  return validation.value
}

/** 从原始候选快照读取值，不依赖合并过程中不断变化的中间结果。 */
export function readConflictValue(
  snapshot: SyncSnapshotV1,
  conflict: SyncConflict,
): JsonValue | undefined {
  const { path } = conflict
  const matched = matchEntityPath(path)
  if (matched) {
    const { descriptor, rest } = matched
    const wholeEntity = [conflict.base, conflict.local, conflict.remote].some(
      (value) => isJsonObject(value) && rest === value.id,
    )
    const separator = wholeEntity ? -1 : rest.lastIndexOf('.')
    const id = separator < 0 ? rest : rest.slice(0, separator)
    const keys = separator < 0 ? [] : rest.slice(separator + 1).split('.')
    let value: unknown = descriptor.readItems(snapshot)?.find((item) => item.id === id)
    for (const key of keys) value = (value as JsonObject | undefined)?.[key]
    return value as JsonValue | undefined
  }
  if (path.startsWith('quickLinks.location.')) {
    const id = path.slice('quickLinks.location.'.length)
    if (!snapshot.quickLinks?.items.some((item) => item.id === id)) return undefined
    return snapshot.quickLinks.groups.find((group) => group.itemIds.includes(id))?.id ?? 'root'
  }
  let value: unknown = snapshot
  for (const key of path.split('.')) value = (value as JsonObject | undefined)?.[key]
  return value as JsonValue | undefined
}

export function applyConflictCandidate(
  target: SyncSnapshotV1,
  source: SyncSnapshotV1,
  conflict: SyncConflict,
  value = readConflictValue(source, conflict),
  orderTracker?: ConflictOrderTracker,
): void {
  const localTracker = orderTracker ?? createConflictOrderTracker()
  if (
    conflict.kind === 'delete-vs-modify' ||
    conflict.kind === 'simultaneous-create' ||
    /^notes\.items\.[^.]+$/.test(conflict.path)
  ) {
    applyEntity(target, source, conflict, value, localTracker)
  } else {
    if (conflict.kind === 'order') localTracker.explicitPaths.add(conflict.path)
    applyPathValue(target, conflict.path, value, value !== undefined)
  }
  if (source.inlineImages) target.inlineImages = { ...target.inlineImages, ...source.inlineImages }
  if (!orderTracker) flushConflictOrders(target, localTracker)
}

function applyEntity(
  target: SyncSnapshotV1,
  source: SyncSnapshotV1,
  conflict: SyncConflict,
  value: JsonValue | undefined,
  orderTracker: ConflictOrderTracker,
): void {
  const { descriptor, rest: id } = requireEntityMatch(conflict.path)
  const destination = descriptor.target(target)
  removeEntity(destination, target, descriptor, id)
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const entity = structuredClone(value) as EntityValue
  if (descriptor.kind === 'quick-link-group') {
    const sourceGroup = quickLinks(source).groups.find((group) => group.id === id)
    const targetLinks = quickLinks(target)
    const validIds = new Set(targetLinks.items.map((item) => item.id))
    const itemIds = sourceGroup?.itemIds.filter((itemId) => validIds.has(itemId)) ?? []
    if (itemIds.length) {
      const movedIds = new Set(itemIds)
      targetLinks.rootOrder = targetLinks.rootOrder.filter((item) => !movedIds.has(item))
      for (const group of targetLinks.groups) {
        group.itemIds = group.itemIds.filter((item) => !movedIds.has(item))
      }
    }
    entity.itemIds = itemIds
  }
  destination.items.push(entity)
  if (descriptor.resolveOrder) {
    orderTracker.deferred.push({ descriptor, source, sourceId: id, insertedId: id })
  }
}

function keepBothEntities(
  target: SyncSnapshotV1,
  local: SyncSnapshotV1,
  remote: SyncSnapshotV1,
  conflict: SyncConflict,
  duplicateId: string,
  orderTracker: ConflictOrderTracker,
): void {
  if (!duplicateId || duplicateId.length > 128)
    throw new TypeError('Duplicate entity ID is invalid')
  const { descriptor, rest: originalId } = requireEntityMatch(conflict.path)
  const destination = descriptor.target(target)
  if (destination.items.some((item) => item.id === duplicateId)) {
    throw new TypeError('Duplicate entity ID already exists')
  }
  const localValue = conflict.local
  const remoteValue = conflict.remote
  const duplicateRemote = conflict.kind === 'simultaneous-create' || conflict.kind === 'field'
  const modified = duplicateRemote ? remoteValue : (localValue ?? remoteValue)
  if (!modified || typeof modified !== 'object' || Array.isArray(modified)) {
    throw new TypeError('Conflict has no entity to duplicate')
  }
  if (conflict.kind === 'delete-vs-modify') {
    removeEntity(destination, target, descriptor, originalId)
  } else if (conflict.kind === 'field') {
    // 便签字段冲突已聚合为整个实体，保留本机原文并复制远端原文。
    applyEntity(target, local, conflict, localValue, orderTracker)
  }
  const duplicate = { ...(structuredClone(modified) as JsonObject), id: duplicateId } as EntityValue
  destination.items.push(duplicate)
  const source = duplicateRemote || !localValue ? remote : local
  if (descriptor.resolveOrder) {
    orderTracker.deferred.push({
      descriptor,
      source,
      sourceId: originalId,
      insertedId: duplicateId,
    })
  }
}

function removeEntity(
  target: { items: EntityValue[]; order: string[] },
  snapshot: SyncSnapshotV1,
  descriptor: ConflictEntityDescriptor,
  id: string,
): void {
  const index = target.items.findIndex((item) => item.id === id)
  const links =
    descriptor.kind === 'quick-link' || descriptor.kind === 'quick-link-group'
      ? quickLinks(snapshot)
      : undefined
  const removedGroup =
    descriptor.kind === 'quick-link-group'
      ? links?.groups.find((group) => group.id === id)
      : undefined
  if (index >= 0) target.items.splice(index, 1)
  target.order.splice(0, target.order.length, ...target.order.filter((item) => item !== id))
  if (descriptor.kind === 'quick-link') {
    for (const group of links!.groups) {
      group.itemIds = group.itemIds.filter((item) => item !== id)
    }
  } else if (descriptor.kind === 'quick-link-group' && removedGroup) {
    const existingRoot = new Set(links!.rootOrder)
    for (const itemId of removedGroup.itemIds) {
      if (!existingRoot.has(itemId)) {
        existingRoot.add(itemId)
        links!.rootOrder.push(itemId)
      }
    }
  }
}

export function flushConflictOrders(
  snapshot: SyncSnapshotV1,
  tracker: ConflictOrderTracker,
): void {
  if (!tracker.deferred.length) return
  const byTarget = new Map<
    string[],
    { explicit: boolean; entries: { source: readonly string[]; sourceId: string; insertedId: string }[] }
  >()
  for (const item of tracker.deferred) {
    const resolved = item.descriptor.resolveOrder?.(snapshot, item.source, item.sourceId)
    if (!resolved) continue
    let group = byTarget.get(resolved.target)
    if (!group) {
      group = {
        explicit: Boolean(resolved.orderPath && tracker.explicitPaths.has(resolved.orderPath)),
        entries: [],
      }
      byTarget.set(resolved.target, group)
    }
    group.entries.push({
      source: resolved.source,
      sourceId: item.sourceId,
      insertedId: item.insertedId,
    })
  }

  for (const [target, { explicit, entries }] of byTarget) {
    if (!explicit) {
      // 移除合并阶段为未决冲突实体临时补到末尾的占位项，避免相邻冲突互相错锚。
      const pendingIds = new Set(entries.map((entry) => entry.insertedId))
      const cleaned = target.filter((id) => !pendingIds.has(id))
      if (cleaned.length !== target.length) target.splice(0, target.length, ...cleaned)
    }
    const targetPos = new Map(target.map((id, index) => [id, index]))
    const anchorsBySource = new Map<
      readonly string[],
      { prevAnchor: Int32Array; nextAnchor: Int32Array; indexById: Map<string, number> }
    >()
    const getAnchors = (source: readonly string[]) => {
      let cached = anchorsBySource.get(source)
      if (cached) return cached
      const len = source.length
      const prevAnchor = new Int32Array(len)
      const nextAnchor = new Int32Array(len)
      const indexById = new Map<string, number>()
      let last = -1
      for (let i = 0; i < len; i++) {
        const id = source[i]!
        indexById.set(id, i)
        prevAnchor[i] = last
        const pos = targetPos.get(id)
        if (pos !== undefined) last = pos
      }
      let next = -1
      for (let i = len - 1; i >= 0; i--) {
        nextAnchor[i] = next
        const pos = targetPos.get(source[i]!)
        if (pos !== undefined) next = pos
      }
      cached = { prevAnchor, nextAnchor, indexById }
      anchorsBySource.set(source, cached)
      return cached
    }

    const ranked = entries
      .map((entry, order) => {
        const anchors = getAnchors(entry.source)
        return {
          entry,
          anchors,
          sourceIndex: anchors.indexById.get(entry.sourceId) ?? -1,
          order,
        }
      })
      .sort((a, b) => {
        const aMissing = a.sourceIndex < 0 ? 1 : 0
        const bMissing = b.sourceIndex < 0 ? 1 : 0
        return aMissing - bMissing || a.sourceIndex - b.sourceIndex || a.order - b.order
      })

    const buckets = new Map<number, string[]>()
    for (const { entry, anchors, sourceIndex } of ranked) {
      if (targetPos.has(entry.insertedId)) continue
      let slot = target.length
      if (sourceIndex >= 0) {
        const selfIndex =
          entry.sourceId !== entry.insertedId ? targetPos.get(entry.sourceId) : undefined
        if (selfIndex !== undefined) {
          slot = selfIndex + 1
        } else if (anchors.prevAnchor[sourceIndex]! >= 0) {
          slot = anchors.prevAnchor[sourceIndex]! + 1
        } else if (anchors.nextAnchor[sourceIndex]! >= 0) {
          slot = anchors.nextAnchor[sourceIndex]!
        } else if (sourceIndex === 0) {
          slot = 0
        }
      }
      let bucket = buckets.get(slot)
      if (!bucket) {
        bucket = []
        buckets.set(slot, bucket)
      }
      bucket.push(entry.insertedId)
    }

    const rebuilt: string[] = []
    for (let i = 0; i <= target.length; i++) {
      const bucket = buckets.get(i)
      if (bucket) rebuilt.push(...bucket)
      if (i < target.length) rebuilt.push(target[i]!)
    }
    target.splice(0, target.length, ...rebuilt)
  }
}

function applyPathValue(
  snapshot: SyncSnapshotV1,
  path: string,
  value: JsonValue | undefined,
  present: boolean,
): void {
  const matched = matchEntityPath(path)
  if (matched) {
    if (matched.descriptor.kind === 'quick-link-group') {
      applyQuickLinkGroupPath(snapshot, matched.rest, value, present)
      return
    }
    applyEntityField(matched.descriptor.target(snapshot).items, matched.rest, value, present)
    return
  }
  if (path.startsWith('quickLinks.location.')) {
    moveQuickLink(snapshot, path.slice('quickLinks.location.'.length), present ? value : undefined)
    return
  }
  if (path === 'quickLinks.folderViewOrder') {
    if (present && Array.isArray(value))
      quickLinks(snapshot).folderViewOrder = [...value] as string[]
    else delete quickLinks(snapshot).folderViewOrder
    return
  }
  if (path === 'quickLinks.rootOrder' || path === 'quickLinks.groupOrder') {
    const key = path.endsWith('rootOrder') ? 'rootOrder' : 'groupOrder'
    quickLinks(snapshot)[key] = present && Array.isArray(value) ? ([...value] as string[]) : []
    return
  }
  if (path === 'customSearchEngines.order') {
    searchEngines(snapshot).order = present && Array.isArray(value) ? ([...value] as string[]) : []
    return
  }
  const [root, ...keys] = path.split('.')
  if (
    !root ||
    ![
      'settings',
      'ui',
      'optional',
      'scope',
      'quickLinks',
      'customSearchEngines',
      'notes',
      'inlineImages',
    ].includes(root)
  ) {
    throw new TypeError(`Unsupported conflict path: ${path}`)
  }
  applyObjectPath(snapshot as unknown as JsonObject, [root, ...keys], value, present)
}

function applyEntityField(
  items: EntityValue[],
  path: string,
  value: JsonValue | undefined,
  present: boolean,
): void {
  const separator = path.lastIndexOf('.')
  if (separator < 1) throw new TypeError(`Entity field path is invalid: ${path}`)
  const id = path.slice(0, separator)
  const item = items.find((candidate) => candidate.id === id)
  if (!item) throw new TypeError(`Conflict entity is missing: ${id}`)
  applyObjectPath(item, path.slice(separator + 1).split('.'), value, present)
}

function applyQuickLinkGroupPath(
  snapshot: SyncSnapshotV1,
  path: string,
  value: JsonValue | undefined,
  present: boolean,
): void {
  const separator = path.lastIndexOf('.')
  if (separator < 1) throw new TypeError(`Quick Link group path is invalid: ${path}`)
  const id = path.slice(0, separator)
  const key = path.slice(separator + 1)
  const group = quickLinks(snapshot).groups.find((candidate) => candidate.id === id)
  if (!group) throw new TypeError(`Quick Link group is missing: ${id}`)
  if (key === 'itemIds') {
    group.itemIds = present && Array.isArray(value) ? ([...value] as string[]) : []
  } else {
    applyObjectPath(group as unknown as JsonObject, key.split('.'), value, present)
  }
}

function moveQuickLink(snapshot: SyncSnapshotV1, id: string, value: JsonValue | undefined): void {
  const links = quickLinks(snapshot)
  links.rootOrder = links.rootOrder.filter((item) => item !== id)
  for (const group of links.groups) {
    group.itemIds = group.itemIds.filter((item) => item !== id)
  }
  if (typeof value === 'string' && value !== 'root') {
    const group = links.groups.find((candidate) => candidate.id === value)
    if (group) {
      group.itemIds.push(id)
      return
    }
  }
  links.rootOrder.push(id)
}

function applyObjectPath(
  root: JsonObject,
  keys: readonly string[],
  value: JsonValue | undefined,
  present: boolean,
): void {
  let current = root
  for (const key of keys.slice(0, -1)) {
    const child = current[key]
    if (!child || typeof child !== 'object' || Array.isArray(child)) current[key] = {}
    current = current[key] as JsonObject
  }
  const key = keys.at(-1)
  if (!key) throw new TypeError('Conflict path is empty')
  if (present && value !== undefined) current[key] = structuredClone(value)
  else delete current[key]
}
