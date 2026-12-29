<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import '@newtab/styles/quick-links.scss'

import { DragDropProvider } from '@dnd-kit/vue'
import { useTranslation } from 'i18next-vue'

import { QuickLinksHoverAnim } from '@/shared/enums'
import { CAP_TOP_SITES } from '@/shared/platform/capabilities'
import {
  DEFAULT_QUICK_LINK_GROUP_ID,
  useQuickLinksStore,
  type QuickLinkGroup,
} from '@/shared/quickLinks'
import { folderKey, linkKey } from '@/shared/quickLinks/folderViewOrder'
import { useEffectiveSettings, useSettingsStore } from '@/shared/settings'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import { useFocusState } from '@newtab/composables/useFocus'
import { useImeAwareDialog } from '@newtab/composables/useImeAwareDialog'
import usePerfClasses from '@newtab/composables/usePerfClasses'
import { dndSensors } from '@newtab/shared/dnd'
import { QUICK_LINKS_EDITING } from '@newtab/shared/keys'
import { stableViewportHeight } from '@newtab/shared/viewport'

import AddQuickLink from './components/AddQuickLink.vue'
import FolderLink from './components/FolderLink.vue'
import QuickLinkContextMenu from './components/QuickLinkContextMenu.vue'
import QuickLinkDragOverlay from './components/QuickLinkDragOverlay.vue'
import QuickLinkDropTarget from './components/QuickLinkDropTarget.vue'
import QuickLinkFolderLayer from './components/QuickLinkFolderLayer.vue'
import QuickLinkFolderPagePreview from './components/QuickLinkFolderPagePreview.vue'
import QuickLinkFolders from './components/QuickLinkFolders.vue'
import QuickLinkGroupContextMenu from './components/QuickLinkGroupContextMenu.vue'
import QuickLinkGroupName from './components/QuickLinkGroupName.vue'
import QuickLinkItem from './components/QuickLinkItem.vue'
import QuickLinkSortableItem from './components/QuickLinkSortableItem.vue'
import QuickLinksPaginationDots from './components/QuickLinksPaginationDots.vue'
import QuickLinksSlidePager from './components/QuickLinksSlidePager.vue'
import QuickLinkVirtualGrid from './components/QuickLinkVirtualGrid.vue'
import {
  buildPinnedDisplayItems,
  buildQuickLinkGroupItems,
  buildTopSiteDisplayItems,
  type QuickLinkItemPresentation,
} from './composables/quickLinkDisplayItems'
import {
  buildQuickLinkPages,
  buildQuickLinkScrollSections,
  type QuickLinkPage,
  type QuickLinkViewItems,
  type QuickLinkScrollSection as ScrollSection,
  type QuickLinkViewItem as DisplayItem,
} from './composables/quickLinksViewModel'
import { useQuickLinkBatchEdit } from './composables/useQuickLinkBatchEdit'
import {
  FLAT_QUICK_LINK_DND_GROUP_ID,
  QUICK_LINK_GROUPS_DND_ID,
  QUICK_LINK_GROUP_DND_TYPE,
  TOP_SITES_DND_GROUP_ID,
  buildQuickLinkDndData,
  quickLinkContainerDndId,
  quickLinkDndId,
  quickLinkGroupDndId,
  virtualQuickLinkDndSensors,
  resolveQuickLinkMoveTarget,
  resolveStoreIndexFromSortableIndex,
  scheduleEdgeHoverPageSwitch,
  useQuickLinkDndSession,
  type QuickLinkDndData,
  type SortableMoveState,
} from './composables/useQuickLinkDnd'
import { useQuickLinkFolders } from './composables/useQuickLinkFolders'
import { useQuickLinkGroupActions } from './composables/useQuickLinkGroupActions'
import { solveGridColumnFirst, usePagedGridLayout } from './composables/useQuickLinksLayout'
import { useQuickLinksPagination } from './composables/useQuickLinksPagination'
import { useQuickLinkTopSites } from './composables/useTopSitesMerge'
import { useVirtualQuickLinkDnd, virtualItemKey } from './composables/useVirtualQuickLinkDnd'
import { isQuickLinkEscapeBlocked } from './utils/quickLink'

const focusStore = useFocusState()
const dialogs = useAppDialogs()
const settings = useSettingsStore()
const effective = useEffectiveSettings()
const { isComposing: isImeComposing } = useImeAwareDialog()
const folderView = computed(() => settings.quickLinks.grouping && settings.quickLinks.folderView)
const scrollView = computed(() => folderView.value || settings.quickLinks.useScroll)
watch(folderView, () => {
  folder.value = undefined
})
const quickLinksStore = useQuickLinksStore()
const scrollDnd = useVirtualQuickLinkDnd()
const { t } = useTranslation()

const props = defineProps<{
  ready: boolean
}>()

// 记录当前打开的右键菜单关闭函数，实现全局唯一
const openedMenuCloseFn = ref<(() => void) | null>(null)

function closeOpenedMenu() {
  if (!openedMenuCloseFn.value) return
  openedMenuCloseFn.value()
  openedMenuCloseFn.value = null
}

const {
  active: batchEditing,
  edit: editBatchLink,
  remove: removeBatchLink,
} = useQuickLinkBatchEdit(closeOpenedMenu)
const quickLinksEditing = inject(QUICK_LINKS_EDITING, null)
watch(
  batchEditing,
  (editing) => {
    if (quickLinksEditing) quickLinksEditing.value = editing
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  if (quickLinksEditing) quickLinksEditing.value = false
})
const quickLinks = computed(() => quickLinksStore.items)
const topSites = useQuickLinkTopSites(
  () => effective.quickLinksTopSites.value,
  () => effective.quickLinksShowCustomLinks.value,
)

const topSitesGroupId = TOP_SITES_DND_GROUP_ID
const legacyDndGroupId = FLAT_QUICK_LINK_DND_GROUP_ID
const topSitesGroupName = computed(() =>
  CAP_TOP_SITES ? t('newtab:quickLinks.groups.topSites') : '',
)

const userGroups = computed(() => {
  if (!settings.quickLinks.grouping) return []
  return quickLinksStore.groups
})

const hideAddButton = computed(
  () =>
    (!batchEditing.value && settings.quickLinks.hideAddButton) ||
    (!settings.quickLinks.grouping && !effective.quickLinksShowCustomLinks.value),
)

const legacyItems = computed(() => [
  ...buildPinnedDisplayItems(quickLinks.value, effective.quickLinksShowCustomLinks.value),
  ...buildTopSiteDisplayItems(topSites.value),
])
const topSiteDisplayItems = computed(() =>
  buildTopSiteDisplayItems(topSites.value, topSitesGroupId),
)

const {
  folder,
  folders,
  visibleOrder,
  positions,
  rootItemCount,
  move: moveFolderItem,
} = useQuickLinkFolders(() => topSiteDisplayItems.value)

const viewItems = computed<QuickLinkViewItems>(() =>
  settings.quickLinks.grouping
    ? {
        grouping: true,
        groups: userGroups.value,
        topSiteItems: topSiteDisplayItems.value,
      }
    : { grouping: false, legacyItems: legacyItems.value },
)

const { maxFitCols, maxFitRows } = usePagedGridLayout()
const slotsPerPage = computed(() => maxFitCols.value * maxFitRows.value)

const folderPaging = computed(
  () => folderView.value && !settings.quickLinks.useScroll && settings.quickLinks.paging,
)
const folderItemCount = computed(() => rootItemCount.value + Number(!hideAddButton.value))
const folderPageCount = computed(() =>
  folderPaging.value ? Math.max(1, Math.ceil(folderItemCount.value / slotsPerPage.value)) : 1,
)

const folderRootGrid = useTemplateRef<InstanceType<typeof QuickLinkVirtualGrid>[]>('folderRootGrid')
const pagerRef = useTemplateRef<InstanceType<typeof QuickLinksSlidePager>>('pagerRef')

const pages = computed<QuickLinkPage[]>(() => {
  if (scrollView.value) return []
  return buildQuickLinkPages({
    ...viewItems.value,
    slotsPerPage: slotsPerPage.value,
    hideAddButton: hideAddButton.value,
    defaultGroupId: DEFAULT_QUICK_LINK_GROUP_ID,
    flatGroupId: legacyDndGroupId,
    topSitesGroupId,
  })
})

const scrollSections = computed<ScrollSection[]>(() => {
  let items = viewItems.value
  if (items.grouping && folderView.value) {
    items = {
      ...items,
      groups: items.groups.filter(
        (g) => g.id === DEFAULT_QUICK_LINK_GROUP_ID || g.id === folder.value,
      ),
      topSiteItems: folder.value === topSitesGroupId ? items.topSiteItems : [],
    }
  }
  return buildQuickLinkScrollSections({
    ...items,
    topSitesTitle: topSitesGroupName.value,
    defaultGroupId: DEFAULT_QUICK_LINK_GROUP_ID,
    defaultGroupName: quickLinksStore.groups[0]?.name,
    topSitesGroupId,
  })
})

const pageLookup = computed(() => {
  const map = new Map<string, QuickLinkPage>()
  for (const page of pages.value) {
    map.set(`${page.groupId}:${page.pageInGroup}`, page)
  }
  return map
})

const ctxMenuRef = useTemplateRef<InstanceType<typeof QuickLinkContextMenu>>('ctxMenuRef')
const groupCtxMenuRef =
  useTemplateRef<InstanceType<typeof QuickLinkGroupContextMenu>>('groupCtxMenuRef')
const groupMenuVisible = ref(false)

function selectGroup(groupId: string) {
  const index = pages.value.findIndex((page) => page.groupId === groupId)
  if (index >= 0) goToPage(index)
}

const {
  groupNameRefs,
  setGroupNameRef,
  pinToGroup,
  moveToGroup,
  renameGroup,
  moveGroupToIndex,
  moveGroupByOffset,
  createGroupInline: createGroupAction,
  confirmDeleteGroup,
} = useQuickLinkGroupActions({
  refresh: closeOpenedMenu,
  afterDelete: () => selectGroup(quickLinksStore.groups[0]?.id ?? DEFAULT_QUICK_LINK_GROUP_ID),
})

function openCtxMenu(event: MouseEvent | PointerEvent, item: DisplayItem): void {
  closeOpenedMenu()
  ctxMenuRef.value?.open(event, item)
  openedMenuCloseFn.value = () => ctxMenuRef.value?.close()
}

function getItemGroupSize(groupId: string) {
  if (!settings.quickLinks.grouping) return quickLinksStore.items.length
  return quickLinksStore.getGroupItemCount(groupId)
}

function getDisplayGroupId(groupId?: string) {
  return settings.quickLinks.grouping ? (groupId ?? DEFAULT_QUICK_LINK_GROUP_ID) : legacyDndGroupId
}

function getItemDndGroupId(item: DisplayItem, groupId?: string) {
  return item.isPinned ? getDisplayGroupId(groupId) : topSitesGroupId
}

function getItemSortableIndex(item: DisplayItem) {
  return item.isPinned ? (item.sortableIndex ?? 0) : item.originalIndex
}

function getItemDndDisabled(item: DisplayItem) {
  return item.isPinned ? false : { draggable: false, droppable: true }
}

function getSortableStoreIndexesForContext(groupId: string, pageIndex?: number) {
  const page =
    pageIndex !== undefined
      ? pageLookup.value.get(`${groupId}:${pageIndex}`)
      : currentPageData.value

  if (page && page.groupId === groupId && !page.isTopSites) {
    return page.sortableStoreIndexes
  }

  return []
}

function getQuickLinkMoveTarget(
  source: Extract<QuickLinkDndData, { kind: 'quick-link' }>,
  target: QuickLinkDndData | null,
  sortableMove: SortableMoveState,
) {
  const page = currentPageData.value
  const isStalePagedTarget =
    !scrollView.value &&
    (target?.kind === 'quick-link' || target?.kind === 'quick-link-container') &&
    page &&
    (target.groupId !== page.groupId || target.pageIndex !== page.pageInGroup)
  const targetForQuickLink = isStalePagedTarget ? null : target
  const targetGroupAsContainer =
    source.origin === 'top-sites' && targetForQuickLink?.kind === 'quick-link-group'
      ? {
          groupId: targetForQuickLink.groupId,
          sortableIndex: getSortableStoreIndexesForContext(targetForQuickLink.groupId).length,
          storeIndex: getItemGroupSize(targetForQuickLink.groupId),
        }
      : null
  if (targetForQuickLink?.kind === 'quick-link-group' && !targetGroupAsContainer) return null

  const fallbackGroupId = currentPageData.value?.groupId ?? source.groupId
  const fallbackTarget =
    fallbackGroupId && fallbackGroupId !== topSitesGroupId
      ? {
          groupId: fallbackGroupId,
          sortableIndex: getSortableStoreIndexesForContext(fallbackGroupId).length,
          storeIndex: getItemGroupSize(fallbackGroupId),
        }
      : null
  const moveTarget =
    targetGroupAsContainer ?? resolveQuickLinkMoveTarget(targetForQuickLink, fallbackTarget)
  if (!moveTarget || moveTarget.groupId === topSitesGroupId) return null

  if (targetForQuickLink?.kind !== 'quick-link' || targetGroupAsContainer) {
    return {
      groupId: moveTarget.groupId,
      storeIndex: moveTarget.storeIndex,
    }
  }

  const targetGroupId = sortableMove.toGroupId ?? moveTarget.groupId
  if (targetGroupId === topSitesGroupId) return null
  const targetStoreIndexes = getSortableStoreIndexesForContext(
    targetGroupId,
    targetForQuickLink.pageIndex ?? source.pageIndex,
  )
  return {
    groupId: targetGroupId,
    storeIndex: resolveStoreIndexFromSortableIndex(
      targetStoreIndexes,
      sortableMove.toSortableIndex,
      moveTarget.storeIndex,
    ),
  }
}

let edgeSwitchOccurred = false

const {
  activeDndData,
  isDragging,
  dndRenderKey,
  edgePageSwitch,
  handleDragStart: handleQuickLinkDragStart,
  handleDragMove: handleQuickLinkDragMove,
  handleDragOver: handleQuickLinkDragOver,
  handleDragEnd: handleQuickLinkDragEnd,
  handleTouchMenu: handleQuickLinkTouchMenu,
} = useQuickLinkDndSession({
  source: 'quick-links',
  store: quickLinksStore,
  virtualDnd: scrollDnd,
  isVirtual: () => scrollView.value,
  isGrouping: () => settings.quickLinks.grouping,
  isFolderView: () => folderView.value,
  onDragStart() {
    edgeSwitchOccurred = false
    closeOpenedMenu()
  },
  onDragMove(point) {
    if (scrollView.value) {
      if (!folderPaging.value || folder.value) {
        edgePageSwitch.clear()
        return
      }
      scheduleEdgeHoverPageSwitch({
        switcher: edgePageSwitch,
        point,
        element: folderRootGrid.value?.[0]?.element,
        currentPage: folderPage.value,
        totalPages: folderPageCount.value,
        threshold: 36,
        checkVerticalBounds: true,
        onSwitch(target) {
          folderPage.value = target
          void nextTick(() => scrollDnd.invalidate())
        },
      })
      return
    }
    if (!settings.quickLinks.paging || isAnimating.value) {
      edgePageSwitch.clear()
      return
    }
    scheduleEdgeHoverPageSwitch({
      switcher: edgePageSwitch,
      point,
      element: pagerRef.value?.viewportElement,
      currentPage: currentPage.value,
      totalPages: totalPages.value,
      threshold: 48,
      allowLoop: allowPageLoop.value,
      onSwitch(target) {
        goToPage(target)
        edgeSwitchOccurred = true
      },
    })
  },
  onDragOver(event, source, target) {
    if (source?.kind === 'quick-link-group' && target?.kind !== 'quick-link-group') {
      event.preventDefault()
    }
    if (
      source?.kind === 'quick-link' &&
      source.origin !== 'top-sites' &&
      target?.kind === 'quick-link-group'
    ) {
      event.preventDefault()
    }
  },
  onFolderMixedDrop: moveFolderItem,
  async onGroupDrop(source, target, sortableMove) {
    if (target?.kind === 'quick-link-group' || sortableMove.toSortableIndex !== undefined) {
      await moveGroupToIndex(
        source.storeIndex,
        sortableMove.toSortableIndex ?? target?.storeIndex ?? source.storeIndex,
      )
    }
  },
  resolveStandardMoveTarget: getQuickLinkMoveTarget,
  onPersisted(source, changed) {
    if (source.origin === 'top-sites' || changed) closeOpenedMenu()
  },
  onPersistError: closeOpenedMenu,
  onDragFinally({ requestRemount }) {
    resetPagingTransition()
    if (edgeSwitchOccurred) {
      edgeSwitchOccurred = false
      requestRemount()
    }
  },
  onTouchMenu: openCtxMenu,
})

const allowPageLoop = computed(() => settings.quickLinks.pagingLoop && !isDragging.value)

const folderPagination = useQuickLinksPagination(folderPageCount, allowPageLoop)
const folderPage = folderPagination.currentPage
const folderEntries = computed(() => {
  const root = quickLinksStore.getGroup(DEFAULT_QUICK_LINK_GROUP_ID)
  const links = new Map(
    (root ? buildQuickLinkGroupItems(root) : []).map((item) => [
      linkKey(item.id!),
      { kind: 'link' as const, item },
    ]),
  )
  const groups = new Map(
    folders.value.map((folder) => [folderKey(folder.id), { kind: 'folder' as const, folder }]),
  )
  return [
    ...visibleOrder.value.map((key) => links.get(key) ?? groups.get(key)!),
    ...(settings.quickLinks.topSitesFolder ? [] : topSiteDisplayItems.value).map((item) => ({
      kind: 'link' as const,
      item,
    })),
    ...(!hideAddButton.value ? [{ kind: 'add' as const }] : []),
  ]
})
function folderPageEntries(page: number) {
  return folderEntries.value.slice(page * slotsPerPage.value, (page + 1) * slotsPerPage.value)
}

// 始终使用完整 pages 长度，以支持关闭翻页时也能切换分组
const paginationTotalItems = computed(() => pages.value.length)
const pagePagination = useQuickLinksPagination(paginationTotalItems, allowPageLoop)
const {
  currentPage,
  totalPages,
  showPagination: rawShowPagination,
  isAnimating,
  slideDirection,
  noTransition,
  preloadTargetPage,
  goToPage,
  resetPagingTransition,
} = pagePagination

// 仅在翻页启用时才显示翻页 UI
const showPagination = computed(
  () => !scrollView.value && settings.quickLinks.paging && rawShowPagination.value,
)

function getPage(pageIndex: number): QuickLinkPage | null {
  return pages.value[pageIndex] ?? null
}

function showAddButtonForPage(pageIndex: number) {
  const page = getPage(pageIndex)
  if (!page || page.isTopSites || hideAddButton.value) return false
  return page.pageInGroup === page.totalPagesInGroup - 1
}

function getDisplayItemKey(pageKey: string | undefined, item: DisplayItem) {
  return `${pageKey ?? 'unknown'}-${item.isPinned ? 'pin' : 'top'}-${item.originalIndex}-${item.url}`
}

// 当前页显示的项目
const currentPageData = computed(() => getPage(currentPage.value))
const currentPageItems = computed(() => currentPageData.value?.items ?? [])
const showAddButton = computed(() => showAddButtonForPage(currentPage.value))

// 前一页的项目（用于预加载）
const prevPageIndex = computed(() =>
  preloadTargetPage.value !== null && slideDirection.value === 'right'
    ? preloadTargetPage.value
    : currentPage.value - 1,
)
const prevPageData = computed(() => getPage(prevPageIndex.value))
const prevPageItems = computed(() => prevPageData.value?.items ?? [])
const showPrevPageAddButton = computed(() => showAddButtonForPage(prevPageIndex.value))

// 后一页的项目（用于预加载）
const nextPageIndex = computed(() =>
  preloadTargetPage.value !== null && slideDirection.value === 'left'
    ? preloadTargetPage.value
    : currentPage.value + 1,
)
const nextPageData = computed(() => getPage(nextPageIndex.value))
const nextPageItems = computed(() => nextPageData.value?.items ?? [])
const showNextPageAddButton = computed(() => showAddButtonForPage(nextPageIndex.value))

const currentGroupPageIndex = computed(() => currentPageData.value?.pageInGroup ?? 0)

function getGroupPageIndex(pageInGroup: number) {
  const page = currentPageData.value
  if (!page || pageInGroup < 0 || pageInGroup >= page.totalPagesInGroup) return -1
  const index = currentPage.value - page.pageInGroup + pageInGroup
  const target = getPage(index)
  return target?.groupId === page.groupId && target.pageInGroup === pageInGroup ? index : -1
}

function goToGroupPage(pageInGroup: number) {
  const index = getGroupPageIndex(pageInGroup)
  if (index >= 0) goToPage(index)
}

// ---- 共享右键菜单 ----
const perf = usePerfClasses(() => settings.perf.quickLinks)
const popperClass = perf('context-menu-popper', { extra: 'context-menu-popper--quick-links' })
const folderPopperClass = perf('dock-tooltip')
const navBtnPerfClass = perf('quick-links__nav-btn')
const iconPerfClass = perf('quick-links__icon', { withoutPrefix: true })
const pinIconPerfClass = perf('quick-links__pin-icon', { withoutPrefix: true })

const quickLinkItemPresentation = computed<QuickLinkItemPresentation>(() => {
  const quickLinks = settings.quickLinks
  const openInNewTab = quickLinks.openInNewTab
  const showTitle = quickLinks.title.show

  return {
    linkTarget: openInNewTab ? '_blank' : '_self',
    linkRel: openInNewTab ? 'noopener noreferrer' : undefined,
    iconTitleGap: showTitle ? `${quickLinks.spacing.iconTitleGap}px` : '0px',
    showPinnedIcon: quickLinks.pinnedIcon && effective.quickLinksTopSites.value,
    iconBorder: quickLinks.style.border,
    showTitle,
    titleWidth: `calc(var(--icon_size) + ${showTitle ? quickLinks.title.extraWidth : 0}px)`,
    iconClass: iconPerfClass.value,
    pinIconClass: pinIconPerfClass.value,
  }
})

function openAreaMenu(event: MouseEvent) {
  if (event.defaultPrevented || !settings.quickLinks.grouping) return
  event.preventDefault()
  event.stopPropagation()
  closeOpenedMenu()
  ctxMenuRef.value?.open(event)
  openedMenuCloseFn.value = () => ctxMenuRef.value?.close()
}

const newFolderId = ref<string>()
async function createGroupInline() {
  await createGroupAction({
    onFolderCreated: folderView.value
      ? async (groupId) => {
          newFolderId.value = groupId
          folderPage.value = Math.floor(
            (positions.value.get(folderKey(groupId)) ?? 0) / slotsPerPage.value,
          )
          await nextTick()
          folder.value = groupId
        }
      : undefined,
    onGroupCreated: selectGroup,
  })
}

function openGroupCtxMenu(event: MouseEvent | PointerEvent, groupId: string) {
  const group = userGroups.value.find((item) => item.id === groupId)
  if (!group) return
  closeOpenedMenu()
  groupCtxMenuRef.value?.open(event, group)
  openedMenuCloseFn.value = () => groupCtxMenuRef.value?.close()
}

function moveGroup(group: QuickLinkGroup, direction: -1 | 1) {
  return moveGroupByOffset(group.id, direction, userGroups.value)
}

function openAddQuickLink() {
  const page = currentPageData.value
  dialogs.open('quickLink', { mode: 'add', groupId: page?.isTopSites ? undefined : page?.groupId })
}

function openAddQuickLinkForSection(section: ScrollSection, fromFolder = false) {
  if (!settings.quickLinks.grouping) {
    dialogs.open('quickLink', { mode: 'add' })
    return
  }
  dialogs.open('quickLink', {
    mode: 'add',
    groupId: section.groupId ?? DEFAULT_QUICK_LINK_GROUP_ID,
    fromFolder,
  })
}

// 切换页面时重置并关闭已打开的菜单
watch(currentPage, closeOpenedMenu)

// 当分页结构变化（如进入/退出编辑模式导致添加按钮显隐切换）时，尽量停留在当前分组的对应页
let activePageIdentity: { groupId: string; pageInGroup: number } | null = null
watch(
  [pages, currentPage],
  ([nextPages, nextPageIndex], [prevPages]) => {
    if (scrollView.value) {
      activePageIdentity = null
      return
    }
    if (prevPages && nextPages !== prevPages && activePageIdentity && nextPages.length > 0) {
      const target = activePageIdentity
      const current = nextPages[nextPageIndex]
      if (current?.groupId !== target.groupId || current.pageInGroup !== target.pageInGroup) {
        let targetIndex = nextPages.findIndex(
          (page) => page.groupId === target.groupId && page.pageInGroup === target.pageInGroup,
        )
        if (targetIndex < 0) {
          for (let i = nextPages.length - 1; i >= 0; i--) {
            if (nextPages[i]?.groupId === target.groupId) {
              targetIndex = i
              break
            }
          }
        }
        if (targetIndex >= 0 && targetIndex !== nextPageIndex) {
          noTransition.value = true
          currentPage.value = targetIndex
          activePageIdentity = {
            groupId: nextPages[targetIndex]!.groupId,
            pageInGroup: nextPages[targetIndex]!.pageInGroup,
          }
          nextTick(() => {
            noTransition.value = false
          })
          return
        }
      }
    }
    const resolved = nextPages[nextPageIndex]
    activePageIdentity = resolved
      ? { groupId: resolved.groupId, pageInGroup: resolved.pageInGroup }
      : null
  },
  { immediate: true },
)

// 网格解算
const grid = computed(() => {
  if (folderView.value) {
    return solveGridColumnFirst(folderItemCount.value, maxFitCols.value, maxFitRows.value)
  }
  if (scrollView.value) {
    if (scrollSections.value.length > 1) {
      return { cols: maxFitCols.value, rows: maxFitRows.value }
    }
    const section = scrollSections.value[0]
    const count =
      (section?.items.length ?? 0) +
      Number(Boolean(section && !section.isTopSites && !hideAddButton.value))
    return solveGridColumnFirst(count, maxFitCols.value, maxFitRows.value)
  }
  if (pages.value.length > 1) {
    return { cols: maxFitCols.value, rows: maxFitRows.value }
  }
  const currentCount = currentPageItems.value.length
  // 单页 → 根据内容收缩
  return solveGridColumnFirst(
    showAddButtonForPage(currentPage.value) ? currentCount + 1 : currentCount,
    maxFitCols.value,
    maxFitRows.value,
  )
})

const displayColumns = computed(() => grid.value.cols)
const displayRows = computed(() => grid.value.rows)

watch(scrollView, (enabled) => {
  if (!enabled) return
  noTransition.value = true
  currentPage.value = 0
  nextTick(() => {
    noTransition.value = false
  })
})

watch(
  () => settings.quickLinks.paging,
  (pagingEnabled) => {
    if (!pagingEnabled) {
      // 关闭翻页时，重置到当前分组的首页，避免停留在组内中间页
      const firstIdx = getGroupPageIndex(0)
      if (firstIdx >= 0 && firstIdx !== currentPage.value) {
        noTransition.value = true
        currentPage.value = firstIdx
        nextTick(() => {
          noTransition.value = false
        })
      }
    }
  },
)

const isHideQuickLink = computed(() => {
  if (!props.ready) return '0'
  if (!focusStore.isFocused) return '1'
  return settings.quickLinks.showOnSearchFocus ? '1' : '0'
})

// 提取容器通用class（由 .quick-links__wrapper 统一承载，子容器不重复绑定）
const containerBaseClasses = computed(() => [
  settings.quickLinks.style.shadow ? 'quick-links__container--item-shadow' : undefined,
  settings.quickLinks.title.whiteInLightMode ? 'quick-links__container--white-in-light' : undefined,
])

// 容器通用style
const scrollGridStyle = computed(() => ({
  gridTemplateColumns: `repeat(${displayColumns.value}, 1fr)`,
  gridGap: `${settings.quickLinks.spacing.itemGapY}px ${settings.quickLinks.spacing.itemGapX}px`,
  '--icon_size': `${settings.quickLinks.iconSize}px`,
  '--icon_ratio': `${settings.quickLinks.iconRatio}`,
  '--icon_border_radius': `${settings.quickLinks.iconBorderRadius}%`,
}))

const containerGridStyle = computed(() => ({
  ...scrollGridStyle.value,
  gridTemplateRows: `repeat(${displayRows.value}, 1fr)`,
}))

const categoryClass = perf('quick-links__category')

function getActiveGroupId() {
  if (folderView.value)
    return folder.value === topSitesGroupId
      ? DEFAULT_QUICK_LINK_GROUP_ID
      : (folder.value ?? DEFAULT_QUICK_LINK_GROUP_ID)
  const page = currentPageData.value
  if (scrollView.value || !page || page.isTopSites) {
    return DEFAULT_QUICK_LINK_GROUP_ID
  }
  return page.groupId ?? DEFAULT_QUICK_LINK_GROUP_ID
}

useEventListener(window, 'keydown', (e) => {
  if (
    e.key !== 'Escape' ||
    isQuickLinkEscapeBlocked(e, {
      isComposing: isImeComposing.value,
      isDragging: isDragging.value,
      dialogStates: dialogs.states,
    }) ||
    dialogs.launchpadVisible.value ||
    document.querySelector('.el-dropdown__popper:not([aria-hidden="true"])')?.checkVisibility()
  )
    return
  if (folder.value) folder.value = undefined
  else if (batchEditing.value) batchEditing.value = false
  else return
  e.preventDefault()
})
defineExpose({ refresh: closeOpenedMenu, getActiveGroupId })
</script>

<template>
  <section
    class="quick-links"
    @contextmenu="openAreaMenu"
    :aria-label="t('settings:quickLinks.title')"
    :class="{
      'quick-links--scroll': scrollView && !folderPaging,
      'quick-links--dragging': isDragging,
      'quick-links--hover-scale': settings.quickLinks.hoverAnim === QuickLinksHoverAnim.Scale,
      'quick-links--hover-float': settings.quickLinks.hoverAnim === QuickLinksHoverAnim.Float,
    }"
    :style="{
      opacity: isHideQuickLink,
      // paddingTop: `${settings.quickLinks.marginTop / 2}px`,
      marginTop: stableViewportHeight > 500 ? `${settings.quickLinks.marginTop / 2}px` : undefined,
    }"
  >
    <DragDropProvider
      :key="dndRenderKey"
      :sensors="scrollView ? virtualQuickLinkDndSensors : dndSensors"
      @dragStart="handleQuickLinkDragStart"
      @dragMove="handleQuickLinkDragMove"
      @dragOver="handleQuickLinkDragOver"
      @dragEnd="handleQuickLinkDragEnd"
    >
      <div class="quick-links__wrapper" :class="containerBaseClasses">
        <quick-links-slide-pager
          v-if="scrollView"
          :active="folderPaging"
          :pagination="folderPagination"
          :allow-loop="allowPageLoop"
          :show-nav="folderPageCount > 1"
          :nav-btn-perf-class="navBtnPerfClass"
          :is-dragging="isDragging"
          :can-navigate="folderPaging && !folder"
          :grid-style="containerGridStyle"
          adjacent-aria-hidden
          :has-prev="folderPage > 0 || folderPagination.preloadTargetPage.value !== null"
          :has-next="
            folderPage < folderPageCount - 1 || folderPagination.preloadTargetPage.value !== null
          "
        >
          <template #prev>
            <quick-link-folder-page-preview
              :entries="
                folderPageEntries(folderPagination.preloadTargetPage.value ?? folderPage - 1)
              "
              :presentation="quickLinkItemPresentation"
            />
          </template>
          <template v-for="section in scrollSections" :key="section.key">
            <quick-link-folder-layer
              :anchor-id="
                folderView && folder && section.groupId === folder
                  ? 'quick-links-folder-' + folder
                  : undefined
              "
              :name="section.title"
              :popper-class="folderPopperClass"
              :empty="section.items.length === 0"
              :editable="
                !!section.groupId &&
                !section.isTopSites &&
                section.groupId !== DEFAULT_QUICK_LINK_GROUP_ID
              "
              @rename="renameGroup(section.groupId!, $event)"
              @delete="confirmDeleteGroup(userGroups.find((g) => g.id === section.groupId)!)"
              :add="!section.isTopSites"
              :edit-on-open="newFolderId === section.groupId"
              @close="
                folder = undefined;
                newFolderId = undefined
              "
              @add="openAddQuickLinkForSection(section, true)"
            >
              <section
                class="quick-links__scroll-section"
                :style="
                  folderPaging && section.groupId === DEFAULT_QUICK_LINK_GROUP_ID
                    ? { gridColumn: '1 / -1', gridRow: '1 / -1', width: '100%' }
                    : undefined
                "
              >
                <h2 v-if="section.title && !folderView" class="quick-links__scroll-title">
                  <quick-link-group-name
                    v-if="section.groupId && !section.isTopSites"
                    :ref="(el) => setGroupNameRef(section.groupId!, el)"
                    :name="section.title"
                    :on-context-menu="(event) => openGroupCtxMenu(event, section.groupId!)"
                    editable
                    plain
                    @rename="(name) => renameGroup(section.groupId!, name)"
                  />
                  <template v-else>{{ section.title }}</template>
                </h2>
                <quick-link-virtual-grid
                  :ref="
                    section.groupId === DEFAULT_QUICK_LINK_GROUP_ID ? 'folderRootGrid' : undefined
                  "
                  :items="section.items"
                  :page-start="
                    folderPaging && section.groupId === DEFAULT_QUICK_LINK_GROUP_ID
                      ? folderPage * slotsPerPage
                      : undefined
                  "
                  @reveal-page="folderPage = Math.floor($event / slotsPerPage)"
                  :page-size="
                    folderPaging && section.groupId === DEFAULT_QUICK_LINK_GROUP_ID
                      ? slotsPerPage
                      : undefined
                  "
                  :minimum-rows="
                    folderPaging &&
                    folderPageCount > 1 &&
                    section.groupId === DEFAULT_QUICK_LINK_GROUP_ID
                      ? maxFitRows
                      : undefined
                  "
                  :trailing-items="
                    folderView &&
                    !settings.quickLinks.topSitesFolder &&
                    section.groupId === DEFAULT_QUICK_LINK_GROUP_ID
                      ? topSiteDisplayItems
                      : undefined
                  "
                  :columns="folder && section.groupId === folder ? 4 : displayColumns"
                  :group-id="getDisplayGroupId(section.groupId)"
                  :controller="scrollDnd"
                  :order="
                    folderView && section.groupId === DEFAULT_QUICK_LINK_GROUP_ID
                      ? visibleOrder
                      : undefined
                  "
                  :add="
                    (!folder || section.groupId !== folder) && !section.isTopSites && !hideAddButton
                  "
                  class="quick-links__container quick-links__scroll-grid"
                  :style="[
                    scrollGridStyle,
                    folderPaging && section.groupId === DEFAULT_QUICK_LINK_GROUP_ID
                      ? { padding: 0 }
                      : {},
                    folder && section.groupId === folder
                      ? { gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gridGap: '8px' }
                      : {},
                  ]"
                  :disabled="section.isTopSites"
                >
                  <template #default="{ item }">
                    <quick-link-sortable-item
                      :id="virtualItemKey(item)"
                      manual
                      :index="getItemSortableIndex(item)"
                      :group="getItemDndGroupId(item, section.groupId)"
                      :disabled="getItemDndDisabled(item)"
                      :data="
                        buildQuickLinkDndData({
                          source: 'quick-links',
                          item,
                          groupId: getItemDndGroupId(item, section.groupId),
                          sortableIndex: getItemSortableIndex(item),
                        })
                      "
                      :title="item.title"
                      @touch-menu="handleQuickLinkTouchMenu"
                    >
                      <folder-link
                        v-if="folder && section.groupId === folder"
                        :item="item"
                        :open-in-new-tab="settings.quickLinks.openInNewTab"
                        :editing="batchEditing"
                        :touch-menu="!item.isPinned"
                        @edit="editBatchLink"
                        @remove="removeBatchLink"
                        @menu="openCtxMenu"
                      />
                      <quick-link-item
                        v-else
                        keyboard-drag
                        :item="item"
                        :editing="batchEditing && !!item.id && !item.appId"
                        @edit="editBatchLink"
                        @remove="removeBatchLink"
                        :presentation="quickLinkItemPresentation"
                        @menu="openCtxMenu"
                        :tabindex="focusStore.isFocused ? -1 : 0"
                      />
                    </quick-link-sortable-item>
                  </template>
                  <template #extra="{ position, pageStart, pageEnd }">
                    <quick-link-folders
                      :controller="scrollDnd"
                      :position="position"
                      v-if="folderView && section.groupId === DEFAULT_QUICK_LINK_GROUP_ID"
                      :folders="folders"
                      :positions="positions"
                      @move="moveFolderItem"
                      :page-start="pageStart"
                      :page-end="pageEnd"
                      :presentation="quickLinkItemPresentation"
                      @open="folder = $event"
                      @menu="openGroupCtxMenu"
                      :active="folder"
                    />
                  </template>
                  <template #add>
                    <add-quick-link
                      v-if="!section.isTopSites && !hideAddButton"
                      :presentation="quickLinkItemPresentation"
                      :show-button="true"
                      :on-open="() => openAddQuickLinkForSection(section)"
                    />
                  </template>
                </quick-link-virtual-grid>
              </section>
            </quick-link-folder-layer>
          </template>
          <template #next>
            <quick-link-folder-page-preview
              :entries="
                folderPageEntries(folderPagination.preloadTargetPage.value ?? folderPage + 1)
              "
              :presentation="quickLinkItemPresentation"
            />
          </template>
        </quick-links-slide-pager>
        <el-space
          v-if="!scrollView && settings.quickLinks.grouping"
          class="noselect"
          :class="[categoryClass, { 'quick-links__category--menu-open': groupMenuVisible }]"
          role="navigation"
          :aria-label="t('newtab:a11y.quickLinksGroups')"
        >
          <div class="quick-links__category-groups">
            <quick-link-sortable-item
              v-for="(group, index) in userGroups"
              :key="group.id"
              :id="quickLinkGroupDndId('quick-links', group.id)"
              :index="index"
              :group="QUICK_LINK_GROUPS_DND_ID"
              :type="QUICK_LINK_GROUP_DND_TYPE"
              :accept="QUICK_LINK_GROUP_DND_TYPE"
              :data="{
                kind: 'quick-link-group',
                source: 'quick-links',
                groupId: group.id,
                sortableIndex: index,
                storeIndex: index,
              }"
            >
              <quick-link-drop-target
                :id="`quick-links-group-title:${group.id}`"
                class="quick-links__category-title-drop"
                :data="{
                  kind: 'quick-link-group',
                  source: 'quick-links',
                  groupId: group.id,
                  sortableIndex: getSortableStoreIndexesForContext(group.id).length,
                  storeIndex: getItemGroupSize(group.id),
                }"
              >
                <quick-link-group-name
                  :ref="(el) => setGroupNameRef(group.id, el)"
                  :name="group.name"
                  :on-context-menu="(event) => openGroupCtxMenu(event, group.id)"
                  :active="currentPageData?.groupId === group.id"
                  editable
                  @select="selectGroup(group.id)"
                  @rename="(name) => renameGroup(group.id, name)"
                />
              </quick-link-drop-target>
            </quick-link-sortable-item>
          </div>
          <button
            v-if="effective.quickLinksTopSites.value"
            type="button"
            class="quick-links__category-item"
            :class="{
              'quick-links__category-item--active': currentPageData?.groupId === topSitesGroupId,
            }"
            :aria-current="currentPageData?.groupId === topSitesGroupId ? 'page' : undefined"
            @click="selectGroup(topSitesGroupId)"
          >
            {{ topSitesGroupName }}
          </button>
        </el-space>
        <quick-links-slide-pager
          v-if="!scrollView"
          ref="pagerRef"
          active
          :pagination="pagePagination"
          :allow-loop="allowPageLoop"
          :show-nav="showPagination"
          :nav-btn-perf-class="navBtnPerfClass"
          :is-dragging="isDragging"
          :can-navigate="settings.quickLinks.paging"
          :grid-style="containerGridStyle"
          :has-prev="currentPage > 0 || preloadTargetPage !== null"
          :has-next="currentPage < totalPages - 1 || preloadTargetPage !== null"
        >
          <template #prev>
            <quick-link-item
              v-for="item in prevPageItems"
              :key="getDisplayItemKey(prevPageData?.key, item)"
              v-memo="[
                item.url,
                item.title,
                item.favicon,
                item.icon,
                item.isPinned,
                batchEditing,
                quickLinkItemPresentation,
              ]"
              :item="item"
              :editing="batchEditing && !!item.id && !item.appId"
              @edit="editBatchLink"
              @remove="removeBatchLink"
              :presentation="quickLinkItemPresentation"
              @menu="openCtxMenu"
            />
            <add-quick-link
              v-if="showPrevPageAddButton"
              :key="`${prevPageData?.key ?? 'prev'}-add`"
              :presentation="quickLinkItemPresentation"
              :show-button="true"
              :tabindex="false"
              :on-open="openAddQuickLink"
            />
          </template>

          <template #current="{ classes, setRef }">
            <quick-link-drop-target
              :ref="
                (el) =>
                  setRef((el as InstanceType<typeof QuickLinkDropTarget> | null)?.element ?? null)
              "
              :id="
                quickLinkContainerDndId(
                  'quick-links',
                  getDisplayGroupId(currentPageData?.groupId),
                  currentPageData?.pageInGroup,
                )
              "
              :class="classes"
              :disabled="currentPageData?.isTopSites"
              :data="{
                kind: 'quick-link-container',
                source: 'quick-links',
                groupId: getDisplayGroupId(currentPageData?.groupId),
                sortableIndex: currentPageData?.sortableStoreIndexes.length ?? 0,
                storeIndex: getItemGroupSize(getDisplayGroupId(currentPageData?.groupId)),
                pageIndex: currentPageData?.pageInGroup,
              }"
              :style="{
                pointerEvents:
                  settings.quickLinks.showOnSearchFocus || !focusStore.isFocused ? 'auto' : 'none',
                ...containerGridStyle,
              }"
            >
              <template
                v-for="item in currentPageItems"
                :key="getDisplayItemKey(currentPageData?.key, item)"
              >
                <quick-link-sortable-item
                  :id="
                    quickLinkDndId(
                      'quick-links',
                      getItemDndGroupId(item, currentPageData?.groupId),
                      item.originalIndex,
                      item.url,
                    )
                  "
                  :index="getItemSortableIndex(item)"
                  :group="getItemDndGroupId(item, currentPageData?.groupId)"
                  :disabled="getItemDndDisabled(item)"
                  :data="
                    buildQuickLinkDndData({
                      source: 'quick-links',
                      item,
                      groupId: getItemDndGroupId(item, currentPageData?.groupId),
                      sortableIndex: getItemSortableIndex(item),
                      pageIndex: currentPageData?.pageInGroup,
                    })
                  "
                  @touch-menu="handleQuickLinkTouchMenu"
                >
                  <quick-link-item
                    :item="item"
                    :editing="batchEditing && !!item.id && !item.appId"
                    @edit="editBatchLink"
                    @remove="removeBatchLink"
                    :presentation="quickLinkItemPresentation"
                    @menu="openCtxMenu"
                    :tabindex="focusStore.isFocused ? -1 : 0"
                  />
                </quick-link-sortable-item>
              </template>

              <!-- 添加链接按钮（始终在最后一页最后一格） -->
              <add-quick-link
                :key="`${currentPageData?.key ?? 'current'}-add`"
                :presentation="quickLinkItemPresentation"
                :show-button="showAddButton"
                :on-open="openAddQuickLink"
              />
            </quick-link-drop-target>
          </template>

          <template #next>
            <quick-link-item
              v-for="item in nextPageItems"
              :key="getDisplayItemKey(nextPageData?.key, item)"
              v-memo="[
                item.url,
                item.title,
                item.favicon,
                item.icon,
                item.isPinned,
                batchEditing,
                quickLinkItemPresentation,
              ]"
              :item="item"
              :editing="batchEditing && !!item.id && !item.appId"
              @edit="editBatchLink"
              @remove="removeBatchLink"
              :presentation="quickLinkItemPresentation"
              @menu="openCtxMenu"
            />
            <add-quick-link
              v-if="showNextPageAddButton"
              :key="`${nextPageData?.key ?? 'next'}-add`"
              :presentation="quickLinkItemPresentation"
              :show-button="true"
              :tabindex="false"
              :on-open="openAddQuickLink"
            />
          </template>
        </quick-links-slide-pager>

        <quick-links-pagination-dots
          v-if="folderPaging && !batchEditing"
          :current-page="folderPage"
          :total-pages="folderPageCount"
          @goto="folderPagination.goToPage($event)"
        />
        <!-- 页数指示器 -->
        <div v-if="batchEditing" class="quick-links__edit-toolbar">
          <el-button round @click="batchEditing = false">{{ t('quickLinks.done') }}</el-button>
        </div>
        <quick-links-pagination-dots
          v-else-if="!scrollView"
          :current-page="currentGroupPageIndex"
          :total-pages="showPagination ? (currentPageData?.totalPagesInGroup ?? 0) : 1"
          @goto="goToGroupPage"
        />
      </div>

      <quick-link-drag-overlay :data="activeDndData" :folders="folderView ? folders : undefined" />
    </DragDropProvider>

    <!-- 共享右键菜单 -->
    <quick-link-context-menu
      :on-create-group="createGroupInline"
      :on-batch-edit="() => (batchEditing = true)"
      ref="ctxMenuRef"
      :refresh-fn="closeOpenedMenu"
      :on-pin="pinToGroup"
      :on-move="moveToGroup"
      :popper-class="popperClass"
      show-edit
      show-move
    />
    <quick-link-group-context-menu
      @batch="batchEditing = true"
      @create="createGroupInline"
      ref="groupCtxMenuRef"
      :groups="userGroups"
      :show-sort-actions="scrollView && !folderView"
      :popper-class="popperClass"
      @rename="groupNameRefs.get($event.id)?.beginEdit()"
      @delete="confirmDeleteGroup"
      @move="moveGroup"
      @visible-change="(visible) => (groupMenuVisible = visible)"
    />
  </section>
</template>
