import { createBrowserBookmark } from '@platform/features'
import { useTranslation } from 'i18next-vue'

import { resolveBuiltInAppId, type BuiltInAppId } from '@/shared/builtinApps'
import { CAP_BOOKMARKS } from '@/shared/platform/capabilities'
import { useQuickLinksStore } from '@/shared/quickLinks'
import { isBrowserNavigableUrl } from '@/shared/url'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import { showMessage } from '@newtab/shared/feedback'

import { removeQuickLink } from '../utils/quickLink'
import { blockSite } from '../utils/topSites'

export type CtxQuickLinkItem = {
  id?: string
  url: string
  title: string
  appId?: BuiltInAppId
  isPinned: boolean
  originalIndex: number
  groupId?: string
}

export function useQuickLinkContextMenu(options: {
  refreshFn: () => Promise<void> | void
  onPin?: (item: CtxQuickLinkItem) => Promise<void> | void
  onMove?: (item: CtxQuickLinkItem) => Promise<void> | void
}) {
  const { t } = useTranslation()
  const quickLinksStore = useQuickLinksStore()
  const { refreshFn } = options
  const dialogs = useAppDialogs()

  const ctxPosition = ref<DOMRect>(DOMRect.fromRect({ x: 0, y: 0 }))
  const ctxTriggerRef = ref({ getBoundingClientRect: () => ctxPosition.value })
  const ctxItem = ref<CtxQuickLinkItem | null>(null)

  const setCtxContext = (
    event: MouseEvent | PointerEvent | TouchEvent,
    item?: CtxQuickLinkItem,
  ): void => {
    if (item) {
      const target = item.groupId
        ? { groupId: item.groupId, index: item.originalIndex }
        : item.originalIndex
      ctxItem.value = {
        ...item,
        id: item.id ?? (item.isPinned ? quickLinksStore.getQuickLink(target)?.id : undefined),
      }
    } else ctxItem.value = null
    let clientX = 0
    let clientY = 0
    if ('clientX' in event) {
      clientX = event.clientX
      clientY = event.clientY
    } else if ('touches' in event && event.touches[0]) {
      clientX = event.touches[0].clientX
      clientY = event.touches[0].clientY
    }
    ctxPosition.value = DOMRect.fromRect({ x: clientX, y: clientY })
  }

  const ctxCreateBookmark = async (): Promise<void> => {
    if (!CAP_BOOKMARKS || !ctxItem.value || resolveBuiltInAppId(ctxItem.value)) return
    const { url, title } = ctxItem.value
    if (!isBrowserNavigableUrl(url)) return
    const result = await createBrowserBookmark(title, url)
    if (result.status === 'unavailable') return
    if (result.status === 'existing') {
      void showMessage.info(t('quickLinks.bookmark.existing'))
      return
    }
    void showMessage.success(t('quickLinks.bookmark.success', { folder: result.folderTitle }))
  }

  const ctxUnpin = async (): Promise<void> => {
    if (!ctxItem.value?.isPinned || !ctxItem.value.id) return
    const target = quickLinksStore.findQuickLinkTargetById(ctxItem.value.id)
    if (target === null) return
    await removeQuickLink(target, quickLinksStore, refreshFn)
  }

  const ctxPin = async (): Promise<void> => {
    if (!ctxItem.value || ctxItem.value.isPinned || !options.onPin) return
    await options.onPin(ctxItem.value)
  }

  const ctxMove = async (): Promise<void> => {
    if (!ctxItem.value?.isPinned || !ctxItem.value.groupId || !options.onMove) return
    await options.onMove(ctxItem.value)
  }

  const ctxBlockSite = async (): Promise<void> => {
    if (!ctxItem.value || ctxItem.value.isPinned) return
    await blockSite(ctxItem.value.url, refreshFn)
    refreshFn()
  }

  const ctxEdit = (): void => {
    if (!ctxItem.value?.isPinned || !ctxItem.value.id) return
    const target = quickLinksStore.findQuickLinkTargetById(ctxItem.value.id)
    if (target !== null) dialogs.open('quickLink', { mode: 'edit', target })
  }

  return {
    ctxTriggerRef,
    ctxItem,
    setCtxContext,
    ctxCreateBookmark,
    ctxUnpin,
    ctxPin,
    ctxMove,
    ctxBlockSite,
    ctxEdit,
  }
}
