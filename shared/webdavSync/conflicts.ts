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
  insertOrder?: (
    fallbackOrder: string[],
    target: SyncSnapshotV1,
    source: SyncSnapshotV1,
    sourceId: string,
    insertedId: string,
  ) => void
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
    insertOrder(fallbackOrder, _target, source, sourceId, insertedId) {
      insertAfterSource(
        fallbackOrder,
        source.optional?.wallpapers?.[variant]?.order ?? [],
        sourceId,
        insertedId,
      )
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
    insertOrder(fallbackOrder, target, source, sourceId, insertedId) {
      const sourceLinks = quickLinks(source)
      const sourceGroup = sourceLinks.groups.find((group) => group.itemIds.includes(sourceId))
      if (!sourceGroup) {
        insertAfterSource(fallbackOrder, sourceLinks.rootOrder, sourceId, insertedId)
        return
      }
      const targetGroup = quickLinks(target).groups.find((group) => group.id === sourceGroup.id)
      if (targetGroup) {
        insertAfterSource(targetGroup.itemIds, sourceGroup.itemIds, sourceId, insertedId)
      } else {
        fallbackOrder.push(insertedId)
      }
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
    insertOrder(fallbackOrder, _target, source, sourceId, insertedId) {
      insertAfterSource(fallbackOrder, quickLinks(source).groupOrder, sourceId, insertedId)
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
    insertOrder(fallbackOrder, _target, source, sourceId, insertedId) {
      insertAfterSource(fallbackOrder, searchEngines(source).order, sourceId, insertedId)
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
  for (const conflict of merged.conflicts) {
    const resolution = choices.get(conflict.id)
    if (!resolution) throw new TypeError(`Conflict resolution is missing: ${conflict.id}`)
    if (resolution.choice === 'both') {
      if (!conflict.canKeepBoth) {
        throw new TypeError(`Conflict cannot keep both values: ${conflict.id}`)
      }
      keepBothEntities(snapshot, input.local, input.remote, conflict, resolution.duplicateId)
    } else {
      applyConflictCandidate(
        snapshot,
        resolution.choice === 'local' ? input.local : input.remote,
        conflict,
        resolution.choice === 'local' ? conflict.local : conflict.remote,
      )
    }
  }
  if (choices.size !== merged.conflicts.length) throw new TypeError('Unknown conflict resolution')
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
): void {
  if (
    conflict.kind === 'delete-vs-modify' ||
    conflict.kind === 'simultaneous-create' ||
    /^notes\.items\.[^.]+$/.test(conflict.path)
  ) {
    applyEntity(target, source, conflict, value)
  } else {
    applyPathValue(target, conflict.path, value, value !== undefined)
  }
  if (source.inlineImages) target.inlineImages = { ...target.inlineImages, ...source.inlineImages }
}

function applyEntity(
  target: SyncSnapshotV1,
  source: SyncSnapshotV1,
  conflict: SyncConflict,
  value: JsonValue | undefined,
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
  descriptor.insertOrder?.(destination.order, target, source, id, id)
}

function keepBothEntities(
  target: SyncSnapshotV1,
  local: SyncSnapshotV1,
  remote: SyncSnapshotV1,
  conflict: SyncConflict,
  duplicateId: string,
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
    applyEntity(target, local, conflict, localValue)
  }
  const duplicate = { ...(structuredClone(modified) as JsonObject), id: duplicateId } as EntityValue
  destination.items.push(duplicate)
  const source = duplicateRemote || !localValue ? remote : local
  descriptor.insertOrder?.(destination.order, target, source, originalId, duplicateId)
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

function insertAfterSource(
  target: string[],
  source: readonly string[],
  sourceId: string,
  insertedId: string,
): void {
  const sourceIndex = source.indexOf(sourceId)
  if (sourceIndex < 0) {
    target.push(insertedId)
    return
  }
  if (sourceId !== insertedId) {
    const selfIndex = target.indexOf(sourceId)
    if (selfIndex >= 0) {
      target.splice(selfIndex + 1, 0, insertedId)
      return
    }
  }
  for (let i = sourceIndex - 1; i >= 0; i--) {
    const prevIndex = target.indexOf(source[i]!)
    if (prevIndex >= 0) {
      target.splice(prevIndex + 1, 0, insertedId)
      return
    }
  }
  for (let i = sourceIndex + 1; i < source.length; i++) {
    const nextIndex = target.indexOf(source[i]!)
    if (nextIndex >= 0) {
      target.splice(nextIndex, 0, insertedId)
      return
    }
  }
  target.splice(sourceIndex === 0 ? 0 : target.length, 0, insertedId)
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
