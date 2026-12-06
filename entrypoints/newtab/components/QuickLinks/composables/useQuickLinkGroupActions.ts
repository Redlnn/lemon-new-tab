import {
  DEFAULT_QUICK_LINK_GROUP_ID,
  useQuickLinksStore,
  type QuickLinkGroup,
} from '@/shared/quickLinks'
import { useSettingsStore } from '@/shared/settings'

import { pinQuickLink } from '../utils/quickLink'

type GroupSelectDialog = {
  open: (options?: { title?: string; currentGroupId?: string }) => Promise<string | null>
}

type Translate = {
  (key: string): string
  (key: string, options: Record<string, unknown>): string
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
  refresh: () => Promise<void>
  t: Translate
  afterDelete?: () => void
}) {
  const quickLinksStore = useQuickLinksStore()
  const settings = useSettingsStore()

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
      title: options.t(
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
      title: options.t(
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

  const confirmDeleteGroup = async (group: QuickLinkGroup) => {
    if (group.id === DEFAULT_QUICK_LINK_GROUP_ID) {
      ElMessage.warning(options.t('quickLinks.groups.defaultDeleteBlocked'))
      return
    }
    try {
      await ElMessageBox.confirm(
        options.t(
          settings.quickLinks.folderView
            ? 'quickLinks.folders.deleteConfirm'
            : 'quickLinks.groups.deleteConfirm',
          { name: group.name },
        ),
        options.t('common.warning'),
        {
          confirmButtonText: options.t('common.delete'),
          cancelButtonText: options.t('common.cancel'),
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
    pinToGroup,
    moveToGroup,
    renameGroup,
    confirmDeleteGroup,
  }
}
