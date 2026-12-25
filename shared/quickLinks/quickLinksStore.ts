import { defineStore } from 'pinia'

import i18next from 'i18next'

import { setLocalValues } from '@platform/storage'
import { isSyncApplyingLocal, watchSyncApplyingLocal } from '@platform/sync'

import {
  builtInApps,
  builtInAppUrl,
  resolveBuiltInAppId,
  type BuiltInAppId,
} from '@/shared/builtinApps'
import { createRandomId } from '@/shared/id'
import { jsonEquals } from '@/shared/json'
import { getBuiltinFavicon } from '@/shared/media/builtinFavicons'
import { createSerialQueue } from '@/shared/serialQueue'
import { useSettingsStore } from '@/shared/settings'
import { normalizeCurrentSettings } from '@/shared/settings/normalize'
import { settingsStorage } from '@/shared/settings/settingsStorage'
import { createDraftWriter, withSyncWriteLock } from '@/shared/storage/syncWrite'
import { normalizeUrlForDedup } from '@/shared/url'

import { folderKey, linkKey, resolveFolderViewOrder, topSitesFolderKey } from './folderViewOrder'
import { rebaseQuickLinkChanges } from './localChanges'
import { flattenQuickLinkGroups, moveQuickLinkArrayItem } from './quickLinkAlgorithms'
import {
  DEFAULT_QUICK_LINK_GROUP_ID,
  MAX_QUICK_LINK_GROUP_NAME_LENGTH,
  defaultQuickLinksData,
  ensureQuickLinksStableIds,
  type QuickLink,
  type QuickLinkGroup,
  type QuickLinksData,
  getQuickLinksStorageValue,
  quickLinksStorage,
} from './quickLinksStorage'

export type QuickLinkTarget =
  | number
  | {
      groupId: string
      index: number
    }

type MoveQuickLinkOptions = {
  beforeFolderViewKey?: string | null
  fromGroupId: string
  fromIndex: number
  toGroupId: string
  toIndex: number
}

type MoveFlatQuickLinkOptions = {
  fromIndex: number
  toIndex: number
}

type InsertFlatQuickLinkOptions = {
  quickLink: QuickLink
  index: number
}

type InsertQuickLinkToGroupOptions = {
  beforeFolderViewKey?: string | null
  groupId: string
  quickLink: QuickLink
  index: number
}

function normalizeQuickLinkGroupName(name: string, fallback: string): string {
  const trimmed = name.trim()
  return (trimmed || fallback).slice(0, MAX_QUICK_LINK_GROUP_NAME_LENGTH)
}

function toStorageQuickLink(item: QuickLink): QuickLink {
  const quickLink: QuickLink = {
    id: item.id ?? createRandomId(),
    url: item.url,
    title: item.title,
  }
  if (
    item.favicon !== undefined &&
    !item.appId &&
    !(item.faviconSource === 'automatic' && getBuiltinFavicon(item.url))
  ) {
    quickLink.favicon = item.favicon
    if (item.faviconSource !== undefined) quickLink.faviconSource = item.faviconSource
  }
  if (item.appId !== undefined) quickLink.appId = item.appId
  return quickLink
}

function withRuntimeIcon(item: QuickLink): QuickLink {
  const appId = resolveBuiltInAppId(item)
  if (appId) return { ...item, appId, favicon: builtInApps[appId].iconUrl }
  // 旧版本可能保存过带构建 hash 的内置图标路径；自动图标始终交给运行时解析。
  if (item.faviconSource === 'automatic' && getBuiltinFavicon(item.url)) {
    return { ...item, favicon: undefined, faviconSource: undefined }
  }
  return item
}

function toStorageQuickLinkGroup(group: QuickLinkGroup): QuickLinkGroup {
  return {
    id: group.id,
    name: group.name,
    items: group.items.map(toStorageQuickLink),
  }
}

function isSameQuickLink(current: QuickLink, next: QuickLink): boolean {
  return (
    current.url === next.url &&
    current.title === next.title &&
    current.favicon === next.favicon &&
    current.faviconSource === next.faviconSource &&
    current.appId === next.appId
  )
}

function clampIndex(index: number, length: number): number {
  return Math.max(0, Math.min(index, length))
}

function updateItemInList(list: QuickLink[], index: number, quickLink: QuickLink): boolean {
  const current = list[index]
  if (!current) return false
  const next = withStableId(quickLink, current)
  if (isSameQuickLink(current, next)) return false
  list.splice(index, 1, next)
  return true
}

function removeItemFromList(list: QuickLink[], index: number): QuickLink | null {
  if (!list[index]) return null
  return list.splice(index, 1)[0]!
}

function withStableId(item: QuickLink, current?: QuickLink): QuickLink {
  return { ...item, id: item.id ?? current?.id ?? createRandomId() }
}

export interface QuickLinkBatchAddResult {
  added: number
  skipped: number
}

function dedupeQuickLinksByUrl<T extends { url: string }>(
  existingItems: readonly { url: string }[],
  incoming: readonly T[],
): { toAdd: T[]; skipped: number } {
  const seen = new Set(existingItems.map((item) => normalizeUrlForDedup(item.url)))
  const toAdd: T[] = []
  let skipped = 0
  for (const item of incoming) {
    const key = normalizeUrlForDedup(item.url)
    if (seen.has(key)) {
      skipped++
      continue
    }
    seen.add(key)
    toAdd.push(item)
  }
  return { toAdd, skipped }
}

export const useQuickLinksStore = defineStore('quickLinks', () => {
  const settings = useSettingsStore()
  const flatItems = ref(structuredClone(defaultQuickLinksData.items))
  const folderViewOrder = shallowRef<string[]>()
  const groupState = ref<QuickLinkGroup[]>(structuredClone(defaultQuickLinksData.groups ?? []))
  const loaded = ref(false)
  let initTask: Promise<void> | null = null

  const items = computed<readonly QuickLink[]>(() =>
    groupState.value.length > 0 ? flattenQuickLinkGroups(groupState.value) : flatItems.value,
  )
  const groups = computed<readonly QuickLinkGroup[]>(() => groupState.value)

  const getDefaultGroupName = () => i18next.t('newtab:quickLinks.groups.default')

  const groupIndex = computed(() => new Map(groupState.value.map((group) => [group.id, group])))
  const getGroup = (groupId: string) => groupIndex.value.get(groupId)

  const sanitizeGroups = (nextGroups?: QuickLinkGroup[]): QuickLinkGroup[] => {
    if (!nextGroups?.length) return []

    const seenIds = new Set<string>()
    return nextGroups.map((group, index) => {
      const fallbackName =
        group.id === DEFAULT_QUICK_LINK_GROUP_ID
          ? getDefaultGroupName()
          : i18next.t('newtab:quickLinks.groups.untitled', { index: index + 1 })
      const id = group.id && !seenIds.has(group.id) ? group.id : createRandomId()
      seenIds.add(id)

      return {
        id,
        name: normalizeQuickLinkGroupName(group.name, fallbackName),
        items: Array.isArray(group.items) ? group.items : [],
      }
    })
  }

  const ensureDefaultGroup = (): QuickLinkGroup => {
    let target = getGroup(DEFAULT_QUICK_LINK_GROUP_ID)
    if (!target) {
      target = { id: DEFAULT_QUICK_LINK_GROUP_ID, name: getDefaultGroupName(), items: [] }
      groupState.value.unshift(target)
    }
    return target
  }

  const getGroupForInsert = (groupId: string): QuickLinkGroup | undefined => {
    return groupId === DEFAULT_QUICK_LINK_GROUP_ID ? ensureDefaultGroup() : getGroup(groupId)
  }

  const getGroupItemCount = (groupId: string) => getGroup(groupId)?.items.length ?? 0

  const flatUrlIndex = computed(() => {
    const result = new Map<string, number>()
    flatItems.value.forEach((item, index) => {
      const key = normalizeUrlForDedup(item.url)
      if (!result.has(key)) result.set(key, index)
    })
    return result
  })
  const findFlatQuickLinkIndexByUrl = (url: string) =>
    flatUrlIndex.value.get(normalizeUrlForDedup(url)) ?? -1

  const groupedUrlIndex = computed(() => {
    const result = new Map<string, { group: QuickLinkGroup; index: number }>()
    for (const group of groupState.value) {
      group.items.forEach((item, index) => {
        const key = normalizeUrlForDedup(item.url)
        if (!result.has(key)) result.set(key, { group, index })
      })
    }
    return result
  })
  const findGroupedQuickLinkByUrl = (url: string) =>
    groupedUrlIndex.value.get(normalizeUrlForDedup(url)) ?? null

  const applyItems = (
    nextItems: QuickLinksData['items'],
    nextGroups?: QuickLinkGroup[],
    order?: string[],
  ) => {
    folderViewOrder.value = order
    const hasGroups = Boolean(nextGroups?.length)
    const normalized = ensureQuickLinksStableIds({
      items: hasGroups ? [] : nextItems.map(withRuntimeIcon),
      groups: nextGroups?.map((group) => ({
        ...group,
        items: group.items.map(withRuntimeIcon),
      })),
    })
    const sanitizedGroups = sanitizeGroups(normalized.value.groups)
    if (sanitizedGroups.length > 0) {
      groupState.value = sanitizedGroups
      flatItems.value = []
    } else {
      flatItems.value = normalized.value.items
      groupState.value = []
    }
  }

  const currentFolderOrder = computed(() =>
    resolveFolderViewOrder(
      folderViewOrder.value,
      (getGroup(DEFAULT_QUICK_LINK_GROUP_ID)?.items ?? []).map((i) => linkKey(i.id!)),
      [
        ...groupState.value
          .filter((g) => g.id !== DEFAULT_QUICK_LINK_GROUP_ID)
          .map((g) => folderKey(g.id)),
        topSitesFolderKey,
      ],
    ),
  )

  const placeInFolderView = (item: QuickLink, before: string | null | undefined) => {
    if (before === undefined) return
    const key = linkKey(item.id!)
    if (before === key) return
    const order = currentFolderOrder.value.filter((k) => k !== key)
    const at = before === null ? -1 : order.indexOf(before)
    order.splice(at < 0 ? order.length : at, 0, key)
    folderViewOrder.value = order
  }

  const getSnapshot = (): QuickLinksData => {
    if (groupState.value.length > 0) {
      const snapshotGroups = groupState.value.map(toStorageQuickLinkGroup)
      return {
        items: flattenQuickLinkGroups(snapshotGroups),
        groups: snapshotGroups,
        ...(folderViewOrder.value
          ? {
              folderViewOrder: currentFolderOrder.value,
            }
          : {}),
      }
    }
    return { items: flatItems.value.map(toStorageQuickLink), groups: [] }
  }

  const writer = createDraftWriter(
    quickLinksStorage.raw,
    getSnapshot,
    (value) => applyItems(value.items, value.groups, value.folderViewOrder),
    defaultQuickLinksData,
    rebaseQuickLinkChanges,
  )

  const init = async () => {
    if (initTask) return await initTask
    if (loaded.value) return

    initTask = (async () => {
      const quickLinksData = await getQuickLinksStorageValue()
      writer.reset(quickLinksData)
      loaded.value = true
      const needsGroupingReconcile = settings.quickLinks.grouping
        ? !groupState.value.some((group) => group.id === DEFAULT_QUICK_LINK_GROUP_ID)
        : groupState.value.length > 0
      if (needsGroupingReconcile) {
        await queueGroupingChange()
      }
    })()

    try {
      await initTask
    } finally {
      initTask = null
    }
  }

  const syncApplying = ref(false)
  const queueGroupingTask = createSerialQueue()

  const convertGrouping = (data: QuickLinksData, enabled: boolean): QuickLinksData => {
    const currentGroups = data.groups ?? []
    if (enabled) {
      if (currentGroups.some((group) => group.id === DEFAULT_QUICK_LINK_GROUP_ID)) return data
      const groups = [
        {
          id: DEFAULT_QUICK_LINK_GROUP_ID,
          name: getDefaultGroupName(),
          items: currentGroups.length ? [] : data.items,
        },
        ...currentGroups,
      ]
      return { items: flattenQuickLinkGroups(groups), groups }
    }
    return currentGroups.length
      ? { items: flattenQuickLinkGroups(currentGroups, { dedupe: true }), groups: [] }
      : data
  }

  const queueGroupingChange = (enabled?: boolean): Promise<void> =>
    queueGroupingTask(async () => {
      await withSyncWriteLock(async () => {
        syncApplying.value = await isSyncApplyingLocal()
        if (syncApplying.value) {
          if (enabled !== undefined) throw new Error('Quick links are being synchronized')
          return
        }
        const [storedSettings, storedLinks] = await Promise.all([
          settingsStorage.raw.getValue(),
          getQuickLinksStorageValue(true),
        ])
        const settingsCommit = settings.prepareCommit(
          normalizeCurrentSettings(storedSettings),
          (value) =>
            enabled === undefined
              ? value
              : normalizeCurrentSettings({
                  ...value,
                  quickLinks: { ...value.quickLinks, grouping: enabled },
                }),
        )
        const target = settingsCommit.value.quickLinks.grouping
        const linksCommit = writer.prepareCommit(storedLinks, (value) =>
          convertGrouping(value, target),
        )
        try {
          if (
            !jsonEquals(storedSettings, settingsCommit.value) ||
            !jsonEquals(storedLinks, linksCommit.value)
          ) {
            await setLocalValues({
              settings: settingsCommit.value,
              quickLinks: linksCommit.value,
            })
          }
          linksCommit.commit()
          settingsCommit.commit()
        } catch (error) {
          linksCommit.cancel()
          settingsCommit.cancel()
          throw error
        }
      })
    })

  const reconcileGrouping = () => {
    if (!loaded.value || initTask) return
    void queueGroupingChange().catch((error) => {
      console.error('[quick-links] Failed to reconcile grouping:', error)
    })
  }
  const stopStorageWatch = quickLinksStorage.watch((newValue) => {
    if (!newValue) return
    writer.receive(newValue)
  })
  const stopGroupingWatch = watch(
    () => [settings.quickLinks.grouping, syncApplying.value],
    reconcileGrouping,
  )
  const stopSyncStateWatch = watchSyncApplyingLocal((applying) => {
    syncApplying.value = applying
  })
  onScopeDispose(() => {
    stopStorageWatch()
    stopGroupingWatch()
    stopSyncStateWatch()
  })

  const setGroupingEnabled = async (enabled: boolean) => {
    await init()
    await queueGroupingChange(enabled)
  }

  const save = async (data?: QuickLinksData) => {
    if (!loaded.value && !data) await init()
    await queueGroupingTask.idle()
    if (data) {
      applyItems(data.items, data.groups, data.folderViewOrder)
      loaded.value = true
    }
    await writer.save()
  }

  const createGroup = async (name: string): Promise<QuickLinkGroup> => {
    const group: QuickLinkGroup = {
      id: createRandomId(),
      name: normalizeQuickLinkGroupName(
        name,
        i18next.t('newtab:quickLinks.groups.untitled', { index: groupState.value.length + 1 }),
      ),
      items: [],
    }
    groupState.value.push(group)
    await save()
    return group
  }

  const renameGroup = async (groupId: string, name: string) => {
    const group = getGroup(groupId)
    if (!group) return
    const nextName = normalizeQuickLinkGroupName(
      name,
      group.id === DEFAULT_QUICK_LINK_GROUP_ID ? getDefaultGroupName() : group.name,
    )
    if (group.name === nextName) return
    group.name = nextName
    await save()
  }

  const deleteGroup = async (groupId: string) => {
    if (groupId === DEFAULT_QUICK_LINK_GROUP_ID) return
    const index = groupState.value.findIndex((group) => group.id === groupId)
    if (index < 0) return
    groupState.value.splice(index, 1)
    await save()
  }

  const addQuickLinkToGroup = async (groupId: string, quickLink: QuickLink) => {
    const group = getGroupForInsert(groupId)
    if (!group) return
    group.items.push(withStableId(quickLink))
    await save()
  }

  const countQuickLinkBatchForGroup = (
    groupId: string,
    urls: readonly string[],
  ): QuickLinkBatchAddResult => {
    const existing = getGroup(groupId)?.items ?? []
    const { toAdd, skipped } = dedupeQuickLinksByUrl(
      existing,
      urls.map((url) => ({ url })),
    )
    return { added: toAdd.length, skipped }
  }

  const appendDedupedQuickLinks = async (
    targetList: QuickLink[],
    quickLinks: readonly QuickLink[],
  ): Promise<QuickLinkBatchAddResult> => {
    const { toAdd, skipped } = dedupeQuickLinksByUrl(targetList, quickLinks)
    if (toAdd.length > 0) {
      targetList.push(...toAdd.map((item) => withStableId(item)))
      await save()
    }
    return { added: toAdd.length, skipped }
  }

  const addQuickLinksToGroup = async (
    groupId: string,
    quickLinks: readonly QuickLink[],
  ): Promise<QuickLinkBatchAddResult> => {
    if (!quickLinks.length) return { added: 0, skipped: 0 }
    if (!loaded.value) await init()
    const group = getGroupForInsert(groupId)
    if (!group) return { added: 0, skipped: quickLinks.length }
    return appendDedupedQuickLinks(group.items, quickLinks)
  }

  const addFlatQuickLink = async (quickLink: QuickLink) => {
    flatItems.value.push(withStableId(quickLink))
    await save()
  }

  const addFlatQuickLinks = async (
    quickLinks: readonly QuickLink[],
  ): Promise<QuickLinkBatchAddResult> => {
    if (!quickLinks.length) return { added: 0, skipped: 0 }
    if (!loaded.value) await init()
    return appendDedupedQuickLinks(flatItems.value, quickLinks)
  }

  const updateFlatQuickLink = async (index: number, quickLink: QuickLink) => {
    if (!updateItemInList(flatItems.value, index, quickLink)) return false
    await save()
    return true
  }

  const removeFlatQuickLink = async (index: number): Promise<QuickLink | null> => {
    const removed = removeItemFromList(flatItems.value, index)
    if (!removed) return null
    await save()
    return removed
  }

  const updateQuickLinkInGroup = async (groupId: string, index: number, quickLink: QuickLink) => {
    const group = getGroup(groupId)
    if (!group || !updateItemInList(group.items, index, quickLink)) return
    await save()
  }

  const removeQuickLinkFromGroup = async (
    groupId: string,
    index: number,
  ): Promise<QuickLink | null> => {
    const group = getGroup(groupId)
    const removed = group ? removeItemFromList(group.items, index) : null
    if (!removed) return null
    await save()
    return removed
  }

  const moveQuickLinkToGroup = async (fromGroupId: string, index: number, toGroupId: string) => {
    const fromGroup = getGroup(fromGroupId)
    const toGroup = getGroupForInsert(toGroupId)
    const quickLink = fromGroup && toGroup ? removeItemFromList(fromGroup.items, index) : null
    if (!quickLink || !toGroup) return
    toGroup.items.push(quickLink)
    await save()
  }

  const moveQuickLink = async ({
    fromGroupId,
    fromIndex,
    toGroupId,
    toIndex,
    beforeFolderViewKey,
  }: MoveQuickLinkOptions) => {
    const fromGroup = getGroup(fromGroupId)
    const toGroup = getGroupForInsert(toGroupId)
    const item = fromGroup?.items[fromIndex]
    if (!fromGroup || !item || !toGroup) return false

    placeInFolderView(item, beforeFolderViewKey)
    if (fromGroup.id === toGroup.id) {
      const nextItems = moveQuickLinkArrayItem(fromGroup.items, fromIndex, toIndex)
      if (nextItems) fromGroup.items = nextItems
      else if (beforeFolderViewKey === undefined) return false
      await save()
      return true
    }

    const [quickLink] = fromGroup.items.splice(fromIndex, 1)
    toGroup.items.splice(clampIndex(toIndex, toGroup.items.length), 0, quickLink!)
    await save()
    return true
  }

  const moveFlatQuickLink = async ({ fromIndex, toIndex }: MoveFlatQuickLinkOptions) => {
    const nextItems = moveQuickLinkArrayItem(flatItems.value, fromIndex, toIndex)
    if (!nextItems) return false
    flatItems.value = nextItems
    await save()
    return true
  }

  const insertFlatQuickLink = async ({ quickLink, index }: InsertFlatQuickLinkOptions) => {
    const duplicateIndex = findFlatQuickLinkIndexByUrl(quickLink.url)
    const insertIndex = clampIndex(index, flatItems.value.length)

    if (duplicateIndex >= 0) {
      const toIndex = duplicateIndex < insertIndex ? insertIndex - 1 : insertIndex
      return moveFlatQuickLink({ fromIndex: duplicateIndex, toIndex })
    }

    const nextItems = flatItems.value.slice()
    nextItems.splice(insertIndex, 0, withStableId(quickLink))
    flatItems.value = nextItems
    await save()
    return true
  }

  const insertQuickLinkToGroup = async ({
    groupId,
    quickLink,
    index,
    beforeFolderViewKey,
  }: InsertQuickLinkToGroupOptions) => {
    const toGroup = getGroupForInsert(groupId)
    if (!toGroup) return false

    const insertIndex = clampIndex(index, toGroup.items.length)
    const duplicate = findGroupedQuickLinkByUrl(quickLink.url)

    if (duplicate) {
      const toIndex =
        duplicate.group.id === toGroup.id && duplicate.index < insertIndex
          ? insertIndex - 1
          : insertIndex
      return moveQuickLink({
        beforeFolderViewKey,
        fromGroupId: duplicate.group.id,
        fromIndex: duplicate.index,
        toGroupId: toGroup.id,
        toIndex,
      })
    }

    const item = withStableId(quickLink)
    placeInFolderView(item, beforeFolderViewKey)
    toGroup.items.splice(insertIndex, 0, item)
    await save()
    return true
  }

  const reorderFolderView = async (order: string[]) => {
    const root = getGroup(DEFAULT_QUICK_LINK_GROUP_ID)
    if (!root) return
    const links = new Map(root.items.map((item) => [linkKey(item.id!), item]))
    const folders = new Map(
      groupState.value.filter((g) => g.id !== root.id).map((g) => [folderKey(g.id), g]),
    )
    const sortedLinks: QuickLink[] = []
    const sortedFolders: QuickLinkGroup[] = []
    for (const key of order) {
      const link = links.get(key)
      const group = folders.get(key)
      if (link) sortedLinks.push(link)
      if (group) sortedFolders.push(group)
    }
    root.items = sortedLinks
    let index = 0
    groupState.value = groupState.value.map((g) =>
      g.id === root.id ? root : sortedFolders[index++]!,
    )
    folderViewOrder.value = order
    await save()
  }

  const reorderGroups = async (orderedIds: readonly string[]) => {
    const rawCurrentGroups = toRaw(groupState.value).map((g) => toRaw(g))
    if (orderedIds.length !== rawCurrentGroups.length) return false

    const idToGroup = new Map(rawCurrentGroups.map((g) => [g.id, g]))
    const seen = new Set<string>()
    const nextGroups: QuickLinkGroup[] = []
    let changed = false

    for (let index = 0; index < orderedIds.length; index++) {
      const id = orderedIds[index]!
      const group = idToGroup.get(id)
      if (!group || seen.has(id)) return false
      seen.add(id)
      nextGroups.push(group)
      if (id !== rawCurrentGroups[index]?.id) changed = true
    }

    if (!changed) return false
    groupState.value = nextGroups
    await save()
    return true
  }

  const getQuickLink = (target: QuickLinkTarget): QuickLink | undefined => {
    if (typeof target === 'number') {
      return flatItems.value[target]
    }
    return getGroup(target.groupId)?.items[target.index]
  }

  const findQuickLinkTargetById = (id: string): QuickLinkTarget | null => {
    if (groupState.value.length) {
      for (const group of groupState.value) {
        const index = group.items.findIndex((item) => item.id === id)
        if (index >= 0) return { groupId: group.id, index }
      }
      return null
    }
    const index = flatItems.value.findIndex((item) => item.id === id)
    return index >= 0 ? index : null
  }

  const setBuiltInAppEnabled = async (id: BuiltInAppId, enabled: boolean) => {
    await init()
    const matches = (item: QuickLink) => resolveBuiltInAppId(item) === id
    const createItem = (): QuickLink => ({
      id: createRandomId(),
      url: builtInAppUrl(id),
      title: i18next.t(`newtab:${builtInApps[id].titleKey}`),
      favicon: builtInApps[id].iconUrl,
      appId: id,
    })
    if (groupState.value.length > 0) {
      const existing = groupState.value.flatMap((group) => group.items).find(matches)
      for (const group of groupState.value)
        group.items = group.items.filter((item) => !matches(item))
      if (enabled) ensureDefaultGroup().items.unshift(existing ?? createItem())
      await save()
      return
    }
    const existing = flatItems.value.find(matches)
    flatItems.value = flatItems.value.filter((item) => !matches(item))
    if (enabled) flatItems.value.unshift(existing ?? createItem())
    await save()
  }

  return {
    items,
    groups,
    loaded,
    init,
    save,
    getGroup,
    getGroupItemCount,
    setGroupingEnabled,
    ensureDefaultGroup,
    createGroup,
    renameGroup,
    deleteGroup,
    reorderGroups,
    currentFolderOrder,
    reorderFolderView,
    addQuickLinkToGroup,
    countQuickLinkBatchForGroup,
    addQuickLinksToGroup,
    addFlatQuickLink,
    addFlatQuickLinks,
    updateFlatQuickLink,
    removeFlatQuickLink,
    updateQuickLinkInGroup,
    removeQuickLinkFromGroup,
    moveQuickLinkToGroup,
    moveQuickLink,
    moveFlatQuickLink,
    insertQuickLinkToGroup,
    insertFlatQuickLink,
    getQuickLink,
    findQuickLinkTargetById,
    setBuiltInAppEnabled,
  }
})
