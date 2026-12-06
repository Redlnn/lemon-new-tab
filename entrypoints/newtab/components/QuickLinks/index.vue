<script setup lang="ts">
import { useDebounceFn, useEventListener, useWindowSize } from '@vueuse/core'
import '@newtab/styles/quick-links.scss'

import {
  DragDropProvider,
  DragOverlay,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/vue'
import { useTranslation } from 'i18next-vue'
import ChevronLeft20Filled from '~icons/fluent/chevron-left-20-filled'
import ChevronRight20Filled from '~icons/fluent/chevron-right-20-filled'

import {
  DEFAULT_QUICK_LINK_GROUP_ID,
  useQuickLinksStore,
  type QuickLinkGroup,
} from '@/shared/quickLinks'
import { folderKey, linkKey } from '@/shared/quickLinks/folderViewOrder'
import { useSettingsStore } from '@/shared/settings'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import { useFocusState } from '@newtab/composables/useFocus'
import usePerfClasses from '@newtab/composables/usePerfClasses'
import { QUICK_LINK_OPENED_MENU_CLOSE_FN } from '@newtab/shared/keys'
import { isOnlyTouchDevice } from '@newtab/shared/touch'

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
import QuickLinkGroupSelectDialog from './components/QuickLinkGroupSelectDialog.vue'
import QuickLinkItem from './components/QuickLinkItem.vue'
import type { QuickLinkItemPresentation } from './components/quickLinkItemPresentation'
import QuickLinkSortableItem from './components/QuickLinkSortableItem.vue'
import QuickLinksPaginationDots from './components/QuickLinksPaginationDots.vue'
import QuickLinkVirtualGrid from './components/QuickLinkVirtualGrid.vue'
import {
  buildQuickLinkDisplayItems,
  buildQuickLinkGroupItems,
  buildTopSiteDisplayItems,
} from './composables/quickLinkDisplayItems'
import {
  buildQuickLinkPages,
  buildQuickLinkScrollSections,
  type QuickLinkPage,
  type QuickLinkViewItems,
  type QuickLinkScrollSection as ScrollSection,
  type QuickLinkViewItem as DisplayItem,
} from './composables/quickLinksViewModel'
import { useGroupNameRefs } from './composables/useGroupNameRefs'
import { useQuickLinkBatchEdit } from './composables/useQuickLinkBatchEdit'
import {
  FLAT_QUICK_LINK_DND_GROUP_ID,
  QUICK_LINK_GROUPS_DND_ID,
  QUICK_LINK_GROUP_DND_TYPE,
  createDelayedTargetSwitch,
  TOP_SITES_DND_GROUP_ID,
  getDndData,
  getPointerClientPoint,
  getSortableMoveState,
  persistQuickLinkDndMove,
  quickLinkContainerDndId,
  quickLinkDndId,
  quickLinkGroupDndId,
  quickLinkDndSensors,
  virtualQuickLinkDndSensors,
  resolveQuickLinkMoveTarget,
  resolveStoreIndexFromSortableIndex,
  toQuickLinkDisplayItem,
  type QuickLinkDndData,
} from './composables/useQuickLinkDnd'
import { useQuickLinkFolders } from './composables/useQuickLinkFolders'
import { useQuickLinkGroupActions } from './composables/useQuickLinkGroupActions'
import { solveGridColumnFirst, usePagedGridLayout } from './composables/useQuickLinksLayout'
import { useQuickLinksPagination } from './composables/useQuickLinksPagination'
import { useQuickLinkTopSites } from './composables/useTopSitesMerge'
import { useVirtualQuickLinkDnd, virtualItemKey } from './composables/useVirtualQuickLinkDnd'
const focusStore = useFocusState()
const dialogs = useAppDialogs()
const settings = useSettingsStore()
const folderView = computed(() => settings.quickLinks.grouping && settings.quickLinks.folderView)
const scrollView = computed(() => folderView.value || settings.quickLinks.useScroll)
watch(folderView, () => {
  folder.value = undefined
})
const quickLinksStore = useQuickLinksStore()
const scrollDnd = useVirtualQuickLinkDnd()
const { t } = useTranslation()

const { height } = useWindowSize({ type: 'visual' })

const props = defineProps<{
  ready: boolean
}>()

const refreshDebounced = useDebounceFn(refresh, 100)
const {
  active: batchEditing,
  edit: editBatchLink,
  remove: removeBatchLink,
} = useQuickLinkBatchEdit(refreshDebounced)
onScopeDispose(() => refreshDebounced.cancel())
const quickLinks = computed(() => quickLinksStore.items)
const topSites = useQuickLinkTopSites(() => settings.quickLinks.topSites)

const topSitesGroupId = TOP_SITES_DND_GROUP_ID
const legacyDndGroupId = FLAT_QUICK_LINK_DND_GROUP_ID
const topSitesGroupName = t('newtab:quickLinks.groups.topSites')

const userGroups = computed(() => {
  if (!settings.quickLinks.grouping) return []
  return quickLinksStore.groups
})

const legacyItems = computed(() => buildQuickLinkDisplayItems(quickLinks.value, topSites.value))
const topSiteDisplayItems = computed(() =>
  buildTopSiteDisplayItems(topSites.value, topSitesGroupId),
)

const {
  folder,
  folders,
  visibleOrder,
  positions,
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
const folderItemCount = computed(() => {
  const root = quickLinksStore.getGroup(DEFAULT_QUICK_LINK_GROUP_ID)
  return (
    (root?.items.length ?? 0) +
    folders.value.length +
    (settings.quickLinks.topSitesFolder ? 0 : topSiteDisplayItems.value.length) +
    Number(!settings.quickLinks.hideAddButton)
  )
})
const folderPageCount = computed(() =>
  folderPaging.value ? Math.max(1, Math.ceil(folderItemCount.value / slotsPerPage.value)) : 1,
)
const isDragging = ref(false)
const dndRenderKey = ref(0)
const folderPagination = useQuickLinksPagination(
  folderPageCount,
  ref(1),
  computed(() => settings.quickLinks.pagingLoop && !isDragging.value),
)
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
    ...(!settings.quickLinks.hideAddButton ? [{ kind: 'add' as const }] : []),
  ]
})
function folderPageEntries(page: number) {
  return folderEntries.value.slice(page * slotsPerPage.value, (page + 1) * slotsPerPage.value)
}
const folderAnimationClasses = computed(() => ({
  'quick-links__container--slide-left': folderPagination.slideDirection.value === 'left',
  'quick-links__container--slide-right': folderPagination.slideDirection.value === 'right',
  'quick-links__container--no-transition': folderPagination.noTransition.value,
}))
const folderViewportRef = useTemplateRef<HTMLElement>('folderViewportRef')
const folderRootGrid = useTemplateRef<InstanceType<typeof QuickLinkVirtualGrid>[]>('folderRootGrid')
const folderPrevRef = useTemplateRef<HTMLElement>('folderPrevRef')
const folderCurrentRef = useTemplateRef<HTMLElement>('folderCurrentRef')
const folderNextRef = useTemplateRef<HTMLElement>('folderNextRef')
folderPagination.setupSwipe(
  folderViewportRef,
  folderPrevRef,
  folderCurrentRef,
  folderNextRef,
  computed(() => isDragging.value),
  computed(() => folderPaging.value && !folder.value),
)
useEventListener(
  folderCurrentRef,
  'wheel',
  (event: WheelEvent) => {
    if (!folderPaging.value || folder.value || isDragging.value) return
    if (event.deltaY < 0 || event.deltaX < 0) folderPagination.prevPage()
    else if (event.deltaY > 0 || event.deltaX > 0) folderPagination.nextPage()
  },
  { passive: true },
)

const pages = computed<QuickLinkPage[]>(() => {
  return buildQuickLinkPages({
    ...viewItems.value,
    slotsPerPage: slotsPerPage.value,
    hideAddButton: settings.quickLinks.hideAddButton,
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
    topSitesTitle: topSitesGroupName,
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

// 始终使用完整 pages 长度，以支持关闭翻页时也能切换分组
const paginationTotalItems = computed(() => pages.value.length)
const paginationItemsPerPage = ref(1)
const allowPageLoop = computed(() => settings.quickLinks.pagingLoop && !isDragging.value)

// 分页逻辑
const {
  currentPage,
  totalPages,
  showPagination: rawShowPagination,
  isAnimating,
  slideDirection,
  noTransition,
  preloadTargetPage,
  prevPage,
  nextPage,
  goToPage,
  resetPagingTransition,
  setupSwipe,
} = useQuickLinksPagination(paginationTotalItems, paginationItemsPerPage, allowPageLoop)

// 仅在翻页启用时才显示翻页 UI
const showPagination = computed(
  () => !scrollView.value && settings.quickLinks.paging && rawShowPagination.value,
)

function getPage(pageIndex: number): QuickLinkPage | null {
  return pages.value[pageIndex] ?? null
}

function showAddButtonForPage(pageIndex: number) {
  const page = getPage(pageIndex)
  if (!page || page.isTopSites || settings.quickLinks.hideAddButton) return false
  return page.pageInGroup === page.totalPagesInGroup - 1
}

function getDisplayItemKey(pageKey: string | undefined, item: DisplayItem) {
  return `${pageKey ?? 'unknown'}-${item.isPinned ? 'pin' : 'top'}-${item.originalIndex}-${item.url}`
}

// 当前页显示的项目
const currentPageData = computed(() => getPage(currentPage.value))
const currentPageItems = computed(() => currentPageData.value?.items ?? [])
const showAddButton = computed(() => showAddButtonForPage(currentPage.value))

function getDisplayGroupId(groupId?: string) {
  return settings.quickLinks.grouping ? (groupId ?? DEFAULT_QUICK_LINK_GROUP_ID) : legacyDndGroupId
}

function getItemDndGroupId(item: DisplayItem, groupId?: string) {
  return item.isPinned ? getDisplayGroupId(groupId) : topSitesGroupId
}

function getItemSortableIndex(item: DisplayItem) {
  return item.isPinned ? (item.sortableIndex ?? 0) : item.originalIndex
}

function getItemDndOrigin(item: DisplayItem) {
  return item.isPinned ? 'pinned' : 'top-sites'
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

// 前一页的项目（用于预加载）
const prevPageData = computed(() => {
  // 如果有预加载目标页且向右跳（目标页 < 当前页），将目标页内容加载到 prev 位置
  if (preloadTargetPage.value !== null && slideDirection.value === 'right') {
    return getPage(preloadTargetPage.value)
  }
  return getPage(currentPage.value - 1)
})
const prevPageItems = computed(() => prevPageData.value?.items ?? [])

// 后一页的项目（用于预加载）
const nextPageData = computed(() => {
  // 如果有预加载目标页且向左跳（目标页 > 当前页），将目标页内容加载到 next 位置
  if (preloadTargetPage.value !== null && slideDirection.value === 'left') {
    return getPage(preloadTargetPage.value)
  }
  return getPage(currentPage.value + 1)
})
const nextPageItems = computed(() => nextPageData.value?.items ?? [])

// 前一页是否显示添加按钮（避免模板中重复计算）
const showPrevPageAddButton = computed(() => {
  const pageIndex =
    preloadTargetPage.value !== null && slideDirection.value === 'right'
      ? preloadTargetPage.value
      : currentPage.value - 1
  return showAddButtonForPage(pageIndex)
})

// 后一页是否显示添加按钮（避免模板中重复计算）
const showNextPageAddButton = computed(() => {
  const pageIndex =
    preloadTargetPage.value !== null && slideDirection.value === 'left'
      ? preloadTargetPage.value
      : currentPage.value + 1
  return showAddButtonForPage(pageIndex)
})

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
const perf = usePerfClasses(() => ({
  transparent: settings.perf.quickLinks.transparent,
  transparency: settings.perf.quickLinks.transparency,
  blur: settings.perf.quickLinks.blur,
}))
const popperClass = perf('quick-links__menu-popper')
const folderPopperClass = perf('dock-tooltip')
const navBtnPerfClass = perf('quick-links__nav-btn')
const iconPerfClass = perf('quick-links__icon')
const pinIconPerfClass = perf('quick-links__pin-icon')

const quickLinkItemPresentation = computed<QuickLinkItemPresentation>(() => {
  const quickLinks = settings.quickLinks
  const openInNewTab = quickLinks.openInNewTab

  return {
    linkTarget: openInNewTab ? '_blank' : '_self',
    linkRel: openInNewTab ? 'noopener noreferrer' : undefined,
    iconTitleGap: `${quickLinks.spacing.iconTitleGap}px`,
    showPinnedIcon: quickLinks.pinnedIcon && quickLinks.topSites,
    iconBorder: quickLinks.style.border,
    showTitle: quickLinks.title.show,
    titleWidth: `calc(var(--icon_size) + ${quickLinks.title.extraWidth}px)`,
    iconClass: iconPerfClass.value,
    pinIconClass: pinIconPerfClass.value,
  }
})

// 记录当前打开的右键菜单关闭函数，实现全局唯一
const openedMenuCloseFn = ref<(() => void) | null>(null)
provide(QUICK_LINK_OPENED_MENU_CLOSE_FN, openedMenuCloseFn)

const ctxMenuRef = useTemplateRef<InstanceType<typeof QuickLinkContextMenu>>('ctxMenuRef')
const groupCtxMenuRef =
  useTemplateRef<InstanceType<typeof QuickLinkGroupContextMenu>>('groupCtxMenuRef')
const groupMenuVisible = ref(false)
const groupSelectDialogRef =
  useTemplateRef<InstanceType<typeof QuickLinkGroupSelectDialog>>('groupSelectDialogRef')
const { groupNameRefs, setGroupNameRef } = useGroupNameRefs()

function selectGroup(groupId: string) {
  const index = pages.value.findIndex((page) => page.groupId === groupId)
  if (index >= 0) goToPage(index)
}

function openAreaMenu(event: MouseEvent) {
  if (event.defaultPrevented || !settings.quickLinks.grouping) return
  event.preventDefault()
  event.stopPropagation()
  openedMenuCloseFn.value?.()
  ctxMenuRef.value?.open(event)
  openedMenuCloseFn.value = () => ctxMenuRef.value?.close()
}

const newFolderId = ref<string>()
async function createGroupInline() {
  const group = await quickLinksStore.createGroup('')
  await refreshDebounced()
  if (folderView.value) {
    newFolderId.value = group.id
    folderPage.value = Math.floor(
      (positions.value.get(folderKey(group.id)) ?? 0) / slotsPerPage.value,
    )
    await nextTick()
    folder.value = group.id
    return
  }
  selectGroup(group.id)
  nextTick(() => groupNameRefs.get(group.id)?.beginEdit())
}

async function updateCategoryGroupOrder(groups: QuickLinkGroup[]) {
  const changed = await quickLinksStore.reorderGroups(groups.map((group) => group.id))
  if (!changed) return
  await refreshDebounced()
}

function openGroupCtxMenu(event: MouseEvent | PointerEvent, groupId: string) {
  const group = userGroups.value.find((item) => item.id === groupId)
  if (!group) return
  openedMenuCloseFn.value?.()
  groupCtxMenuRef.value?.open(event, group)
  openedMenuCloseFn.value = () => groupCtxMenuRef.value?.close()
}

async function moveGroup(group: QuickLinkGroup, direction: -1 | 1) {
  const groups = userGroups.value.slice()
  const index = groups.findIndex((item) => item.id === group.id)
  const targetIndex = index + direction
  if (index < 0 || targetIndex < 0 || targetIndex >= groups.length) return
  groups.splice(index, 1)
  groups.splice(targetIndex, 0, group)
  await updateCategoryGroupOrder(groups)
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

function openCtxMenu(event: MouseEvent | PointerEvent, item: DisplayItem): void {
  // 关闭上一个
  if (openedMenuCloseFn.value) {
    openedMenuCloseFn.value()
  }
  ctxMenuRef.value?.open(event, item)
  openedMenuCloseFn.value = () => ctxMenuRef.value?.close()
}

const { pinToGroup, moveToGroup, renameGroup, confirmDeleteGroup } = useQuickLinkGroupActions({
  groupSelectDialogRef,
  refresh: refreshDebounced,
  t: (key: string, options: Record<string, unknown> = {}) => t(`newtab:${key}`, options),
  afterDelete: () => selectGroup(quickLinksStore.groups[0]?.id ?? DEFAULT_QUICK_LINK_GROUP_ID),
})

// 切换页面时重置并关闭已打开的菜单
watch(
  () => currentPage.value,
  () => {
    if (openedMenuCloseFn.value) {
      openedMenuCloseFn.value()
      openedMenuCloseFn.value = null
    }
  },
)

// 网格解算
const grid = computed(() => {
  if (folderPaging.value) {
    if (folderPageCount.value > 1) return { cols: maxFitCols.value, rows: maxFitRows.value }
    return solveGridColumnFirst(folderItemCount.value, maxFitCols.value, maxFitRows.value)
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

const quickLinksContainerRef = useTemplateRef('quickLinksContainerRef')
const prevPageContainerRef = useTemplateRef('prevPageContainerRef')
const currentPageContainerRef = ref<HTMLElement | null>(null)
const nextPageContainerRef = useTemplateRef('nextPageContainerRef')

function setCurrentPageContainerRef(el: unknown) {
  if (el instanceof HTMLElement) {
    currentPageContainerRef.value = el
  } else if (
    el !== null &&
    typeof el === 'object' &&
    '$el' in el &&
    el.$el instanceof HTMLElement
  ) {
    currentPageContainerRef.value = el.$el
  } else {
    currentPageContainerRef.value = null
  }
}

function refresh() {
  // 刷新时重置打开的菜单，防止布局或数据变化导致索引失效
  if (openedMenuCloseFn.value) {
    openedMenuCloseFn.value()
    openedMenuCloseFn.value = null
  }
}

const activeDndData = shallowRef<QuickLinkDndData | null>(null)
const edgePageSwitch = createDelayedTargetSwitch()
let edgeSwitchOccurred = false

const clearEdgeSwitchTimer = edgePageSwitch.clear

function getItemGroupSize(groupId: string) {
  if (!settings.quickLinks.grouping) return quickLinksStore.items.length
  return quickLinksStore.getGroupItemCount(groupId)
}

async function moveCategoryGroup(fromIndex: number, toIndex: number) {
  if (fromIndex === toIndex) return
  const nextGroups = userGroups.value.slice()
  const [group] = nextGroups.splice(fromIndex, 1)
  if (!group) return
  nextGroups.splice(Math.max(0, Math.min(toIndex, nextGroups.length)), 0, group)
  await updateCategoryGroupOrder(nextGroups)
}

function scheduleFolderPageSwitch(point: { x: number; y: number } | null) {
  const rect = (folderRootGrid.value?.[0]?.$el as HTMLElement | undefined)?.getBoundingClientRect()
  if (
    !folderPaging.value ||
    folder.value ||
    !point ||
    !rect ||
    folderPageCount.value <= 1 ||
    point.y < rect.top ||
    point.y > rect.bottom
  ) {
    clearEdgeSwitchTimer()
    return
  }
  const threshold = 36
  const target =
    point.x < rect.left + threshold
      ? folderPage.value - 1
      : point.x > rect.right - threshold
        ? folderPage.value + 1
        : folderPage.value
  if (target < 0 || target >= folderPageCount.value || target === folderPage.value) {
    clearEdgeSwitchTimer()
    return
  }
  edgePageSwitch.schedule(target, () => {
    folderPage.value = target
  })
}

function scheduleEdgePageSwitch(point: { x: number; y: number } | null) {
  if (!point || scrollView.value || !settings.quickLinks.paging || isAnimating.value) {
    clearEdgeSwitchTimer()
    return
  }

  const rect = quickLinksContainerRef.value?.getBoundingClientRect()
  if (!rect) {
    clearEdgeSwitchTimer()
    return
  }

  const threshold = 48
  let target: number | null = null
  if (point.x - rect.left < threshold) {
    if (currentPage.value > 0) target = currentPage.value - 1
    else if (allowPageLoop.value) target = totalPages.value - 1
  } else if (rect.right - point.x < threshold) {
    if (currentPage.value < totalPages.value - 1) target = currentPage.value + 1
    else if (allowPageLoop.value) target = 0
  }

  if (target === null || target === currentPage.value) {
    clearEdgeSwitchTimer()
    return
  }
  edgePageSwitch.schedule(target, () => {
    goToPage(target)
    edgeSwitchOccurred = true
  })
}

function getQuickLinkMoveTarget(
  source: Extract<QuickLinkDndData, { kind: 'quick-link' }>,
  target: QuickLinkDndData | null,
  sortableMove: ReturnType<typeof getSortableMoveState>,
) {
  const currentPage = currentPageData.value
  const isStalePagedTarget =
    !scrollView.value &&
    (target?.kind === 'quick-link' || target?.kind === 'quick-link-container') &&
    currentPage &&
    (target.groupId !== currentPage.groupId || target.pageIndex !== currentPage.pageInGroup)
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

async function handleQuickLinkDragStart(event: DragStartEvent) {
  if (scrollView.value) scrollDnd.start(event)
  const data = getDndData(event.operation.source)
  activeDndData.value = data
  isDragging.value = data?.kind === 'quick-link' || data?.kind === 'quick-link-group'
  edgeSwitchOccurred = false
  if (openedMenuCloseFn.value) {
    openedMenuCloseFn.value()
    openedMenuCloseFn.value = null
  }
}

function handleQuickLinkDragMove(event: DragMoveEvent) {
  if (scrollView.value) {
    if (folderPaging.value) scheduleFolderPageSwitch(getPointerClientPoint(event))
    scrollDnd.move(event)
    return
  }
  scheduleEdgePageSwitch(getPointerClientPoint(event))
}

function handleQuickLinkDragOver(event: DragOverEvent) {
  const source = getDndData(event.operation.source)
  const target = getDndData(event.operation.target)
  if (!source || source.source !== 'quick-links') {
    event.preventDefault()
    return
  }
  if (source.kind === 'quick-link-group' && target?.kind !== 'quick-link-group') {
    event.preventDefault()
  }
  if (
    source.kind === 'quick-link' &&
    source.origin !== 'top-sites' &&
    target?.kind === 'quick-link-group'
  ) {
    event.preventDefault()
  }
}

async function handleQuickLinkDragEnd(event: DragEndEvent) {
  let shouldRemountDnd = false
  const virtualDrop = scrollView.value ? event.suspend() : null

  try {
    clearEdgeSwitchTimer()
    isDragging.value = false

    const source = activeDndData.value ?? getDndData(event.operation.source)
    const target = getDndData(event.operation.target)
    const sortableMove = getSortableMoveState(event.operation.source)

    if (!source || event.canceled || source.source !== 'quick-links') {
      return
    }

    const mixed = folderView.value && scrollDnd.mixedDestination(event)
    if (mixed) return await moveFolderItem(mixed.key, mixed.slot)
    if (folderView.value && source.kind === 'quick-link-group') return

    if (source.kind === 'quick-link-group') {
      if (target?.kind === 'quick-link-group' || sortableMove.toSortableIndex !== undefined) {
        await moveCategoryGroup(
          source.storeIndex,
          sortableMove.toSortableIndex ?? target?.storeIndex ?? source.storeIndex,
        )
      }
      return
    }

    if (source.kind !== 'quick-link') return
    shouldRemountDnd = source.origin === 'top-sites'
    const moveTarget = scrollView.value
      ? scrollDnd.destination(event)
      : getQuickLinkMoveTarget(source, target, sortableMove)
    if (!moveTarget) return

    try {
      const changed = await persistQuickLinkDndMove({
        store: quickLinksStore,
        grouping: settings.quickLinks.grouping,
        source,
        moveTarget,
      })
      if (source.origin === 'top-sites' || changed) refresh()
    } catch (error) {
      console.error('[quick-links] Failed to persist drag order:', error)
      ElMessage.error(t('quickLinks.reorderFailed'))
      await refreshDebounced()
    }
  } finally {
    clearEdgeSwitchTimer()
    isDragging.value = false
    activeDndData.value = null
    resetPagingTransition()
    if (shouldRemountDnd || edgeSwitchOccurred) {
      dndRenderKey.value++
    }
    edgeSwitchOccurred = false
    if (virtualDrop) {
      await nextTick()
      virtualDrop.abort()
      await scrollDnd.finish()
    }
  }
}

function handleQuickLinkTouchMenu(event: PointerEvent, data: QuickLinkDndData) {
  if (data.kind !== 'quick-link') return
  openCtxMenu(event, toQuickLinkDisplayItem(data, settings.quickLinks.grouping))
}

// 设置滑动手势支持（绑定到 slide-viewport，以便切换时能切换 overflow）
setupSwipe(
  quickLinksContainerRef,
  prevPageContainerRef,
  currentPageContainerRef,
  nextPageContainerRef,
  isDragging,
  computed(() => settings.quickLinks.paging && !scrollView.value),
)

// 开始拖拽时关闭已打开的菜单
watch(isDragging, (dragging) => {
  if (dragging && openedMenuCloseFn.value) {
    openedMenuCloseFn.value()
    openedMenuCloseFn.value = null
  }
})

useEventListener(
  currentPageContainerRef,
  'wheel',
  (evt: WheelEvent) => {
    if (isDragging.value || scrollView.value || !settings.quickLinks.paging) return
    if (evt.deltaY < 0 || evt.deltaX < 0) {
      // 向上滚动，上一页
      prevPage()
    } else if (evt.deltaY > 0 || evt.deltaX > 0) {
      // 向下滚动，下一页
      nextPage()
    }
  },
  { passive: true },
)

watch(
  () => [
    settings.quickLinks.layout.columns,
    settings.quickLinks.layout.rows,
    settings.quickLinks.iconSize,
    settings.quickLinks.spacing.itemGapX,
    settings.quickLinks.spacing.itemGapY,
    settings.quickLinks.paging,
    scrollView.value,
  ],
  async () => {
    await refreshDebounced()
  },
)

watch(
  () => scrollView.value,
  (enabled) => {
    if (!enabled) return
    noTransition.value = true
    currentPage.value = 0
    nextTick(() => {
      noTransition.value = false
    })
  },
)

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

onBeforeUnmount(() => {
  clearEdgeSwitchTimer()
})

watch(
  () => settings.quickLinks.topSites,
  () => {
    refreshDebounced()
  },
)

watch(
  () => settings.quickLinks.grouping,
  async () => {
    await refreshDebounced()
  },
)

const isHideQuickLink = computed(() => {
  if (!props.ready) {
    return '0'
  }

  if (!focusStore.isFocused) {
    return '1'
  }

  return settings.quickLinks.showOnSearchFocus ? '1' : '0'
})

// 提取容器通用class（避免模板中重复）
const containerBaseClasses = computed(() => [
  settings.quickLinks.style.shadow ? 'quick-links__container--item-shadow' : undefined,
  settings.quickLinks.title.whiteInLightMode ? 'quick-links__container--white-in-light' : undefined,
])

// 容器动画class
const containerAnimationClasses = computed(() => ({
  'quick-links__container--slide-left': slideDirection.value === 'left',
  'quick-links__container--slide-right': slideDirection.value === 'right',
  'quick-links__container--no-transition': noTransition.value,
}))

// 容器通用style
const containerGridStyle = computed(() => ({
  gridTemplateColumns: `repeat(${displayColumns.value}, 1fr)`,
  gridTemplateRows: `repeat(${displayRows.value}, 1fr)`,
  gridGap: `${settings.quickLinks.spacing.itemGapY}px ${settings.quickLinks.spacing.itemGapX}px`,
  '--icon_size': `${settings.quickLinks.iconSize}px`,
  '--icon_ratio': `${settings.quickLinks.iconRatio}`,
  '--icon_border_radius': `${settings.quickLinks.iconBorderRadius}%`,
}))

const scrollGridStyle = computed(() => ({
  gridTemplateColumns: `repeat(${displayColumns.value}, 1fr)`,
  gridGap: `${settings.quickLinks.spacing.itemGapY}px ${settings.quickLinks.spacing.itemGapX}px`,
  '--icon_size': `${settings.quickLinks.iconSize}px`,
  '--icon_ratio': `${settings.quickLinks.iconRatio}`,
  '--icon_border_radius': `${settings.quickLinks.iconBorderRadius}%`,
}))

const categoryPerf = usePerfClasses(() => ({
  transparent: settings.perf.quickLinks.transparent,
  transparency: settings.perf.quickLinks.transparency,
  blur: settings.perf.quickLinks.blur,
}))

const categoryClass = categoryPerf('quick-links__category')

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
    e.isComposing ||
    e.keyCode === 229 ||
    e.defaultPrevented ||
    isDragging.value ||
    document.querySelector('.quick-folder-layer')?.checkVisibility() ||
    document.querySelector('.quick-link-group-select-dialog')?.checkVisibility() ||
    Object.values(dialogs.states).some((d) => d.visible)
  )
    return
  if (
    dialogs.launchpadVisible.value ||
    document.querySelector('.el-dropdown__popper:not([aria-hidden="true"])')?.checkVisibility()
  )
    return
  if (folder.value) folder.value = undefined
  else if (batchEditing.value) batchEditing.value = false
  else return
  e.preventDefault()
})
defineExpose({ refresh, getActiveGroupId })
</script>

<template>
  <section
    class="quick-links"
    @contextmenu="openAreaMenu"
    :aria-label="t('settings:quickLinks.title')"
    :class="{
      'quick-links--scroll': scrollView && !folderPaging,
      'quick-links--dragging': isDragging,
    }"
    :style="{
      opacity: isHideQuickLink,
      // paddingTop: `${settings.quickLinks.marginTop / 2}px`,
      marginTop: height > 500 ? `${settings.quickLinks.marginTop / 2}px` : undefined,
    }"
  >
    <DragDropProvider
      :key="dndRenderKey"
      :sensors="scrollView ? virtualQuickLinkDndSensors : quickLinkDndSensors"
      @dragStart="handleQuickLinkDragStart"
      @dragMove="handleQuickLinkDragMove"
      @dragOver="handleQuickLinkDragOver"
      @dragEnd="handleQuickLinkDragEnd"
    >
      <div class="quick-links__wrapper" :class="containerBaseClasses">
        <div v-if="scrollView" :class="{ 'quick-links__wrapper-inner': folderPaging }">
          <button
            v-if="folderPaging && folderPageCount > 1 && !isOnlyTouchDevice"
            type="button"
            class="quick-links__nav-btn--prev"
            :aria-label="t('newtab:a11y.previousPage')"
            :class="[
              {
                'quick-links__nav-btn--disabled':
                  folderPagination.isAnimating.value || (!allowPageLoop && folderPage === 0),
              },
              navBtnPerfClass,
            ]"
            :disabled="folderPagination.isAnimating.value || (!allowPageLoop && folderPage === 0)"
            @click="folderPagination.prevPage()"
          >
            <el-icon :size="20"><chevron-left20-filled /></el-icon>
          </button>
          <div :style="folderPaging ? { overflow: 'hidden' } : undefined">
            <div ref="folderViewportRef" :class="{ 'quick-links__slide-viewport': folderPaging }">
              <div :class="{ 'quick-links__slide-track': folderPaging }">
                <div
                  v-if="folderPaging"
                  ref="folderPrevRef"
                  class="quick-links__container quick-links__container--page quick-links__container--prev"
                  :class="[
                    ...containerBaseClasses,
                    folderAnimationClasses,
                    {
                      'quick-links__container--placeholder':
                        folderPage === 0 && folderPagination.preloadTargetPage.value === null,
                    },
                  ]"
                  :style="containerGridStyle"
                  aria-hidden="true"
                >
                  <quick-link-folder-page-preview
                    :entries="
                      folderPageEntries(folderPagination.preloadTargetPage.value ?? folderPage - 1)
                    "
                    :presentation="quickLinkItemPresentation"
                  />
                </div>
                <div
                  ref="folderCurrentRef"
                  :class="
                    folderPaging
                      ? [
                          'quick-links__container',
                          'quick-links__container--page',
                          'quick-links__container--current',
                          ...containerBaseClasses,
                          folderAnimationClasses,
                        ]
                      : 'quick-links__scroll'
                  "
                  :style="folderPaging ? containerGridStyle : undefined"
                >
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
                      @delete="
                        confirmDeleteGroup(userGroups.find((g) => g.id === section.groupId)!)
                      "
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
                            section.groupId === DEFAULT_QUICK_LINK_GROUP_ID
                              ? 'folderRootGrid'
                              : undefined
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
                              : []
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
                            (!folder || section.groupId !== folder) &&
                            !section.isTopSites &&
                            !settings.quickLinks.hideAddButton
                          "
                          :id="
                            quickLinkContainerDndId(
                              'quick-links',
                              getDisplayGroupId(section.groupId),
                            )
                          "
                          class="quick-links__container quick-links__scroll-grid"
                          :class="containerBaseClasses"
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
                          :data="{
                            kind: 'quick-link-container',
                            source: 'quick-links',
                            groupId: getDisplayGroupId(section.groupId),
                            sortableIndex: section.sortableStoreIndexes.length,
                            storeIndex: getItemGroupSize(getDisplayGroupId(section.groupId)),
                          }"
                        >
                          <template #default="{ item }">
                            <quick-link-sortable-item
                              :id="virtualItemKey(item)"
                              manual
                              :index="getItemSortableIndex(item)"
                              :group="getItemDndGroupId(item, section.groupId)"
                              :disabled="getItemDndDisabled(item)"
                              :data="{
                                kind: 'quick-link',
                                id: item.id,
                                source: 'quick-links',
                                groupId: getItemDndGroupId(item, section.groupId),
                                sortableIndex: getItemSortableIndex(item),
                                storeIndex: item.originalIndex,
                                url: item.url,
                                title: item.title,
                                favicon: item.favicon,
                                icon: item.icon,
                                appId: item.appId,
                                isPinned: item.isPinned,
                                origin: getItemDndOrigin(item),
                              }"
                              :title="item.title"
                              @touch-menu="handleQuickLinkTouchMenu"
                            >
                              <folder-link
                                v-if="folder && section.groupId === folder"
                                :item="item"
                                :open-in-new-tab="settings.quickLinks.openInNewTab"
                                :editing="batchEditing"
                                @edit="editBatchLink"
                                @remove="removeBatchLink"
                                @menu="openCtxMenu"
                              />
                              <quick-link-item
                                v-else
                                keyboard-drag
                                :url="item.url"
                                :title="item.title"
                                :favicon="item.favicon"
                                :icon="item.icon"
                                :app-id="item.appId"
                                :pined="item.isPinned"
                                :editing="batchEditing && !!item.id && !item.appId"
                                :on-edit="(e) => editBatchLink(e, item.id)"
                                :on-remove="() => item.id && removeBatchLink(item.id)"
                                :presentation="quickLinkItemPresentation"
                                :on-context-menu="(e) => openCtxMenu(e, item)"
                                :tabindex="focusStore.isFocused ? -1 : 0"
                              />
                            </quick-link-sortable-item>
                          </template>
                          <template #extra="{ position, pageStart, pageEnd }"
                            ><quick-link-folders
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
                          /></template>
                          <template #add>
                            <add-quick-link
                              v-if="!section.isTopSites && !settings.quickLinks.hideAddButton"
                              :presentation="quickLinkItemPresentation"
                              :show-button="true"
                              :on-open="() => openAddQuickLinkForSection(section)"
                            />
                          </template>
                        </quick-link-virtual-grid>
                      </section>
                    </quick-link-folder-layer>
                  </template>
                </div>
                <div
                  v-if="folderPaging"
                  ref="folderNextRef"
                  class="quick-links__container quick-links__container--page quick-links__container--next"
                  :class="[
                    ...containerBaseClasses,
                    folderAnimationClasses,
                    {
                      'quick-links__container--placeholder':
                        folderPage === folderPageCount - 1 &&
                        folderPagination.preloadTargetPage.value === null,
                    },
                  ]"
                  :style="containerGridStyle"
                  aria-hidden="true"
                >
                  <quick-link-folder-page-preview
                    :entries="
                      folderPageEntries(folderPagination.preloadTargetPage.value ?? folderPage + 1)
                    "
                    :presentation="quickLinkItemPresentation"
                  />
                </div>
              </div>
            </div>
          </div>
          <button
            v-if="folderPaging && folderPageCount > 1 && !isOnlyTouchDevice"
            type="button"
            class="quick-links__nav-btn--next"
            :aria-label="t('newtab:a11y.nextPage')"
            :class="[
              {
                'quick-links__nav-btn--disabled':
                  folderPagination.isAnimating.value ||
                  (!allowPageLoop && folderPage === folderPageCount - 1),
              },
              navBtnPerfClass,
            ]"
            :disabled="
              folderPagination.isAnimating.value ||
              (!allowPageLoop && folderPage === folderPageCount - 1)
            "
            @click="folderPagination.nextPage()"
          >
            <el-icon :size="20"><chevron-right20-filled /></el-icon>
          </button>
        </div>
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
            v-if="settings.quickLinks.topSites"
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
        <div v-if="!scrollView" class="quick-links__wrapper-inner">
          <!-- 左翻页按钮 -->
          <button
            v-if="showPagination && !isOnlyTouchDevice"
            type="button"
            class="quick-links__nav-btn--prev"
            :aria-label="t('newtab:a11y.previousPage')"
            :class="[
              {
                'quick-links__nav-btn--disabled':
                  isAnimating || (!allowPageLoop && currentPage === 0),
              },
              navBtnPerfClass,
            ]"
            :disabled="isAnimating || (!allowPageLoop && currentPage === 0)"
            @click="prevPage"
          >
            <el-icon :size="20">
              <chevron-left20-filled />
            </el-icon>
          </button>
          <div style="overflow: hidden">
            <!-- 滑动轨道容器 -->
            <div ref="quickLinksContainerRef" class="quick-links__slide-viewport">
              <div class="quick-links__slide-track">
                <!-- 前一页 -->
                <div
                  v-if="currentPage > 0 || preloadTargetPage !== null"
                  ref="prevPageContainerRef"
                  class="quick-links__container quick-links__container--page quick-links__container--prev"
                  :class="containerAnimationClasses"
                  :style="containerGridStyle"
                >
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
                    :url="item.url"
                    :title="item.title"
                    :favicon="item.favicon"
                    :icon="item.icon"
                    :app-id="item.appId"
                    :pined="item.isPinned"
                    :editing="batchEditing && !!item.id && !item.appId"
                    :on-edit="(e) => editBatchLink(e, item.id)"
                    :on-remove="() => item.id && removeBatchLink(item.id)"
                    :presentation="quickLinkItemPresentation"
                    :on-context-menu="(e) => openCtxMenu(e, item)"
                  />
                  <add-quick-link
                    v-if="showPrevPageAddButton"
                    :key="`${prevPageData?.key ?? 'prev'}-add`"
                    :presentation="quickLinkItemPresentation"
                    :show-button="true"
                    :tabindex="false"
                    :on-open="openAddQuickLink"
                  />
                </div>
                <!-- 前一页占位（当没有前一页时） -->
                <div
                  v-else
                  class="quick-links__container quick-links__container--page quick-links__container--prev quick-links__container--placeholder"
                ></div>

                <!-- 当前页 -->
                <quick-link-drop-target
                  :ref="setCurrentPageContainerRef"
                  :id="
                    quickLinkContainerDndId(
                      'quick-links',
                      getDisplayGroupId(currentPageData?.groupId),
                      currentPageData?.pageInGroup,
                    )
                  "
                  class="quick-links__container quick-links__container--page quick-links__container--current"
                  :class="[...containerBaseClasses, containerAnimationClasses]"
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
                      settings.quickLinks.showOnSearchFocus || !focusStore.isFocused
                        ? 'auto'
                        : 'none',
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
                      :data="{
                        kind: 'quick-link',
                        source: 'quick-links',
                        groupId: getItemDndGroupId(item, currentPageData?.groupId),
                        sortableIndex: getItemSortableIndex(item),
                        storeIndex: item.originalIndex,
                        url: item.url,
                        title: item.title,
                        favicon: item.favicon,
                        icon: item.icon,
                        appId: item.appId,
                        isPinned: item.isPinned,
                        origin: getItemDndOrigin(item),
                        pageIndex: currentPageData?.pageInGroup,
                      }"
                      @touch-menu="handleQuickLinkTouchMenu"
                    >
                      <quick-link-item
                        :url="item.url"
                        :title="item.title"
                        :favicon="item.favicon"
                        :icon="item.icon"
                        :app-id="item.appId"
                        :pined="item.isPinned"
                        :editing="batchEditing && !!item.id && !item.appId"
                        :on-edit="(e) => editBatchLink(e, item.id)"
                        :on-remove="() => item.id && removeBatchLink(item.id)"
                        :presentation="quickLinkItemPresentation"
                        :on-context-menu="(e) => openCtxMenu(e, item)"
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

                <!-- 后一页 -->
                <div
                  v-if="currentPage < totalPages - 1 || preloadTargetPage !== null"
                  ref="nextPageContainerRef"
                  class="quick-links__container quick-links__container--page quick-links__container--next"
                  :class="[...containerBaseClasses, containerAnimationClasses]"
                  :style="containerGridStyle"
                >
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
                    :url="item.url"
                    :title="item.title"
                    :favicon="item.favicon"
                    :icon="item.icon"
                    :app-id="item.appId"
                    :pined="item.isPinned"
                    :editing="batchEditing && !!item.id && !item.appId"
                    :on-edit="(e) => editBatchLink(e, item.id)"
                    :on-remove="() => item.id && removeBatchLink(item.id)"
                    :presentation="quickLinkItemPresentation"
                    :on-context-menu="(e) => openCtxMenu(e, item)"
                  />
                  <add-quick-link
                    v-if="showNextPageAddButton"
                    :key="`${nextPageData?.key ?? 'next'}-add`"
                    :presentation="quickLinkItemPresentation"
                    :show-button="true"
                    :tabindex="false"
                    :on-open="openAddQuickLink"
                  />
                </div>
                <!-- 后一页占位（当没有后一页时） -->
                <div
                  v-else
                  class="quick-links__container quick-links__container--page quick-links__container--next quick-links__container--placeholder"
                ></div>
              </div>
            </div>
          </div>
          <!-- 右翻页按钮 -->
          <button
            v-if="showPagination && !isOnlyTouchDevice"
            type="button"
            class="quick-links__nav-btn--next"
            :aria-label="t('newtab:a11y.nextPage')"
            :class="[
              {
                'quick-links__nav-btn--disabled':
                  isAnimating || (!allowPageLoop && currentPage === totalPages - 1),
              },
              navBtnPerfClass,
            ]"
            :disabled="isAnimating || (!allowPageLoop && currentPage === totalPages - 1)"
            @click="nextPage"
          >
            <el-icon :size="20">
              <chevron-right20-filled />
            </el-icon>
          </button>
        </div>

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

      <DragOverlay :drop-animation="null">
        <quick-link-drag-overlay
          :data="activeDndData"
          :folder="
            folderView && activeDndData?.kind === 'quick-link-group'
              ? folders.find((g) => g.id === activeDndData?.groupId)
              : undefined
          "
        />
      </DragOverlay>
    </DragDropProvider>

    <!-- 共享右键菜单 -->
    <quick-link-context-menu
      :on-create-group="createGroupInline"
      :on-batch-edit="() => (batchEditing = true)"
      ref="ctxMenuRef"
      :refresh-fn="refreshDebounced"
      :on-pin="pinToGroup"
      :on-move="moveToGroup"
      :popper-class="popperClass"
      show-edit
      show-move
    />
    <quick-link-group-select-dialog ref="groupSelectDialogRef" />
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
