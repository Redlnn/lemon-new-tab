import type { QuickLink, QuickLinksData } from '@/shared/quickLinks/quickLinksStorage'

import { createRandomId } from '../id.ts'
import { jsonEquals } from '../json.ts'

import { pickSyncSettings, mergeSyncSettingValues } from './settingsWhitelist.ts'
import { normalizeSnapshotOrder, normalizeSyncQuickLinks } from './snapshotOrder.ts'
import type {
  SyncCustomSearchEngineDataV1,
  SyncCustomSearchEngineV1,
  SyncQuickLinkV1,
  SyncQuickLinksDataV1,
  SyncNotesDataV1,
  SyncScopePreferences,
  SyncSnapshotV1,
} from './types.ts'

function appendMissing(
  order: readonly string[],
  fallback: readonly string[],
  excluded: ReadonlySet<string>,
) {
  return [...order, ...fallback.filter((id) => !excluded.has(id))]
}

function mergeEntities<T extends { id: string }>(
  current: readonly T[],
  incoming: readonly T[],
): T[] {
  const incomingIds = new Set(incoming.map((item) => item.id))
  return [
    ...structuredClone(incoming),
    ...structuredClone(current.filter((item) => !incomingIds.has(item.id))),
  ]
}

function emptyQuickLinks(): SyncQuickLinksDataV1 {
  return { items: [], rootOrder: [], groups: [], groupOrder: [] }
}

function emptySearchEngines(): SyncCustomSearchEngineDataV1 {
  return { items: [], order: [] }
}

function mergeQuickLinkImport(
  current = emptyQuickLinks(),
  incoming = emptyQuickLinks(),
): SyncQuickLinksDataV1 {
  const incomingItemIds = new Set(incoming.items.map((item) => item.id))
  const currentGroups = new Map(current.groups.map((group) => [group.id, group]))
  const incomingGroupIds = new Set(incoming.groups.map((group) => group.id))
  const groups = incoming.groups.map((group) => ({
    ...structuredClone(group),
    itemIds: appendMissing(
      group.itemIds,
      currentGroups.get(group.id)?.itemIds ?? [],
      incomingItemIds,
    ),
  }))
  groups.push(
    ...current.groups
      .filter((group) => !incomingGroupIds.has(group.id))
      .map((group) => ({
        ...structuredClone(group),
        itemIds: group.itemIds.filter((id) => !incomingItemIds.has(id)),
      })),
  )
  return {
    items: mergeEntities<SyncQuickLinkV1>(current.items, incoming.items),
    rootOrder: appendMissing(incoming.rootOrder, current.rootOrder, incomingItemIds),
    groups,
    ...(incoming.folderViewOrder || current.folderViewOrder
      ? {
          folderViewOrder: [
            ...new Set([...(incoming.folderViewOrder ?? []), ...(current.folderViewOrder ?? [])]),
          ],
        }
      : {}),
    groupOrder: appendMissing(incoming.groupOrder, current.groupOrder, incomingGroupIds),
  }
}

function mergeSearchEngineImport(
  current = emptySearchEngines(),
  incoming = emptySearchEngines(),
): SyncCustomSearchEngineDataV1 {
  const incomingIds = new Set(incoming.items.map((item) => item.id))
  return {
    items: mergeEntities<SyncCustomSearchEngineV1>(current.items, incoming.items),
    order: appendMissing(incoming.order, current.order, incomingIds),
  }
}

function mergeNoteImport(
  current: SyncNotesDataV1 | undefined,
  incoming: SyncNotesDataV1 | undefined,
): SyncNotesDataV1 | undefined {
  if (!current && !incoming) return undefined
  const result = structuredClone(current?.items ?? [])
  const index = new Map(result.map((item, position) => [item.id, position]))
  for (const note of incoming?.items ?? []) {
    const position = index.get(note.id)
    if (position === undefined) {
      index.set(note.id, result.length)
      result.push(structuredClone(note))
    } else if (!jsonEquals(result[position], note)) {
      result.push({ ...structuredClone(note), id: createRandomId() })
    }
  }
  return { items: result }
}

export function mergeImportedSnapshot(
  current: SyncSnapshotV1,
  incoming: SyncSnapshotV1,
): SyncSnapshotV1 {
  const blockedTopSites = incoming.optional?.blockedTopSites
    ? {
        urls: [
          ...new Set([
            ...incoming.optional.blockedTopSites.urls,
            ...(current.optional?.blockedTopSites?.urls ?? []),
          ]),
        ],
      }
    : structuredClone(current.optional?.blockedTopSites)
  const wallpapers = incoming.optional?.wallpapers
    ? {
        ...structuredClone(current.optional?.wallpapers),
        ...structuredClone(incoming.optional.wallpapers),
      }
    : structuredClone(current.optional?.wallpapers)
  const onlineWallpaperUrl =
    incoming.optional?.onlineWallpaperUrl ?? current.optional?.onlineWallpaperUrl
  const optional =
    blockedTopSites || wallpapers || onlineWallpaperUrl !== undefined
      ? { blockedTopSites, wallpapers, onlineWallpaperUrl }
      : undefined
  const result: SyncSnapshotV1 = {
    scope: { ...current.scope },
    settings: incoming.settings
      ? mergeSyncSettingValues(current.settings ?? {}, incoming.settings)
      : structuredClone(current.settings),
    quickLinks: mergeQuickLinkImport(current.quickLinks, incoming.quickLinks),
    notes: mergeNoteImport(current.notes, incoming.notes),
    customSearchEngines: mergeSearchEngineImport(
      current.customSearchEngines,
      incoming.customSearchEngines,
    ),
    ui: structuredClone(incoming.ui ?? current.ui),
    inlineImages: { ...current.inlineImages, ...incoming.inlineImages },
    optional,
  }
  if (!result.settings) delete result.settings
  if (!result.ui) delete result.ui
  if (!result.notes) delete result.notes
  if (!result.optional) delete result.optional
  pruneInlineImages(result)
  return normalizeSnapshotOrder(result)
}

function toLocalQuickLink(
  incoming: SyncQuickLinkV1,
  current: QuickLink | undefined,
  includeIcons: boolean,
  images: Readonly<Record<string, string>>,
): QuickLink {
  const result: QuickLink = {
    id: incoming.id,
    url: incoming.url,
    title: incoming.title,
    ...(incoming.appId ? { appId: incoming.appId } : {}),
  }
  const syncedIcon = incoming.faviconHash ? images[incoming.faviconHash] : undefined
  if (includeIcons && syncedIcon) {
    result.favicon = syncedIcon
    result.faviconSource = 'user-selected'
    return result
  }
  const preserveAnyIcon = !includeIcons
  const preserveLocalOnlyIcon =
    current?.faviconSource !== 'user-selected' && current?.url === incoming.url
  if (current?.favicon && (preserveAnyIcon || preserveLocalOnlyIcon)) {
    result.favicon = current.favicon
    result.faviconSource = current.faviconSource
  }
  return result
}

export function materializeQuickLinks(
  snapshot: SyncQuickLinksDataV1,
  current: QuickLinksData,
  includeIcons: boolean,
  images: Readonly<Record<string, string>> = {},
): QuickLinksData {
  snapshot = normalizeSyncQuickLinks(snapshot)
  const currentItems = current.groups?.length
    ? current.groups.flatMap((group) => group.items)
    : current.items
  const currentById = new Map(currentItems.flatMap((item) => (item.id ? [[item.id, item]] : [])))
  const incomingById = new Map(
    snapshot.items.map((item) => [
      item.id,
      toLocalQuickLink(item, currentById.get(item.id), includeIcons, images),
    ]),
  )
  const groupsById = new Map(snapshot.groups.map((group) => [group.id, group]))
  const groups = snapshot.groupOrder.map((groupId) => {
    const group = groupsById.get(groupId)
    if (!group) throw new Error('Validated Quick Link group is missing')
    return {
      id: group.id,
      name: group.name,
      items: group.itemIds.map((id) => incomingById.get(id)!),
    }
  })
  const items = groups.length
    ? groups.flatMap((group) => group.items)
    : snapshot.rootOrder.map((id) => incomingById.get(id)!)
  return {
    items,
    groups,
    ...(snapshot.folderViewOrder ? { folderViewOrder: [...snapshot.folderViewOrder] } : {}),
  }
}

function copyCategory<K extends keyof SyncSnapshotV1>(
  target: SyncSnapshotV1,
  baseline: SyncSnapshotV1,
  key: K,
): void {
  const value = baseline[key]
  if (value === undefined) delete target[key]
  else target[key] = structuredClone(value) as SyncSnapshotV1[K]
}

function preserveEntityIcons(result: SyncSnapshotV1, baseline: SyncSnapshotV1): void {
  const baselineLinks = new Map(baseline.quickLinks?.items.map((item) => [item.id, item]))
  for (const item of result.quickLinks?.items ?? []) {
    item.faviconHash = baselineLinks.get(item.id)?.faviconHash
    if (!item.faviconHash) delete item.faviconHash
  }
  const baselineEngines = new Map(
    baseline.customSearchEngines?.items.map((item) => [item.id, item]),
  )
  for (const item of result.customSearchEngines?.items ?? []) {
    item.iconHash = baselineEngines.get(item.id)?.iconHash
    if (!item.iconHash) delete item.iconHash
  }
}

export function collectInlineImageRefs(snapshot: SyncSnapshotV1): Set<string> {
  const used = new Set<string>()
  for (const item of snapshot.quickLinks?.items ?? []) {
    if (item.faviconHash) used.add(item.faviconHash)
  }
  for (const item of snapshot.customSearchEngines?.items ?? []) {
    if (item.iconHash) used.add(item.iconHash)
  }
  return used
}

export function stripSnapshotWallpapers(snapshot: SyncSnapshotV1): void {
  if (!snapshot.optional?.wallpapers) return
  delete snapshot.optional.wallpapers
  if (Object.keys(snapshot.optional).length === 0) delete snapshot.optional
}

export function pruneInlineImages(
  snapshot: SyncSnapshotV1,
  ...sources: readonly (Pick<SyncSnapshotV1, 'inlineImages'> | undefined)[]
): void {
  const used = collectInlineImageRefs(snapshot)
  const available: Record<string, string> = {}
  for (const source of sources) {
    if (source?.inlineImages) Object.assign(available, source.inlineImages)
  }
  if (snapshot.inlineImages) Object.assign(available, snapshot.inlineImages)
  const images = Object.fromEntries(Object.entries(available).filter(([hash]) => used.has(hash)))
  if (Object.keys(images).length) snapshot.inlineImages = images
  else delete snapshot.inlineImages
}

export function preserveExcludedScope(
  captured: SyncSnapshotV1,
  baseline: SyncSnapshotV1,
  scope: SyncScopePreferences,
): SyncSnapshotV1 {
  const result = structuredClone(captured)
  result.scope = { ...scope }
  if (!scope.settings) copyCategory(result, baseline, 'settings')
  if (result.settings) result.settings = pickSyncSettings(result.settings)
  if (!scope.quickLinks) copyCategory(result, baseline, 'quickLinks')
  if (!scope.notes) copyCategory(result, baseline, 'notes')
  if (!scope.customSearchEngines) copyCategory(result, baseline, 'customSearchEngines')
  if (!scope.uiPreferences) copyCategory(result, baseline, 'ui')
  if (!scope.userIcons || (!scope.quickLinks && !scope.customSearchEngines)) {
    preserveEntityIcons(result, baseline)
  }
  preserveOptionalField(result, baseline, 'blockedTopSites', !scope.blockedTopSites)
  preserveOptionalField(result, baseline, 'wallpapers', !scope.wallpapers)
  preserveOptionalField(result, baseline, 'onlineWallpaperUrl', !scope.onlineWallpaperUrl)
  pruneInlineImages(result, baseline)
  return normalizeSnapshotOrder(result)
}

/** 生成应用远端快照后的校验目标，保留远端未携带的本机字段。 */
export function expectedAppliedSnapshot(
  beforeApply: SyncSnapshotV1,
  target: SyncSnapshotV1,
): SyncSnapshotV1 {
  const scope = { ...target.scope }
  const result: SyncSnapshotV1 = { scope }

  const pickCategory = <K extends 'quickLinks' | 'notes' | 'customSearchEngines' | 'ui'>(
    key: K,
    enabled: boolean,
  ) => {
    const value = target[key] !== undefined ? target[key] : enabled ? beforeApply[key] : undefined
    if (value !== undefined) result[key] = structuredClone(value) as SyncSnapshotV1[K]
  }
  pickCategory('quickLinks', scope.quickLinks)
  pickCategory('notes', scope.notes)
  pickCategory('customSearchEngines', scope.customSearchEngines)
  pickCategory('ui', scope.uiPreferences)

  if (scope.settings) {
    const settings = mergeSyncSettingValues(beforeApply.settings ?? {}, target.settings ?? {})
    if (Object.keys(settings).length) result.settings = settings
  } else if (target.settings !== undefined) {
    result.settings = pickSyncSettings(target.settings)
  }

  for (const key of ['blockedTopSites', 'onlineWallpaperUrl', 'wallpapers'] as const) {
    const value =
      target.optional?.[key] !== undefined
        ? target.optional[key]
        : scope[key]
          ? beforeApply.optional?.[key]
          : undefined
    if (value !== undefined) {
      result.optional ??= {}
      result.optional[key] = structuredClone(value) as never
    }
  }

  if (!scope.userIcons) {
    preserveEntityIcons(result, beforeApply)
  } else if (!scope.quickLinks && !scope.customSearchEngines) {
    preserveEntityIcons(result, target)
  }
  pruneInlineImages(result, beforeApply, target)
  return normalizeSnapshotOrder(result)
}

export function preserveBaselineWallpapers(
  snapshot: SyncSnapshotV1,
  baseline?: SyncSnapshotV1,
): SyncSnapshotV1 {
  const result = structuredClone(snapshot)
  const wallpapers = baseline?.optional?.wallpapers
  if (wallpapers) {
    result.optional ??= {}
    result.optional.wallpapers = structuredClone(wallpapers)
  } else {
    stripSnapshotWallpapers(result)
  }
  return normalizeSnapshotOrder(result)
}

function preserveOptionalField(
  target: SyncSnapshotV1,
  baseline: SyncSnapshotV1,
  key: keyof NonNullable<SyncSnapshotV1['optional']>,
  preserve: boolean,
): void {
  if (!preserve) return
  const value = baseline.optional?.[key]
  if (value === undefined) {
    if (target.optional) delete target.optional[key]
    return
  }
  target.optional ??= {}
  target.optional[key] = structuredClone(value) as never
}
