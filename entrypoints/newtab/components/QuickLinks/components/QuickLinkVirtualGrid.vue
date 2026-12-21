<script setup lang="ts">
import { useIntersectionObserver, useResizeObserver } from '@vueuse/core'

import { linkKey } from '@/shared/quickLinks/folderViewOrder'

import type { QuickLinkViewItem } from '../composables/quickLinksViewModel'
import {
  useVirtualGridViewport,
  type ViewportClipCache,
} from '../composables/useVirtualGridViewport'
import { virtualItemKey, type VirtualQuickLinkDnd } from '../composables/useVirtualQuickLinkDnd'

const props = defineProps<{
  items: QuickLinkViewItem[]
  columns: number
  groupId: string
  disabled?: boolean
  pageStart?: number
  pageSize?: number
  minimumRows?: number
  trailingItems?: QuickLinkViewItem[]
  order?: string[]
  add?: boolean
  endTarget?: () => HTMLElement | undefined
  controller: VirtualQuickLinkDnd
}>()
const emit = defineEmits<{ revealPage: [index: number] }>()
const rootRef = useTemplateRef<HTMLElement>('rootRef')
const sampleEl = shallowRef<HTMLElement | null>(null)
const rowHeight = ref(96)
const gap = ref(0)
let cachedPaddingLeft = 0
let cachedPaddingRight = 0
let cachedColumnGap = 0
const bounds = ref({ top: 0, bottom: 600 })
const focusedKey = ref<string | null>(null)
const nearViewport = ref(false)
const { scrollVersion, viewport } = useVirtualGridViewport()
const scrollRoot = computed(() => {
  for (let parent = rootRef.value?.parentElement; parent; parent = parent.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(parent).overflowY)) return parent
  }
  return null
})
let frame = 0
const stride = computed(() => rowHeight.value + gap.value)
const trailingStart = computed(() => props.order?.length ?? props.items.length)
const addIndex = computed(() => trailingStart.value + (props.trailingItems?.length ?? 0))
const totalCells = computed(() => addIndex.value + Number(props.add))
const pageStart = computed(() => props.pageStart ?? 0)
const pageEnd = computed(() =>
  Math.min(totalCells.value, pageStart.value + (props.pageSize ?? totalCells.value)),
)
const rows = computed(() =>
  Math.max(props.minimumRows ?? 0, Math.ceil((pageEnd.value - pageStart.value) / props.columns)),
)
const linksByKey = computed(() =>
  props.order ? new Map(props.items.map((item) => [linkKey(item.id!), item])) : null,
)
const itemAt = (index: number) =>
  index < trailingStart.value
    ? props.order
      ? linksByKey.value?.get(props.order[index]!)
      : props.items[index]
    : props.trailingItems?.[index - trailingStart.value]
const keyIndices = computed(() => {
  const indices = new Map<string, number>()
  for (let i = 0; i < addIndex.value; i++) {
    const item = itemAt(i)
    if (item) indices.set(virtualItemKey(item), i)
  }
  return indices
})
const renderedCells = computed(() => {
  const first =
    Math.max(0, Math.floor(bounds.value.top / stride.value) - 3) * props.columns + pageStart.value
  const last = Math.min(
    pageEnd.value,
    (Math.ceil(bounds.value.bottom / stride.value) + 3) * props.columns + pageStart.value,
  )
  const set = new Set<number>()
  if (nearViewport.value) {
    for (let index = first; index < last; index++) if (itemAt(index)) set.add(index)
  }
  // 单个测量格保留当前页真实主题/字体尺寸，不为测量挂载整个列表。
  if (pageStart.value < pageEnd.value && itemAt(pageStart.value)) set.add(pageStart.value)
  const source = props.controller.source.value
  for (const key of [
    focusedKey.value,
    source ? `${source.origin === 'pinned' ? 'pin' : 'top'}:${source.id ?? source.url}` : null,
  ]) {
    const index = key ? keyIndices.value.get(key) : undefined
    if (index !== undefined) set.add(index)
  }
  return [...set]
    .sort((a, b) => a - b)
    .map((index) => {
      const item = itemAt(index)!
      return { index, item, key: virtualItemKey(item) }
    })
})
const position = (index: number) => ({
  gridRow: Math.floor((index - pageStart.value) / props.columns) + 1,
  gridColumn: ((index - pageStart.value) % props.columns) + 1,
})

const SAMPLE_SELECTOR =
  '.quick-link-virtual-cell[data-virtual-index] > *, button[data-virtual-index]'

function isVisibleSample(root: HTMLElement, el: HTMLElement | null): el is HTMLElement {
  return Boolean(el && root.contains(el) && el.offsetHeight > 0)
}

function resolveSampleElement(root: HTMLElement): HTMLElement | null {
  if (isVisibleSample(root, sampleEl.value)) return sampleEl.value
  for (const el of root.querySelectorAll<HTMLElement>(SAMPLE_SELECTOR)) {
    if (el.offsetHeight > 0) {
      sampleEl.value = el
      return el
    }
  }
  sampleEl.value = null
  return null
}

function measure(cached = false) {
  const root = rootRef.value
  if (!root) return
  if (!cached) {
    const sample = resolveSampleElement(root)
    const height = sample?.offsetHeight
    if (height && height !== rowHeight.value) rowHeight.value = height
    const style = getComputedStyle(root)
    gap.value = parseFloat(style.rowGap) || 0
    cachedPaddingLeft = parseFloat(style.paddingLeft) || 0
    cachedPaddingRight = parseFloat(style.paddingRight) || 0
    cachedColumnGap = parseFloat(style.columnGap) || 0
  }
  const rect = root.getBoundingClientRect()
  const view = viewport(root, cached)
  const top = view.top - rect.top
  const bottom = view.bottom - rect.top
  if (
    !nearViewport.value &&
    rect.width > 0 &&
    rect.bottom >= view.top - 300 &&
    rect.top <= view.bottom + 300
  ) {
    nearViewport.value = true
  }
  if (top !== bounds.value.top || bottom !== bounds.value.bottom) bounds.value = { top, bottom }
}
function schedule() {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(() => measure())
}
watch(scrollVersion, () => {
  if (nearViewport.value) measure(true)
})
useIntersectionObserver(
  rootRef,
  ([entry]) => {
    nearViewport.value = entry?.isIntersecting ?? false
    if (nearViewport.value) schedule()
  },
  { root: scrollRoot, rootMargin: '300px 0px' },
)
useResizeObserver(rootRef, schedule)
useResizeObserver(sampleEl, schedule)
watch(
  () => [
    props.items,
    props.order,
    props.trailingItems,
    props.columns,
    pageStart.value,
    pageEnd.value,
    props.add,
  ],
  () => nextTick(schedule),
)
watch(
  renderedCells,
  () => {
    const root = rootRef.value
    if (root && !isVisibleSample(root, sampleEl.value)) schedule()
  },
  { flush: 'post' },
)

const registration = {
  groupId: props.groupId,
  items: () => props.items,
  order: () => props.order,
  columns: () => props.columns,
  enabled: () => !props.disabled,
  hit(point: { x: number; y: number }, clipCache?: ViewportClipCache) {
    const root = rootRef.value
    if (!root) return null
    const rect = root.getBoundingClientRect()
    const view = viewport(root, clipCache)
    const header = props.endTarget?.()?.getBoundingClientRect()
    if (
      header &&
      point.x >= Math.max(view.left, header.left) &&
      point.x <= Math.min(view.right, header.right) &&
      point.y >= Math.max(view.top, header.top) &&
      point.y <= Math.min(view.bottom, header.bottom)
    )
      return props.items.length
    if (
      point.x < Math.max(view.left, rect.left) ||
      point.x > Math.min(view.right, rect.right) ||
      point.y < Math.max(view.top, rect.top) ||
      point.y > Math.min(view.bottom, rect.bottom)
    )
      return null
    const unit =
      (root.clientWidth - cachedPaddingLeft - cachedPaddingRight + cachedColumnGap) / props.columns
    const x = Math.max(0, point.x - rect.left - cachedPaddingLeft)
    const column = Math.min(props.columns - 1, Math.floor(x / unit))
    const row = Math.max(0, Math.floor((point.y - rect.top) / stride.value))
    const index = pageStart.value + row * props.columns + column
    if (index >= trailingStart.value && index < addIndex.value) return null
    const cell = itemAt(index)
    if (cell && !cell.isPinned) return null
    return Math.min(trailingStart.value, index + Number(x % unit > (unit - cachedColumnGap) / 2))
  },
  async reveal(index: number, focus = false) {
    if (props.pageSize && (index < pageStart.value || index >= pageEnd.value)) {
      emit('revealPage', index)
      await nextTick()
    }
    const root = rootRef.value
    if (!root) return
    const targetItem = itemAt(index)
    if (focus && targetItem) focusedKey.value = virtualItemKey(targetItem)
    const rect = root.getBoundingClientRect()
    const view = viewport(root)
    const top = rect.top + Math.floor((index - pageStart.value) / props.columns) * stride.value
    const delta =
      top < view.top
        ? top - view.top
        : top + rowHeight.value > view.bottom
          ? top + rowHeight.value - view.bottom
          : 0
    if (delta) (scrollRoot.value ?? window).scrollBy({ top: delta })
    nearViewport.value = true
    measure()
    await nextTick()
    if (focus)
      root
        .querySelector<HTMLElement>(
          `[data-virtual-index="${index}"] [tabindex="0"], button[data-virtual-index="${index}"], [data-virtual-index="${index}"] a`,
        )
        ?.focus({ preventScroll: true })
  },
}
onMounted(() => {
  props.controller.layoutGrids.add(registration)
  props.controller.grids.set(props.groupId, registration)
  measure()
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  props.controller.layoutGrids.delete(registration)
  props.controller.grids.delete(props.groupId)
})
const marker = computed(() =>
  props.controller.preview.value?.groupId === props.groupId
    ? props.controller.preview.value.index
    : null,
)
function handleTab(event: KeyboardEvent) {
  if (event.key !== 'Tab' || props.controller.source.value || !(event.target instanceof Element))
    return
  const cell = event.target.closest<HTMLElement>('[data-virtual-index]')
  if (!cell) return
  const index = Number(cell.dataset.virtualIndex) + (event.shiftKey ? -1 : 1)
  if (index < pageStart.value || index >= pageEnd.value) return
  event.preventDefault()
  void registration.reveal(index, true)
}

defineExpose({ element: rootRef })
</script>

<template>
  <div
    ref="rootRef"
    v-bind="$attrs"
    class="quick-link-virtual-grid"
    :data-virtual-group="groupId"
    @keydown.capture="handleTab"
    :style="{
      gridTemplateRows: `repeat(${Math.max(1, rows)}, ${rowHeight}px)${minimumRows ? ' 0px' : ''}`,
    }"
  >
    <div
      v-for="{ index, item, key } in renderedCells"
      :key="key"
      class="quick-link-virtual-cell"
      :data-virtual-index="index"
      :style="[
        position(index),
        { display: index < pageStart || index >= pageEnd ? 'none' : undefined },
      ]"
      @focusin="focusedKey = key"
      @focusout="focusedKey = null"
    >
      <slot :item="item" />
    </div>
    <slot name="extra" :position="position" :page-start="pageStart" :page-end="pageEnd" />
    <div
      v-if="add && addIndex >= pageStart && addIndex < pageEnd"
      class="quick-link-virtual-cell"
      data-virtual-add
      :data-virtual-index="addIndex"
      :style="position(addIndex)"
    >
      <slot name="add" />
    </div>
    <div
      v-if="
        marker !== null &&
        marker >= pageStart &&
        (marker < pageEnd || (order && marker === pageEnd && pageEnd > pageStart))
      "
      class="quick-link-virtual-marker"
      :style="
        marker === pageEnd ? { ...position(marker - 1), justifySelf: 'end' } : position(marker)
      "
    />
  </div>
</template>

<style>
.quick-link-virtual-grid {
  position: relative;
  min-width: 0;
}

.quick-link-virtual-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-width: 0;
}

.quick-link-virtual-marker {
  z-index: 2;
  place-self: stretch start;
  width: 3px;
  height: 100%;
  pointer-events: none;
  background: var(--el-color-primary);
}
</style>
