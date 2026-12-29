<script setup lang="ts">
import { onLongPress } from '@vueuse/core'

import { useDraggable, useDroppable } from '@dnd-kit/vue'
import CheckRound from '~icons/ic/round-check'
import DragIndicatorRound from '~icons/ic/round-drag-indicator'
import FolderOpenRound from '~icons/ic/round-folder-open'

import type { Browser } from 'wxt/browser'

import {
  autoTextIconCssVars,
  buildAutoTextIconPresentation,
  getFaviconDisplay,
} from '@/shared/media'

import { useDragClickGuard } from '@newtab/composables/useDragClickGuard'
import { BOOKMARK_ACTIVE_MAP } from '@newtab/shared/keys'
import { tryHandleBrowserInternalLinkClick } from '@newtab/shared/linkNavigation'
import { isHasTouchDevice, isTouchEvent } from '@newtab/shared/touch'

import { useBookmarkItemContext } from '../composables/bookmarkItemContext'
import {
  BOOKMARK_DND_TYPE,
  bookmarkContainerDndId,
  bookmarkDndId,
} from '../composables/useBookmarkDnd'

const { expandedSets, isSelectMode, selectedIds, folderSelectedCounts, toggleSelection } =
  useBookmarkItemContext()

const props = withDefaults(
  defineProps<{
    node: Browser.bookmarks.BookmarkTreeNode
    depth?: number
    isSearching?: boolean
    isSortedMode?: boolean
    dropPreviewPlacement?: 'before' | 'after' | 'inside' | null
  }>(),
  {
    depth: 1,
    isSearching: false,
    isSortedMode: false,
    dropPreviewPlacement: null,
  },
)

const emit = defineEmits<{
  openMenu: [
    payload: {
      node: Browser.bookmarks.BookmarkTreeNode
      depth: number
      favicon: string
      event: MouseEvent | TouchEvent | PointerEvent
    },
  ]
}>()

const isFolder = computed(() => !!props.node.children)
const isTopLevel = computed(() => props.depth === 1)
// 搜索、非原始排序或多选模式时不允许改写真实书签顺序。
const isDragDisabled = computed(() => props.isSearching || props.isSortedMode || isSelectMode.value)
const isSelected = computed(
  () => isSelectMode.value && !isFolder.value && selectedIds.value.has(props.node.id),
)
const id = computed(() => props.node.id)
const faviconDisplay = props.node.children
  ? null
  : getFaviconDisplay(computed(() => props.node.url ?? null))
const faviconSrc = computed(() =>
  faviconDisplay?.value.state === 'ready' ? faviconDisplay.value.src : '',
)
const autoTextIcon = computed(() =>
  faviconDisplay?.value.state === 'fallback'
    ? buildAutoTextIconPresentation(props.node.url, props.node.title)
    : null,
)
const autoTextStyle = computed(() => autoTextIconCssVars(autoTextIcon.value))

const itemRef = useTemplateRef('itemRef')
const sortableRef = ref<HTMLElement | null>(null)
const childrenDropRef = ref<HTMLElement | null>(null)
const dragHandleRef = ref<HTMLElement | null>(null)

const bookmarkDndData = computed(() => ({
  kind: 'bookmark-item' as const,
  id: props.node.id,
  parentId: props.node.parentId,
  index: props.node.index,
  isFolder: isFolder.value,
}))

const itemDndDisabled = computed(() => isDragDisabled.value || isTopLevel.value)

const { isDragging } = useDraggable({
  id: computed(() => bookmarkDndId(props.node.id)),
  element: sortableRef,
  handle: dragHandleRef,
  type: BOOKMARK_DND_TYPE,
  data: bookmarkDndData,
  disabled: itemDndDisabled,
})

const { isDropTarget } = useDroppable({
  id: computed(() => bookmarkDndId(props.node.id)),
  element: sortableRef,
  type: BOOKMARK_DND_TYPE,
  accept: BOOKMARK_DND_TYPE,
  data: bookmarkDndData,
  disabled: itemDndDisabled,
})
const { handleClickCapture, suppressUntilPointerUp, isSuppressed } = useDragClickGuard(isDragging)

const { isDropTarget: isChildrenDropTarget } = useDroppable({
  id: computed(() => bookmarkContainerDndId(props.node.id)),
  element: childrenDropRef,
  type: 'bookmark-container',
  accept: BOOKMARK_DND_TYPE,
  data: computed(() => ({
    kind: 'bookmark-container' as const,
    parentId: props.node.id,
    index: props.node.children?.length ?? 0,
  })),
  disabled: computed(() => !isFolder.value || isDragDisabled.value),
})

function handleContextmenu(event: MouseEvent | TouchEvent | PointerEvent): void {
  if (isSelectMode.value) return
  emit('openMenu', {
    node: props.node,
    depth: props.depth,
    favicon: faviconSrc.value,
    event,
  })
}

function handleSelectActivation(event: MouseEvent | KeyboardEvent): void {
  if (!isSelectMode.value) return
  event.preventDefault()
  toggleSelection(props.node.id, { shiftKey: event.shiftKey })
}

function handleLinkClick(event: MouseEvent): void {
  if (isSelectMode.value) {
    handleSelectActivation(event)
    return
  }
  tryHandleBrowserInternalLinkClick(event, props.node.url)
}

function handleLinkAuxClick(event: MouseEvent): void {
  if (event.button !== 1) return
  if (isSelectMode.value || isSuppressed()) {
    event.preventDefault()
    return
  }
  tryHandleBrowserInternalLinkClick(event, props.node.url)
}

function handleNativeContextmenu(event: MouseEvent): void {
  if (isSuppressed()) return
  handleContextmenu(event)
}

onLongPress(itemRef, (event) => {
  if (isHasTouchDevice.value && isTouchEvent(event)) {
    suppressUntilPointerUp()
    handleContextmenu(event)
  }
})

// 注入共享的 activeMap（按深度索引），用于跨层级控制折叠展开
const activeMap = inject(BOOKMARK_ACTIVE_MAP)

const isExpanded = computed(() => {
  return expandedSets.value[props.depth]?.has(String(id.value)) ?? false
})
const collapsedSelectedCount = computed(() =>
  isSelectMode.value && isFolder.value && !isExpanded.value
    ? (folderSelectedCounts.value.get(props.node.id) ?? 0)
    : 0,
)

function toggleFolder() {
  if (!activeMap || !isFolder.value) return

  const depth = props.depth
  const self = String(id.value)
  const current = activeMap.value[depth] ?? []
  const next = current.includes(self)
    ? current.filter((expandedId) => expandedId !== self)
    : [...current, self]

  activeMap.value = {
    ...activeMap.value,
    [depth]: next,
  }
}
</script>

<template>
  <div
    ref="sortableRef"
    class="bookmark-dnd-item"
    :class="{
      'bookmark-dnd-item--dragging': isDragging,
      'bookmark-dnd-item--drop-target': isDropTarget,
      'bookmark-dnd-item--drop-before': dropPreviewPlacement === 'before',
      'bookmark-dnd-item--drop-after': dropPreviewPlacement === 'after',
      'bookmark-dnd-item--drop-inside': dropPreviewPlacement === 'inside',
    }"
    :style="{ '--depth': `${depth * 20}px` }"
    @click.capture="handleClickCapture"
    @contextmenu.stop.prevent="handleNativeContextmenu"
    @dragstart.prevent
  >
    <button
      v-if="node.children"
      type="button"
      ref="itemRef"
      class="bookmark-folder-item"
      :class="{ 'bookmark-dnd-children--drop-target': isChildrenDropTarget }"
      @click="toggleFolder"
    >
      <span class="bookmark-folder-item__arrow" :class="{ 'is-expanded': isExpanded }">›</span>
      <span ref="childrenDropRef" class="bookmark-folder-item__content">
        <el-icon color="var(--el-color-primary)"><folder-open-round /></el-icon>
        <el-text truncated>{{ node.title || '(未命名)' }}</el-text>
      </span>
      <span v-if="collapsedSelectedCount > 0" class="bookmark-folder-item__selected-badge">
        {{ collapsedSelectedCount }}
      </span>
      <div
        v-if="!isTopLevel"
        ref="dragHandleRef"
        class="bookmark-drag-handle-container"
        @click.stop.prevent
      >
        <el-icon v-if="!isDragDisabled" class="bookmark-drag-handle">
          <drag-indicator-round />
        </el-icon>
      </div>
    </button>
    <a
      v-else
      ref="itemRef"
      class="bookmark-link-item"
      :class="{
        'is-select-mode': isSelectMode,
        'is-selected': isSelected,
      }"
      :aria-selected="isSelectMode ? isSelected : undefined"
      draggable="false"
      :href="node.url"
      @click="handleLinkClick"
      @auxclick="handleLinkAuxClick"
      @keydown.space="handleSelectActivation"
    >
      <span class="bookmark-select-check" :class="{ 'is-checked': isSelected }" aria-hidden="true">
        <span class="bookmark-select-check__box">
          <check-round v-if="isSelected" class="bookmark-select-check__icon" />
        </span>
      </span>
      <img v-if="faviconSrc" :src="faviconSrc" class="bookmark-link-item__favicon" alt="" />
      <span
        v-else-if="autoTextIcon"
        class="bookmark-link-item__auto-text"
        :style="autoTextStyle"
        aria-hidden="true"
      >
        {{ autoTextIcon.text }}
      </span>
      <span v-else class="bookmark-link-item__favicon-placeholder" aria-hidden="true" />
      <el-text line-clamp="2">
        {{ node.title }}
      </el-text>
      <div ref="dragHandleRef" class="bookmark-drag-handle-container" @click.stop.prevent>
        <el-icon v-if="!isDragDisabled" class="bookmark-drag-handle">
          <drag-indicator-round />
        </el-icon>
      </div>
    </a>
  </div>
</template>
