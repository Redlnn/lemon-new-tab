<script setup lang="ts">
import { useDebounceFn, useElementSize, useEventListener, useTimeoutFn } from '@vueuse/core'

import {
  DragDropProvider,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from '@dnd-kit/vue'
import { openBrowserInternalUrl } from '@platform/runtime'
import type { DropdownInstance, ScrollbarInstance } from 'element-plus'
import { useTranslation } from 'i18next-vue'
import Dismiss12Regular from '~icons/fluent/dismiss-12-regular'
import Pin12Regular from '~icons/fluent/pin-12-regular'
import EditOutlined from '~icons/ic/outline-edit'
import ChecklistRound from '~icons/ic/round-checklist'
import ContentCopyRound from '~icons/ic/round-content-copy'
import DeleteOutlineRound from '~icons/ic/round-delete-outline'
import OpenInNewRound from '~icons/ic/round-open-in-new'
import SearchRound from '~icons/ic/round-search'

import { browser, type Browser } from 'wxt/browser'

import { SortMode } from '@/shared/enums'
import { IS_CHROMIUM } from '@/shared/env'
import { useQuickLinksStore } from '@/shared/quickLinks'
import { useSettingsStore } from '@/shared/settings'
import { isBrowserNavigableUrl, isValidUrl } from '@/shared/url'

import LinkMenuActions from '@newtab/components/LinkMenuActions.vue'
import { useAppDialogs } from '@newtab/composables/appDialogs'
import { useCompositionInput } from '@newtab/composables/useCompositionInput'
import { useImeAwareDialog } from '@newtab/composables/useImeAwareDialog'
import usePerfClasses from '@newtab/composables/usePerfClasses'
import { useVirtualContextMenu } from '@newtab/composables/useVirtualContextMenu'
import { useVisualWindowSize } from '@newtab/composables/useVisualWindowSize'
import { BOOKMARK_ACTIVE_MAP, GET_ACTIVE_QUICK_LINK_GROUP_ID } from '@newtab/shared/keys'
import { openLinkUrl } from '@newtab/shared/linkNavigation'
import { prefersReducedMotion } from '@newtab/shared/motion'
import { isOnlyTouchDevice } from '@newtab/shared/touch'

import { useBookmarkStore } from './bookmarks'
import BookmarkEditDialog from './components/BookmarkEditDialog.vue'
import BookmarkItem from './components/BookmarkItem.vue'
import { provideBookmarkItemContext } from './composables/bookmarkItemContext'
import {
  createBookmarkDropPreview,
  getBookmarkDndData,
  resolveBookmarkMoveDestination,
  type BookmarkDropPreview,
} from './composables/useBookmarkDnd'
import { useBookmarkSelection } from './composables/useBookmarkSelection'
import { BOOKMARK_SORT_MODE_OPTIONS } from './sortOptions'
import {
  BOOKMARK_ROW_HEIGHT,
  createBookmarkExpandedSets,
  flattenVisibleBookmarkTree,
  getBookmarkVirtualRange,
} from './virtualTree'

const opened = defineModel<boolean>({ required: true })
const { isComposing: isImeComposing } = useImeAwareDialog()

const { t } = useTranslation()
const dialogs = useAppDialogs()
const settings = useSettingsStore()
const quickLinksStore = useQuickLinksStore()
const getActiveQuickLinkGroupId = inject(GET_ACTIVE_QUICK_LINK_GROUP_ID)

const perf = usePerfClasses(() => settings.perf.bookmark)

const bookmarkPerfClass = perf('bookmark')
const bookmarkMenuPopperClass = perf('context-menu-popper', {
  extra: 'context-menu-popper--bookmark',
})

const store = useBookmarkStore()
store._setSortMode(settings.bookmark.defaultSortMode)

const { width: windowWidth } = useVisualWindowSize()
const isFullWidthDrawer = computed(() => windowWidth.value <= 600)
const drawerWidth = ref(settings.bookmark.drawerWidth)
const SELECT_BAR_BOTTOM_PADDING = 76
const canShowTree = computed(() => isFullWidthDrawer.value || drawerWidth.value >= 360)
const editDialogRef = ref<InstanceType<typeof BookmarkEditDialog>>()
const isBatchAdding = ref(false)
const isBatchDeleting = ref(false)
const isBatchOperating = computed(() => isBatchAdding.value || isBatchDeleting.value)
const isModalOpen = ref(false)
// 与 .bookmark-tree-move 的 var(--el-transition-duration) (300ms) 对齐，避免提前截断位移动画
const TREE_ANIMATION_DURATION_MS = 300
const animateTreeChanges = ref(false)
const { start: finishTreeAnimationLater, stop: stopTreeAnimation } = useTimeoutFn(
  () => (animateTreeChanges.value = false),
  TREE_ANIMATION_DURATION_MS,
  { immediate: false },
)
const draggedNodeId = ref<string | null>(null)
const dropPreview = ref<BookmarkDropPreview | null>(null)
// 一次移动可能收到多次原生/Worker 刷新；同一浏览上下文中保留用户当前视图。
let preserveMoveView = false

interface BookmarkMenuTarget {
  id: string
  url?: string
  depth: number
  favicon: string
}

const menuDropdownRef = useTemplateRef<DropdownInstance>('menuDropdownRef')
const {
  triggerRef: menuTriggerRef,
  target: menuTarget,
  open: openVirtualMenu,
  close: closeOpenedMenu,
} = useVirtualContextMenu<BookmarkMenuTarget>(menuDropdownRef)
const menuNode = computed(() =>
  menuTarget.value ? store.getBookmarkNode(menuTarget.value.id) : null,
)
watch(menuNode, (node) => {
  if (menuTarget.value && !node) closeOpenedMenu()
})
const menuIsFolder = computed(() => Boolean(menuNode.value?.children))
const menuIsTopLevel = computed(() => (menuTarget.value?.depth ?? 1) === 1)
const menuExpandeds = computed(() => {
  const depth = menuTarget.value?.depth
  return depth === undefined ? [] : (activeMap.value[depth] ?? [])
})
const menuCanCollapseOther = computed(() => {
  const target = menuTarget.value
  if (!target || !menuIsFolder.value) return false
  const list = menuExpandeds.value
  if (list.length === 0) return false
  return !(list.length === 1 && list[0] === String(target.id))
})

function openBookmarkMenu(payload: {
  node: Browser.bookmarks.BookmarkTreeNode
  depth: number
  favicon: string
  event: MouseEvent | TouchEvent | PointerEvent
}) {
  openVirtualMenu(
    {
      id: payload.node.id,
      url: payload.node.url,
      depth: payload.depth,
      favicon: payload.favicon,
    },
    payload.event,
  )
}

function openMenuLinkInNewTab(url: string) {
  openLinkUrl(url, '_blank')
}

const browserBookmarkManagerUrl = IS_CHROMIUM
  ? import.meta.env.EDGE || /\bEdg\//.test(navigator.userAgent)
    ? 'edge://favorites/'
    : 'chrome://bookmarks/'
  : null

function openBrowserBookmarkManager() {
  if (!browserBookmarkManagerUrl) return
  void openBrowserInternalUrl(browserBookmarkManagerUrl, 'new-tab')
}

async function addMenuTargetToQuickLinks() {
  const target = menuTarget.value
  const node = menuNode.value
  if (!target || !node?.url || !isValidUrl(node.url)) {
    closeOpenedMenu()
    return
  }
  const matchedFavicon = target.url === node.url && target.favicon ? target.favicon : undefined
  const quickLink = {
    url: node.url,
    title: node.title || '',
    favicon: matchedFavicon,
    faviconSource: matchedFavicon ? ('automatic' as const) : undefined,
  }
  if (settings.quickLinks.grouping) {
    await quickLinksStore.init()
    const groupId = await dialogs.selectQuickLinkGroup({
      title: t(
        settings.quickLinks.folderView
          ? 'quickLinks.folders.selectPinTarget'
          : 'quickLinks.groups.selectPinTarget',
      ),
      currentGroupId: getActiveQuickLinkGroupId?.(),
    })
    if (!groupId) return
    await quickLinksStore.addQuickLinkToGroup(groupId, quickLink)
  } else {
    await quickLinksStore.addFlatQuickLink(quickLink)
  }
  ElMessage.success(t('ext:bookmark.added'))
}

function editMenuTarget() {
  const node = menuNode.value
  if (!node) {
    closeOpenedMenu()
    return
  }
  editDialogRef.value?.openEditDialog(node)
}

async function deleteMenuTarget() {
  const node = menuNode.value
  if (!node) {
    closeOpenedMenu()
    return
  }
  const { id, title, children } = node
  try {
    await ElMessageBox.confirm(
      children
        ? t('ext:bookmark.delete.confirmFolder', { name: title })
        : t('ext:bookmark.delete.confirm', { name: title }),
      t('common.warning'),
      {
        confirmButtonText: t('common.delete'),
        cancelButtonText: t('common.no'),
        type: 'warning',
      },
    )
  } catch {
    return
  }

  const latest = store.getBookmarkNode(id)
  if (!latest) return

  try {
    if (latest.children) {
      await browser.bookmarks.removeTree(id)
    } else {
      await browser.bookmarks.remove(id)
    }
    ElMessage.success(t('ext:bookmark.delete.success', { title: latest.title }))
  } catch (error) {
    console.error('Failed to delete bookmark:', error)
    ElMessage.error(t('ext:bookmark.delete.error'))
  }
}

function collapseMenuSiblings(all = false) {
  const target = menuTarget.value
  if (!target || !menuNode.value) {
    closeOpenedMenu()
    return
  }
  const { depth } = target
  const self = String(target.id)
  const list = activeMap.value[depth] ?? []

  if (all) {
    if (list.length !== 0) activeMap.value[depth] = []
    return
  }

  const next = list.includes(self) ? [self] : []
  if (list.length !== next.length || list[0] !== next[0]) {
    activeMap.value[depth] = next
  }
}

function onDrawerResize(_e: MouseEvent, size: number): void {
  drawerWidth.value = size
}

function onDrawerResizeEnd(_e: MouseEvent, size: number): void {
  drawerWidth.value = size
  settings.bookmark.drawerWidth = size
}

function handleDrawerOpen() {
  resetVirtualScroll()
}

function handleDrawerOpened() {
  syncVirtualScrollTop()
  store.setActive(true)
}

function handleDrawerClosed() {
  // closed 先于 model 更新，直接按关闭事件清理。
  updateStoreDebounced.cancel()
  stopTreeAnimation()
  animateTreeChanges.value = false
  preserveMoveView = false
  draggedNodeId.value = null
  dropPreview.value = null
  exitSelectMode()
  closeOpenedMenu()
  menuTarget.value = null
  searchQuery.value = ''
  resetVirtualScroll()
  if (store.searchQuery) {
    store.searchQuery = ''
    store.updateFilteredResult()
  } else {
    applyFirstMatchPath(store.firstMatchPath)
  }
}

onBeforeUnmount(() => store.dispose())

const searchQuery = ref('')
const { isComposing, handleCompositionStart, handleCompositionEnd } =
  useCompositionInput(handleInput)

const updateStoreDebounced = useDebounceFn(() => {
  // 搜索时关闭已打开的菜单
  closeOpenedMenu()
  store.searchQuery = searchQuery.value
  store.updateFilteredResult()
}, 200)
onScopeDispose(() => updateStoreDebounced.cancel())

function handleInput() {
  if (isComposing.value) {
    return
  }
  updateStoreDebounced()
}

// 控制不同深度层级的激活值（按深度索引），避免父子 collapse 共享同一数组导致冲突
const activeMap = ref<Record<number, string[]>>({})
provide(BOOKMARK_ACTIVE_MAP, activeMap)
const expandedSets = computed(() => createBookmarkExpandedSets(activeMap.value))

const virtualScrollbarRef = ref<ScrollbarInstance>()
const virtualViewportRef = computed(() => virtualScrollbarRef.value?.wrapRef)
const virtualScrollTop = ref(0)
const { height: virtualViewportHeight } = useElementSize(virtualViewportRef, {
  width: 0,
  height: 600,
})
const virtualRows = computed(() =>
  flattenVisibleBookmarkTree(store.filteredResult, expandedSets.value),
)
const {
  isSelectMode,
  selectedIds,
  selectedCount,
  folderSelectedCounts,
  getSelectedLinks,
  exitSelectMode,
  toggleSelectMode,
  clearSelection,
  setSelectedIds,
  toggleSelection,
} = useBookmarkSelection({
  tree: toRef(store, 'tree'),
  visibleRows: virtualRows,
  getNode: store.getBookmarkNode,
})
provideBookmarkItemContext({
  expandedSets,
  isSelectMode,
  selectedIds,
  folderSelectedCounts,
  toggleSelection,
})

const showSelectToggle = computed(
  () => canShowTree.value && (store.tree.length > 0 || isSelectMode.value),
)

watch(isSelectMode, (selecting) => {
  if (selecting) closeOpenedMenu()
})

watch(canShowTree, (visible) => {
  if (!visible && isSelectMode.value) exitSelectMode()
})

useEventListener(
  window,
  'keydown',
  (event: KeyboardEvent) => {
    if (
      event.key !== 'Escape' ||
      !opened.value ||
      !isSelectMode.value ||
      isImeComposing.value ||
      isModalOpen.value
    ) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    exitSelectMode()
  },
  { capture: true },
)

async function batchAddSelectedToQuickLinks() {
  if (isBatchOperating.value || selectedCount.value === 0) return

  const importableNodes: Browser.bookmarks.BookmarkTreeNode[] = []
  let invalidCount = 0
  for (const node of getSelectedLinks()) {
    if (!node.url || !isBrowserNavigableUrl(node.url)) {
      invalidCount++
      continue
    }
    importableNodes.push(node)
  }

  if (importableNodes.length === 0) {
    ElMessage.info(t('ext:bookmark.batchAdd.noValidLinks'))
    return
  }

  const quickLinks = importableNodes.map((node) => ({
    url: node.url!,
    title: node.title || '',
  }))
  const invalidSuffix =
    invalidCount > 0 ? t('ext:bookmark.batchAdd.invalidSuffix', { invalid: invalidCount }) : ''

  let targetGroupId: string | null = null
  if (settings.quickLinks.grouping) {
    await quickLinksStore.init()
    isModalOpen.value = true
    try {
      targetGroupId = await dialogs.selectQuickLinkGroup({
        title: t(
          settings.quickLinks.folderView
            ? 'ext:bookmark.batchAdd.selectFolderTarget'
            : 'ext:bookmark.batchAdd.selectGroupTarget',
          { count: importableNodes.length },
        ),
        currentGroupId: getActiveQuickLinkGroupId?.(),
        getHint: (groupId) => {
          const { added, skipped } = quickLinksStore.countQuickLinkBatchForGroup(
            groupId,
            quickLinks,
          )
          if (added === 0) {
            return `${t('ext:bookmark.batchAdd.hintAllSkipped', { skipped })}${invalidSuffix}`
          }
          if (skipped === 0) {
            return `${t('ext:bookmark.batchAdd.hintWillAdd', { added })}${invalidSuffix}`
          }
          return `${t('ext:bookmark.batchAdd.hintPartial', { added, skipped })}${invalidSuffix}`
        },
      })
    } finally {
      isModalOpen.value = false
    }
    if (!targetGroupId) return
  }

  isBatchAdding.value = true
  try {
    const result =
      settings.quickLinks.grouping && targetGroupId
        ? await quickLinksStore.addQuickLinksToGroup(targetGroupId, quickLinks)
        : await quickLinksStore.addFlatQuickLinks(quickLinks)

    if (result.added > 0 && result.skipped === 0) {
      ElMessage.success(
        `${t('ext:bookmark.batchAdd.added', { added: result.added })}${invalidSuffix}`,
      )
      exitSelectMode()
    } else if (result.added > 0) {
      ElMessage.success(
        `${t('ext:bookmark.batchAdd.partial', { added: result.added, skipped: result.skipped })}${invalidSuffix}`,
      )
      exitSelectMode()
    } else if (result.skipped > 0) {
      ElMessage.info(
        `${t('ext:bookmark.batchAdd.allSkipped', { skipped: result.skipped })}${invalidSuffix}`,
      )
    }
  } finally {
    isBatchAdding.value = false
  }
}

async function batchDeleteSelected() {
  if (isBatchOperating.value || selectedCount.value === 0) return

  const ids = getSelectedLinks().map((node) => node.id)
  if (ids.length === 0) return

  isModalOpen.value = true
  try {
    await ElMessageBox.confirm(
      t('ext:bookmark.batchDelete.confirm', { count: ids.length }),
      t('common.warning'),
      {
        confirmButtonText: t('common.delete'),
        cancelButtonText: t('common.no'),
        confirmButtonClass: 'el-button--danger',
        type: 'warning',
      },
    )
  } catch {
    return
  } finally {
    isModalOpen.value = false
  }

  isBatchDeleting.value = true
  preserveMoveView = true
  try {
    const { deleted, failed } = await store.removeBookmarks(ids)
    if (failed.length === 0) {
      ElMessage.success(t('ext:bookmark.batchDelete.success', { count: deleted.length }))
      exitSelectMode()
    } else if (deleted.length > 0) {
      ElMessage.warning(
        t('ext:bookmark.batchDelete.partial', { deleted: deleted.length, failed: failed.length }),
      )
      setSelectedIds(failed)
    } else {
      ElMessage.error(t('ext:bookmark.batchDelete.error'))
    }
  } finally {
    isBatchDeleting.value = false
  }
}

watch(
  activeMap,
  () => {
    if (!opened.value) return
    animateTreeChanges.value = true
    finishTreeAnimationLater()
  },
  { deep: true },
)
const virtualRange = computed(() =>
  getBookmarkVirtualRange(
    virtualRows.value.length,
    virtualScrollTop.value,
    virtualViewportHeight.value,
  ),
)
const draggedRow = computed(() => {
  const id = draggedNodeId.value
  return id ? virtualRows.value.find((row) => row.node.id === id) : undefined
})
const renderedRows = computed(() => {
  const { start, end } = virtualRange.value
  const rows = virtualRows.value.slice(start, end)
  const dragged = draggedRow.value
  if (!dragged) return rows
  if (dragged.index < start) rows.unshift(dragged)
  else if (dragged.index >= end) rows.push(dragged)
  return rows
})

watch(
  () => virtualRows.value.length,
  () => {
    nextTick(() => {
      const viewport = virtualViewportRef.value
      if (!viewport) return
      const maxScrollTop = Math.max(0, viewport.scrollHeight - viewport.clientHeight)
      if (viewport.scrollTop <= maxScrollTop) return
      virtualScrollbarRef.value?.setScrollTop(maxScrollTop)
      virtualScrollTop.value = maxScrollTop
      virtualScrollbarRef.value?.update()
    })
  },
)

function handleVirtualScroll({ scrollTop }: { scrollTop: number }) {
  virtualScrollTop.value = scrollTop
}

function syncVirtualScrollTop() {
  virtualScrollTop.value = virtualViewportRef.value?.scrollTop ?? 0
}

function resetVirtualScroll() {
  virtualScrollTop.value = 0
  virtualScrollbarRef.value?.setScrollTop(0)
  virtualScrollbarRef.value?.update()
}

watch(virtualViewportRef, (viewport) => {
  virtualScrollTop.value = viewport?.scrollTop ?? 0
})

watch(
  [searchQuery, () => store.sortMode],
  () => {
    preserveMoveView = false
  },
  { flush: 'sync' },
)

function applyFirstMatchPath(path: string[]) {
  activeMap.value = Object.fromEntries(path.map((id, index) => [index + 1, [id]]))
}

watch(
  () => store.firstMatchPath,
  (path) => {
    if (preserveMoveView) return
    resetVirtualScroll()
    applyFirstMatchPath(path)
  },
  { immediate: true },
)

function handleBookmarkDragStart(event: DragStartEvent) {
  const source = getBookmarkDndData(event.operation.source)
  draggedNodeId.value = source?.kind === 'bookmark-item' ? source.id : null
  dropPreview.value = null
  closeOpenedMenu()
}

function handleBookmarkDragMove(event: DragMoveEvent) {
  const source = getBookmarkDndData(event.operation.source)
  const target = getBookmarkDndData(event.operation.target)
  const preview = createBookmarkDropPreview(
    source,
    target,
    event.to?.y ?? event.operation.position.current.y,
    event.operation.target?.shape?.center.y,
  )

  dropPreview.value =
    preview &&
    source?.kind === 'bookmark-item' &&
    source.isFolder &&
    store.isBookmarkSelfOrDescendant(source.id, preview.parentId)
      ? null
      : preview
}

async function handleBookmarkDragEnd(event: DragEndEvent) {
  const preview = dropPreview.value
  dropPreview.value = null
  const source = getBookmarkDndData(event.operation.source)
  if (event.canceled || source?.kind !== 'bookmark-item' || !preview) {
    draggedNodeId.value = null
    return
  }
  if (searchQuery.value.trim() !== '' || store.sortMode !== SortMode.Original) {
    draggedNodeId.value = null
    return
  }
  if (source.index === undefined) {
    draggedNodeId.value = null
    return
  }

  const destination = resolveBookmarkMoveDestination({
    fromParentId: source.parentId,
    fromIndex: source.index,
    preview,
    getChildrenCount: store.getBookmarkChildrenCount,
  })
  if (source.parentId === destination.parentId && source.index === destination.index) {
    draggedNodeId.value = null
    return
  }

  const drop = event.suspend()
  preserveMoveView = true
  try {
    await store.moveBookmark(source.id, destination)
  } catch (error) {
    console.error(t('ext:bookmark.moveError'), error)
    ElNotification.error({
      title: t('ext:bookmark.moveError'),
      message: (error as Error).message || 'Unknown error.',
    })
    await store.loadBookmarks(true)
  } finally {
    await nextTick()
    drop.abort()
    draggedNodeId.value = null
  }
}
</script>

<template>
  <el-drawer
    v-model="opened"
    :direction="settings.bookmark.direction"
    :title="t('ext:bookmark.title')"
    :size="settings.bookmark.drawerWidth"
    class="noselect"
    :class="bookmarkPerfClass"
    append-to-body
    resizable
    @resize="onDrawerResize"
    @resize-end="onDrawerResizeEnd"
    @open="handleDrawerOpen"
    @close="store.setActive(false)"
    @opened="handleDrawerOpened"
    @closed="handleDrawerClosed"
    close-on-click-modal
    :close-on-press-escape="!isImeComposing && !isSelectMode"
  >
    <template #header="{ titleId, titleClass }">
      <span :id="titleId" role="heading" aria-level="2" :class="titleClass">
        {{ t('ext:bookmark.title') }}
      </span>
      <button
        v-if="showSelectToggle"
        type="button"
        class="bookmark-select-toggle"
        :class="{ 'is-active': isSelectMode }"
        :aria-pressed="isSelectMode"
        @click="toggleSelectMode"
      >
        <el-icon v-if="!isSelectMode"><checklist-round /></el-icon>
        <span>
          {{ t(isSelectMode ? 'ext:bookmark.multiSelect.done' : 'ext:bookmark.multiSelect.enter') }}
        </span>
      </button>
      <el-tooltip
        v-if="browserBookmarkManagerUrl"
        :content="t('ext:bookmark.openBrowserManager')"
        placement="bottom"
        :disabled="isOnlyTouchDevice"
      >
        <button
          type="button"
          class="bookmark-manager-btn"
          :aria-label="t('ext:bookmark.openBrowserManager')"
          @click="openBrowserBookmarkManager"
        >
          <el-icon><open-in-new-round /></el-icon>
        </button>
      </el-tooltip>
    </template>
    <Transition name="el-fade-in" mode="out-in" :css="!prefersReducedMotion">
      <section class="bookmark-body-panel" v-if="canShowTree">
        <div class="bookmark-search">
          <el-input
            v-model="searchQuery"
            :prefix-icon="SearchRound"
            @compositionstart="handleCompositionStart"
            @compositionend="handleCompositionEnd"
            @input="handleInput"
          />
          <el-select
            :model-value="store.sortMode"
            :placeholder="t('ext:bookmark.sortBy')"
            @update:model-value="store.setSortMode($event)"
          >
            <el-option
              v-for="item in BOOKMARK_SORT_MODE_OPTIONS"
              :key="item.value"
              :label="t(item.labelKey)"
              :value="item.value"
            />
          </el-select>
        </div>
        <template v-if="store.filteredResult.length > 0">
          <el-scrollbar
            ref="virtualScrollbarRef"
            class="bookmark-virtual-list"
            @scroll="handleVirtualScroll"
          >
            <div
              class="bookmark-virtual-list__spacer"
              :style="{
                height: `${virtualRange.totalHeight + (isSelectMode ? SELECT_BAR_BOTTOM_PADDING : 0)}px`,
              }"
            >
              <DragDropProvider
                @dragStart="handleBookmarkDragStart"
                @dragMove="handleBookmarkDragMove"
                @dragEnd="handleBookmarkDragEnd"
              >
                <TransitionGroup
                  :name="animateTreeChanges && !prefersReducedMotion ? 'bookmark-tree' : undefined"
                >
                  <bookmark-item
                    v-for="row in renderedRows"
                    :key="row.node.id"
                    :node="row.node"
                    :depth="row.depth"
                    :is-searching="searchQuery.trim() !== ''"
                    :is-sorted-mode="store.sortMode !== SortMode.Original"
                    :drop-preview-placement="
                      dropPreview?.nodeId === row.node.id ? dropPreview.placement : null
                    "
                    :style="{ top: `${row.index * BOOKMARK_ROW_HEIGHT}px` }"
                    @open-menu="openBookmarkMenu"
                  />
                </TransitionGroup>
              </DragDropProvider>
            </div>
          </el-scrollbar>
          <bookmark-edit-dialog ref="editDialogRef" />
        </template>
        <el-skeleton
          v-else-if="!store.loaded && !store.loadError"
          class="bookmark-loading"
          :rows="4"
          animated
        />
        <template v-else-if="store.loaded">
          <div class="bookmark-404">
            <div class="bookmark-404--icon">🧐</div>
            <code class="bookmark-404--title">404</code>
            <div class="bookmark-404--desc">{{ t('ext:bookmark.404') }}</div>
          </div>
        </template>
        <Transition name="bookmark-selection-bar" :css="!prefersReducedMotion">
          <div v-if="isSelectMode" class="bookmark-selection-bar">
            <div class="bookmark-selection-bar__info">
              <span class="bookmark-selection-bar__count">
                {{ t('ext:bookmark.multiSelect.selectedCount', { count: selectedCount }) }}
              </span>
              <button
                v-if="selectedCount > 0"
                type="button"
                class="bookmark-selection-bar__clear"
                :disabled="isBatchOperating"
                @click="clearSelection"
              >
                {{ t('ext:bookmark.multiSelect.clear') }}
              </button>
            </div>
            <div class="bookmark-selection-bar__actions">
              <el-button
                type="danger"
                plain
                circle
                size="small"
                class="bookmark-selection-bar__delete"
                :icon="DeleteOutlineRound"
                :loading="isBatchDeleting"
                :disabled="selectedCount === 0 || isBatchOperating"
                :title="t('ext:bookmark.batchDelete.action')"
                :aria-label="t('ext:bookmark.batchDelete.action')"
                @click="batchDeleteSelected"
              />
              <el-button
                type="primary"
                round
                size="small"
                class="bookmark-selection-bar__add"
                :icon="Pin12Regular"
                :loading="isBatchAdding"
                :disabled="selectedCount === 0 || isBatchOperating"
                @click="batchAddSelectedToQuickLinks"
              >
                {{ t('ext:bookmark.addToQuickLinks') }}
              </el-button>
            </div>
          </div>
        </Transition>
      </section>
      <section v-else class="bookmark-small">
        <div class="bookmark-small__icon">🙈</div>
        <div class="bookmark-small__title">
          {{ t('ext:bookmark.tooSmall') }}
        </div>
        <div class="bookmark-small__desc">
          {{ t('ext:bookmark.expandHint') }}
        </div>
      </section>
    </Transition>
    <el-dropdown
      ref="menuDropdownRef"
      :virtual-ref="menuTriggerRef"
      :show-arrow="false"
      virtual-triggering
      trigger="contextmenu"
      placement="bottom-start"
      :popper-options="{
        modifiers: [{ name: 'offset', options: { offset: [0, 0] } }],
      }"
      :popper-class="bookmarkMenuPopperClass"
    >
      <template #dropdown>
        <el-dropdown-menu v-if="menuNode" class="noselect">
          <template v-if="!menuIsFolder">
            <link-menu-actions
              :url="menuNode.url || undefined"
              divide-copy
              @open-tab="openMenuLinkInNewTab"
            />
            <el-dropdown-item :icon="Pin12Regular" @click="addMenuTargetToQuickLinks">
              <span>{{ t('ext:bookmark.addToQuickLinks') }}</span>
            </el-dropdown-item>
          </template>
          <template v-if="!menuIsTopLevel">
            <el-dropdown-item :icon="EditOutlined" :divided="!menuIsFolder" @click="editMenuTarget">
              <span>{{ t('common.edit') }}</span>
            </el-dropdown-item>
            <el-dropdown-item :icon="DeleteOutlineRound" @click="deleteMenuTarget">
              <span>{{ t('common.delete') }}</span>
            </el-dropdown-item>
          </template>
          <li v-if="!menuIsTopLevel" role="separator" class="el-dropdown-menu__item--divided"></li>
          <el-dropdown-item
            v-if="menuCanCollapseOther"
            :icon="ContentCopyRound"
            @click="collapseMenuSiblings(false)"
          >
            <span>{{ t('ext:bookmark.collapse.other') }}</span>
          </el-dropdown-item>
          <el-dropdown-item
            v-if="menuExpandeds.length > 0"
            :icon="ContentCopyRound"
            @click="collapseMenuSiblings(true)"
          >
            <span>{{ t('ext:bookmark.collapse.all') }}</span>
          </el-dropdown-item>
          <el-dropdown-item :icon="Dismiss12Regular">
            <span>{{ t('common.cancel') }}</span>
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </el-drawer>
</template>

<style lang="scss">
@use '@newtab/styles/mixins/acrylic.scss' as acrylic;

.el-drawer-fade-enter-from .bookmark.el-drawer.rtl,
.el-drawer-fade-leave-to .bookmark.el-drawer.rtl {
  transform: translateX(calc(100% + 74px));
}

.el-drawer-fade-enter-from .bookmark.el-drawer.ltr,
.el-drawer-fade-leave-to .bookmark.el-drawer.ltr {
  transform: translateX(calc(-100% - 74px));
}

.bookmark {
  max-width: calc(100% - 20px);
  margin: 10px;
  overflow: hidden;
  background-color: var(--bookmark-background, var(--el-drawer-bg-color));
  border-radius: var(--le-radius-base);

  &.el-drawer.ltr,
  &.el-drawer.rtl {
    height: calc(100% - 20px);

    .el-drawer__dragger {
      top: 20px;
      height: calc(100% - 40px);

      &::before {
        border-radius: var(--le-radius-tiny);
      }
    }
  }

  &.el-drawer.rtl .el-drawer__dragger {
    left: 2px;
  }

  &.el-drawer.ltr .el-drawer__dragger {
    right: 2px;
  }

  &--opacity.el-drawer {
    background-color: var(--le-bg-color-overlay-bookmark);
  }

  &--blur.el-drawer {
    @include acrylic.acrylic(var(--le-bookmark-backdrop-blur, 10px));
  }

  .el-drawer__body {
    padding: 0;
    overflow: hidden;
  }

  .el-drawer__title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-weight: bold;
    white-space: nowrap;
  }

  .el-drawer__header {
    gap: 8px;
    overflow: visible;
  }

  .el-drawer__close-btn {
    .el-drawer__close {
      transition: transform var(--el-transition-duration-fast) ease;
    }

    &:hover,
    &:focus-visible {
      .el-drawer__close {
        transform: rotate(90deg);
      }
    }
  }
}

.bookmark-select-toggle,
.bookmark-manager-btn {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  height: 30px;
  font-family: inherit;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  background-color: transparent;
  border: 0;
  border-radius: var(--le-radius-inner);
  transition:
    color var(--el-transition-duration-fast) ease,
    background-color var(--el-transition-duration-fast) ease;

  &:hover,
  &:focus-visible {
    color: var(--el-text-color-primary);
    outline: none;
    background-color: var(--el-fill-color-light);
  }

  &:focus-visible {
    box-shadow: 0 0 0 2px var(--el-color-primary);
  }
}

.bookmark-select-toggle {
  gap: 4px;
  padding: 0 10px;
  font-size: var(--el-font-size-extra-small);
  font-weight: 500;

  &.is-active {
    color: var(--le-on-primary, var(--el-color-white));
    background-color: var(--el-color-primary);

    &:hover,
    &:focus-visible {
      color: var(--le-on-primary, var(--el-color-white));
      background-color: var(--el-color-primary-dark-2);
    }
  }
}

.bookmark-manager-btn {
  justify-content: center;
  width: 30px;
  padding: 0;
  font-size: 16px;
}

.bookmark-body-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

html.colorful .bookmark {
  --bookmark-background: var(--le-colorful-surface);
}

html.monet .bookmark {
  --bookmark-background: var(--md-surface-container);
}

@media (width <= 600px) {
  .bookmark {
    min-width: 100%;
    margin: 0;
    border-radius: 0;

    &.el-drawer.ltr,
    &.el-drawer.rtl {
      height: 100%;
    }

    .el-drawer__header {
      padding-top: calc(20px + env(safe-area-inset-top, 0px));
      padding-right: calc(20px + env(safe-area-inset-right, 0px));
      padding-left: calc(20px + env(safe-area-inset-left, 0px));
    }

    .el-drawer__body {
      padding-right: env(safe-area-inset-right, 0);
      padding-bottom: env(safe-area-inset-bottom, 0);
      padding-left: env(safe-area-inset-left, 0);
    }

    .el-drawer__dragger {
      display: none;
    }
  }

  .bookmark-folder-item {
    padding-left: min(var(--depth), 120px);
  }

  .bookmark-link-item {
    padding-left: calc(min(var(--depth), 120px) + 20px);
  }

  .bookmark-dnd-item {
    &--drop-before::before,
    &--drop-after::after {
      left: calc(min(var(--depth), 120px) + 20px);
    }
  }
}

@media (height <= 420px) {
  .bookmark-404--desc,
  .bookmark-small__desc {
    padding-bottom: 16px;
  }
}

.bookmark-search {
  display: flex;
  gap: 5px;
  padding: 0 20px 10px;

  .el-select {
    flex-shrink: 0;
    width: 150px;
  }

  @media (width <= 420px) {
    .el-select {
      width: 124px;
    }
  }
}

.bookmark-loading {
  padding: 10px 20px;
}

.bookmark-404 {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: center;
  justify-content: center;
  height: calc(100% - 42px);

  &--icon {
    font-size: 50px;
  }

  &--title {
    font-size: var(--el-font-size-large);
    font-weight: bold;
  }

  &--desc {
    padding-bottom: 116px;
    font-size: var(--el-font-size-small);
    color: var(--el-text-color-secondary);
  }
}

.bookmark-small {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: center;
  justify-content: center;
  height: 100%;

  &__icon {
    font-size: 50px;
  }

  &__title {
    font-size: var(--el-font-size-medium);
    font-weight: bold;
  }

  &__desc {
    padding-bottom: 74px;
    font-size: var(--el-font-size-small);
    color: var(--el-text-color-secondary);
  }
}

.bookmark-virtual-list {
  position: relative;
  flex: 1;
  min-height: 0;
  contain: strict;

  &__spacer {
    position: relative;
    width: 100%;
  }

  &:not(:has(.bookmark-dnd-item--dragging)) {
    .bookmark-link-item:hover,
    .bookmark-folder-item:hover {
      background-color: color-mix(in oklab, var(--el-color-primary) 14%, transparent);
    }

    .bookmark-link-item:focus-visible,
    .bookmark-folder-item:focus-visible {
      position: relative;
      outline: none;

      &::after {
        position: absolute;
        inset: 0;
        pointer-events: none;
        content: '';
        border: 2px solid var(--el-color-primary);
        border-radius: var(--le-radius-inner);
      }
    }

    .bookmark-drag-handle:hover {
      background-color: color-mix(in oklab, var(--el-color-primary) 16%, transparent);
      opacity: 1;
    }
  }
}

.bookmark-dnd-item {
  position: absolute;
  right: 0;
  left: 0;
  display: grid;
  height: 40px;
  transition: opacity var(--el-transition-duration-fast);

  &--drop-before::before,
  &--drop-after::after {
    position: absolute;
    right: 16px;
    left: calc(var(--depth) + 20px);
    z-index: 2;
    height: 3px;
    pointer-events: none;
    content: '';
    background: var(--el-color-primary);
    border-radius: 999px;
    box-shadow: 0 0 0 1px var(--el-bg-color);
  }

  &--drop-before::before {
    top: -1px;
  }

  &--drop-after::after {
    bottom: -1px;
  }

  &--dragging {
    opacity: 0.35;
  }

  &--drop-target {
    > .bookmark-link-item,
    > .bookmark-folder-item {
      background-color: color-mix(in oklab, var(--el-color-primary) 14%, transparent);
    }
  }

  &--drop-inside > .bookmark-folder-item {
    background-color: color-mix(in oklab, var(--el-color-primary) 18%, transparent);
    box-shadow: inset 0 0 0 2px var(--el-color-primary);
  }
}

.bookmark-tree-enter-active,
.bookmark-tree-leave-active {
  transition: opacity var(--el-transition-duration-fast);
}

.bookmark-tree-move {
  transition: transform var(--el-transition-duration) ease;
}

.bookmark-tree-enter-from,
.bookmark-tree-leave-to {
  opacity: 0;
}

.bookmark-dnd-children {
  &--drop-target {
    box-shadow: inset 0 0 0 1px var(--el-color-primary-light-5);
  }
}

.bookmark-folder-item {
  display: flex;
  align-items: center;
  width: 100%;
  height: 40px;
  padding-right: 20px;
  padding-left: var(--depth);
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
  background: transparent;
  border: 0;

  &__arrow {
    display: flex;
    flex: 0 0 20px;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    font-size: 20px;
    transition: transform var(--el-transition-duration-fast) ease;

    &.is-expanded {
      transform: rotate(90deg);
    }
  }

  &__content {
    display: flex;
    flex: 1;
    gap: 10px;
    align-items: center;
    min-width: 0;

    .el-icon {
      flex-shrink: 0;
    }
  }

  .el-text {
    flex: 1;
    min-width: 0;
    color: inherit;
  }

  &__selected-badge {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    min-width: 20px;
    height: 18px;
    padding: 0 6px;
    margin-left: 8px;
    font-size: 11px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--el-color-primary);
    background-color: color-mix(in oklab, var(--el-color-primary) 16%, transparent);
    border-radius: 999px;
  }
}

.bookmark-link-item {
  display: flex;
  align-items: center;
  height: 40px;
  padding-right: 20px;
  padding-left: calc(var(--depth) + 20px);
  color: inherit;
  text-decoration: none;
  transition: background-color var(--el-transition-duration-fast) ease;

  &.is-select-mode {
    cursor: pointer;

    .bookmark-select-check {
      width: 18px;
      margin-right: 10px;
      opacity: 1;
    }

    .bookmark-drag-handle-container {
      display: none;
    }
  }

  &.is-selected {
    background-color: color-mix(in oklab, var(--el-color-primary) 14%, transparent);
  }

  &__favicon,
  &__favicon-placeholder,
  &__auto-text {
    flex-shrink: 0;
    width: 18px;
    height: 18px;
    margin-right: 10px;
    border-radius: var(--le-radius-micro);
  }

  &__favicon {
    object-fit: contain;
  }

  &__auto-text {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: calc(13px * var(--auto-text-scale, 1));
    font-weight: 700;
    line-height: 1;
    color: var(--auto-icon-light);
    white-space: nowrap;
    user-select: none;

    html.dark & {
      color: var(--auto-icon-dark);
    }

    html.monet & {
      font-size: calc(11px * var(--auto-text-scale, 1));
      font-weight: 600;
      color: var(--le-monet-icon-fg);
      background-color: var(--le-monet-icon-bg);
    }
  }

  .el-text {
    flex-grow: 1;
    flex-shrink: 1;
    width: stretch;
    font-size: inherit;
    line-height: 1.2em;
    color: inherit;
    overflow-wrap: anywhere;
  }
}

.bookmark-select-check {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 0;
  margin-right: 0;
  overflow: hidden;
  opacity: 0;
  transition:
    width var(--el-transition-duration-fast) ease,
    margin-right var(--el-transition-duration-fast) ease,
    opacity var(--el-transition-duration-fast) ease;

  &__box {
    box-sizing: border-box;
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 17px;
    height: 17px;
    color: var(--le-on-primary, var(--el-color-white));
    background-color: var(--el-fill-color-blank);
    border: 1.5px solid var(--el-border-color-darker);
    border-radius: 5px;
    transition:
      background-color var(--el-transition-duration-fast) ease,
      border-color var(--el-transition-duration-fast) ease;

    .bookmark-select-check__icon {
      width: 12px;
      height: 12px;
    }
  }

  &.is-checked .bookmark-select-check__box {
    background-color: var(--el-color-primary);
    border-color: var(--el-color-primary);
  }
}

.bookmark-selection-bar {
  position: absolute;
  right: 14px;
  bottom: 14px;
  left: 14px;
  z-index: 5;
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  min-height: 48px;
  padding: 8px 12px;
  background-color: var(--bookmark-background, var(--el-drawer-bg-color));
  border: 1px solid var(--el-border-color-lighter);
  border-radius: var(--le-radius-surface);
  box-shadow: var(--el-box-shadow);

  .bookmark--opacity & {
    background-color: var(--le-bg-color-overlay-bookmark);
  }

  .bookmark--blur & {
    @include acrylic.acrylic(var(--le-bookmark-backdrop-blur, 10px));
  }

  &__info {
    display: flex;
    gap: 6px;
    align-items: center;
    min-width: 0;
  }

  &__count {
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: var(--el-font-size-extra-small);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--el-text-color-primary);
    white-space: nowrap;
  }

  &__clear {
    flex-shrink: 0;
    padding: 3px 6px;
    font-family: inherit;
    font-size: var(--el-font-size-extra-small);
    color: var(--el-text-color-secondary);
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: var(--le-radius-small);
    transition:
      color var(--el-transition-duration-fast) ease,
      background-color var(--el-transition-duration-fast) ease;

    &:hover:not(:disabled),
    &:focus-visible {
      color: var(--el-text-color-primary);
      outline: none;
      background-color: var(--el-fill-color-light);
    }

    &:focus-visible {
      box-shadow: inset 0 0 0 2px var(--el-color-primary);
    }

    &:disabled {
      cursor: not-allowed;
      opacity: 0.45;
    }
  }

  &__actions {
    display: inline-flex;
    flex-shrink: 0;
    gap: 8px;
    align-items: center;
  }

  &__delete.el-button {
    width: 30px;
    height: 30px;
    margin: 0;
  }

  &__add.el-button {
    height: 30px;
    padding: 0 12px;
    margin: 0;
  }
}

@media (width <= 600px) {
  .bookmark-selection-bar {
    right: calc(12px + env(safe-area-inset-right, 0px));
    bottom: calc(12px + env(safe-area-inset-bottom, 0px));
    left: calc(12px + env(safe-area-inset-left, 0px));
  }
}

.bookmark-selection-bar-enter-active,
.bookmark-selection-bar-leave-active {
  transition:
    transform var(--el-transition-duration-fast) ease,
    opacity var(--el-transition-duration-fast) ease;
}

.bookmark-selection-bar-enter-from,
.bookmark-selection-bar-leave-to {
  opacity: 0;
  transform: translateY(12px);
}

// 拖动相关样式
.bookmark-drag-handle {
  width: 30px;
  height: 30px;
  color: var(--el-text-color-regular);
  cursor: grab;
  border-radius: 50%;
  opacity: 0.3;
  transition:
    opacity var(--el-transition-duration-fast),
    background-color var(--el-transition-duration-fast);

  &:active {
    cursor: grabbing;
  }

  &-container {
    display: flex;
    flex-shrink: 0;
    flex-direction: row-reverse;
    align-items: center;
    height: 100%;
    margin-left: 10px;
    touch-action: none;
  }
}
</style>
