import { useTranslation } from 'i18next-vue'

import {
  DEFAULT_QUICK_LINK_GROUP_ID,
  useQuickLinksStore,
  type QuickLinkGroup,
} from '@/shared/quickLinks'
import { useSettingsStore } from '@/shared/settings'

import type QuickLinkGroupName from '../components/QuickLinkGroupName.vue'
import { pinQuickLink } from '../utils/quickLink'

type GroupSelectDialog = {
  open: (options?: { title?: string; currentGroupId?: string }) => Promise<string | null>
}

export type QuickLinkGroupActionItem = {
  id?: string
  url: string
  title: string
  favicon?: string
  groupId?: string
  originalIndex: number
}

export function useQuickLinkGroupActions(options: {
  groupSelectDialogRef: Ref<GroupSelectDialog | undefined | null>
  refresh: () => Promise<void> | void
  afterDelete?: () => void
}) {
  const { t } = useTranslation()
  const quickLinksStore = useQuickLinksStore()
  const settings = useSettingsStore()

  const groupNameRefs = new Map<string, InstanceType<typeof QuickLinkGroupName>>()
  const setGroupNameRef = (groupId: string, el: unknown) => {
    if (el) groupNameRefs.set(groupId, el as InstanceType<typeof QuickLinkGroupName>)
    else groupNameRefs.delete(groupId)
  }

  const openGroupSelectDialog = async (dialogOptions?: {
    title?: string
    currentGroupId?: string
  }) => {
    return await options.groupSelectDialogRef.value?.open(dialogOptions)
  }

  const pinToGroup = async (item: QuickLinkGroupActionItem) => {
    if (!settings.quickLinks.grouping) {
      await pinQuickLink(quickLinksStore, options.refresh, item.url, item.title, item.favicon)
      return
    }

    const groupId = await openGroupSelectDialog({
      title: t(
        settings.quickLinks.folderView
          ? 'quickLinks.folders.selectPinTarget'
          : 'quickLinks.groups.selectPinTarget',
      ),
    })
    if (!groupId) return
    await quickLinksStore.addQuickLinkToGroup(groupId, {
      url: item.url,
      title: item.title,
      favicon: item.favicon,
    })
    await options.refresh()
  }

  const moveToGroup = async (
    item: Pick<QuickLinkGroupActionItem, 'id' | 'groupId' | 'originalIndex'>,
  ) => {
    if (!item.groupId) return
    const id =
      item.id ??
      quickLinksStore.getQuickLink({ groupId: item.groupId, index: item.originalIndex })?.id
    if (!id) return
    const groupId = await openGroupSelectDialog({
      title: t(
        settings.quickLinks.folderView
          ? 'quickLinks.folders.selectMoveTarget'
          : 'quickLinks.groups.selectMoveTarget',
      ),
      currentGroupId: item.groupId,
    })
    if (!groupId) return
    const target = quickLinksStore.findQuickLinkTargetById(id)
    if (target === null || typeof target === 'number' || groupId === target.groupId) return
    await quickLinksStore.moveQuickLinkToGroup(target.groupId, target.index, groupId)
    await options.refresh()
  }

  const renameGroup = async (groupId: string, name: string) => {
    await quickLinksStore.renameGroup(groupId, name)
    await options.refresh()
  }

  const moveGroupToIndex = async (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return
    const ids = quickLinksStore.groups.map((group) => group.id)
    const [id] = ids.splice(fromIndex, 1)
    if (!id) return
    ids.splice(Math.max(0, Math.min(toIndex, ids.length)), 0, id)
    if (await quickLinksStore.reorderGroups(ids)) {
      await options.refresh()
    }
  }

  const moveGroupByOffset = async (
    groupId: string,
    direction: number,
    visibleGroups: readonly QuickLinkGroup[] = quickLinksStore.groups,
  ) => {
    const index = visibleGroups.findIndex((group) => group.id === groupId)
    const neighbour = index >= 0 ? visibleGroups[index + direction] : undefined
    if (!neighbour) return
    const changed = await quickLinksStore.reorderGroups(
      quickLinksStore.groups.map((group) =>
        group.id === groupId ? neighbour.id : group.id === neighbour.id ? groupId : group.id,
      ),
    )
    if (changed) await options.refresh()
  }

  const createGroupInline = async (callbacks?: {
    onFolderCreated?: (groupId: string) => Promise<void> | void
    onGroupCreated?: (groupId: string) => void
  }) => {
    const group = await quickLinksStore.createGroup('')
    if (callbacks?.onFolderCreated) {
      await callbacks.onFolderCreated(group.id)
      await options.refresh()
      return group
    }
    await options.refresh()
    callbacks?.onGroupCreated?.(group.id)
    nextTick(() => groupNameRefs.get(group.id)?.beginEdit())
    return group
  }

  const confirmDeleteGroup = async (group: QuickLinkGroup) => {
    if (group.id === DEFAULT_QUICK_LINK_GROUP_ID) {
      ElMessage.warning(t('quickLinks.groups.defaultDeleteBlocked'))
      return
    }
    try {
      await ElMessageBox.confirm(
        t(
          settings.quickLinks.folderView
            ? 'quickLinks.folders.deleteConfirm'
            : 'quickLinks.groups.deleteConfirm',
          { name: group.name },
        ),
        t('common.warning'),
        {
          confirmButtonText: t('common.delete'),
          cancelButtonText: t('common.cancel'),
          type: 'warning',
        },
      )
    } catch {
      return
    }
    await quickLinksStore.deleteGroup(group.id)
    await options.refresh()
    options.afterDelete?.()
  }

  return {
    groupNameRefs,
    setGroupNameRef,
    pinToGroup,
    moveToGroup,
    renameGroup,
    moveGroupToIndex,
    moveGroupByOffset,
    createGroupInline,
    confirmDeleteGroup,
  }
}
