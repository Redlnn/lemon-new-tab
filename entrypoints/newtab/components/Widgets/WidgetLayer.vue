<script setup lang="ts">
import '@newtab/styles/widgets.scss'
import type { StyleValue } from 'vue'

import { useSettingsStore } from '@/shared/settings'
import type { WidgetId } from '@/shared/widgets'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import { FOCUS_STATE } from '@newtab/shared/keys'

import {
  EDGE_PADDING,
  useInjectedWidgetCorridors,
  useWidgetSurfaceClasses,
  WIDGET_DIMENSIONS,
  type ResolvedWidgetRect,
} from './composables/useWidgetCorridors'
import { useWidgetsStore } from './composables/useWidgetsState'
import PomodoroWidgetCard from './PomodoroWidgetCard.vue'
import TodoWidgetCard from './TodoWidgetCard.vue'
import WidgetPill from './WidgetPill.vue'

const props = defineProps<{
  minimalMode: boolean
  idleActive: boolean
}>()

const settings = useSettingsStore()
const dialogs = useAppDialogs()
const focusStore = inject(FOCUS_STATE)
const store = useWidgetsStore()
const { geometry, desktopRects, computeDragTarget } = useInjectedWidgetCorridors()

const layerRef = useTemplateRef<HTMLElement>('layerRef')
const popoverRef = useTemplateRef<HTMLElement>('popoverRef')

const { surfaceClasses, popoverSurfaceClasses } = useWidgetSurfaceClasses()

const animEnabled = computed(() => settings.perf.dialog.animation)

const renderedCards = computed(() =>
  Object.values(desktopRects.value).filter((item): item is ResolvedWidgetRect => Boolean(item)),
)

const enteringIds = ref<Set<WidgetId>>(new Set())
const enterTimerIds = new Map<WidgetId, number>()

function triggerEnterAnimation(ids: readonly WidgetId[]) {
  if (!animEnabled.value || ids.length === 0) return
  const next = new Set(enteringIds.value)
  for (const id of ids) {
    next.add(id)
    const oldTimer = enterTimerIds.get(id)
    if (oldTimer !== undefined) window.clearTimeout(oldTimer)
    const timer = window.setTimeout(() => {
      const updated = new Set(enteringIds.value)
      updated.delete(id)
      enteringIds.value = updated
      enterTimerIds.delete(id)
    }, 650)
    enterTimerIds.set(id, timer)
  }
  enteringIds.value = next
}

watch(
  () => [geometry.value.isCompactActionMode, store.pinnedIds.join(',')] as const,
  ([compact, pinnedKey], prev) => {
    if (compact) {
      activePopoverId.value = null
      return
    }
    const prevCompact = prev?.[0]
    const prevIds = new Set((prev?.[1] ?? '').split(',').filter(Boolean))
    const currentIds = pinnedKey ? (pinnedKey.split(',') as WidgetId[]) : []
    if (prev === undefined || prevCompact) {
      triggerEnterAnimation(currentIds)
    } else {
      const newlyPinned = currentIds.filter((id) => !prevIds.has(id))
      if (newlyPinned.length > 0) triggerEnterAnimation(newlyPinned)
    }
  },
  { immediate: true },
)

// ==================== 桌面胶囊临时展开浮层 ====================
const activePopoverId = ref<WidgetId | null>(null)

watch(
  () => focusStore?.isFocused,
  (focused) => {
    if (focused) activePopoverId.value = null
  },
)

watch(
  () => {
    const id = activePopoverId.value
    if (!id) return null
    const rect = desktopRects.value[id]
    return rect?.collapsed ? id : null
  },
  (stillCollapsedId) => {
    if (activePopoverId.value && stillCollapsedId !== activePopoverId.value) {
      activePopoverId.value = null
    }
  },
)

const activePopoverRect = computed(() => {
  const id = activePopoverId.value
  if (!id || geometry.value.isCompactActionMode) return null
  const pillRect = desktopRects.value[id]
  if (!pillRect || !pillRect.collapsed) return null
  const dims = WIDGET_DIMENSIONS[id]
  const corr = geometry.value.corridors[pillRect.side]
  const left =
    pillRect.side === 'left'
      ? EDGE_PADDING
      : Math.max(EDGE_PADDING, geometry.value.viewportWidth - EDGE_PADDING - dims.expandedW)
  const preferBelow = pillRect.top + pillRect.height + 10 + dims.expandedH <= corr.bottom
  const top = preferBelow
    ? pillRect.top + pillRect.height + 10
    : Math.max(corr.top, pillRect.top - dims.expandedH - 10)
  return {
    id,
    left,
    top,
    width: dims.expandedW,
    height: dims.expandedH,
    side: pillRect.side,
  }
})

function handleExpandPill(rect: ResolvedWidgetRect) {
  if (!rect.autoCollapsed) {
    void store.setWidgetCollapsed(rect.id, false)
    activePopoverId.value = null
  } else {
    activePopoverId.value = activePopoverId.value === rect.id ? null : rect.id
  }
}

function handleOpenFull(id: WidgetId) {
  activePopoverId.value = null
  dialogs.open(id)
}

// ==================== 走廊约束拖拽（带 5px 阈值区分点击展开与拖拽） ====================
interface DragSession {
  id: WidgetId
  left: number
  top: number
  width: number
  height: number
  ghost: ResolvedWidgetRect
}

const DRAG_THRESHOLD_PX = 5
const dragSession = ref<DragSession | null>(null)
let stopDragListeners: (() => void) | null = null

function startDrag(event: PointerEvent, rect: ResolvedWidgetRect, expandOnClick = false) {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  event.stopPropagation()
  stopDragListeners?.()
  stopDragListeners = null

  const pointerId = event.pointerId
  const startX = event.clientX
  const startY = event.clientY
  const startLeft = rect.left
  const startTop = rect.top
  const w = rect.width
  const h = rect.height

  let moved = false
  let latestTarget = computeDragTarget(rect.id, startLeft, startTop, w, h)

  const beginDragging = () => {
    moved = true
    activePopoverId.value = null
    if (enteringIds.value.has(rect.id)) {
      const updated = new Set(enteringIds.value)
      updated.delete(rect.id)
      enteringIds.value = updated
    }
    dragSession.value = {
      id: rect.id,
      left: startLeft,
      top: startTop,
      width: w,
      height: h,
      ghost: latestTarget.rect,
    }
  }

  const onMove = (moveEvent: PointerEvent) => {
    if (moveEvent.pointerId !== pointerId) return
    const dx = moveEvent.clientX - startX
    const dy = moveEvent.clientY - startY
    if (!moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return
      beginDragging()
    }
    const W = geometry.value.viewportWidth
    const H = geometry.value.viewportHeight
    const rawLeft = Math.min(Math.max(startLeft + dx, EDGE_PADDING), W - EDGE_PADDING - w)
    const rawTop = Math.min(Math.max(startTop + dy, EDGE_PADDING), H - EDGE_PADDING - h)
    latestTarget = computeDragTarget(rect.id, rawLeft, rawTop, w, h)
    dragSession.value = {
      id: rect.id,
      left: Math.round(rawLeft),
      top: Math.round(rawTop),
      width: w,
      height: h,
      ghost: latestTarget.rect,
    }
  }

  const finish = (endEvent: PointerEvent) => {
    if (endEvent.pointerId !== pointerId) return
    stopDragListeners?.()
    stopDragListeners = null
    if (moved) {
      dragSession.value = null
      void store.setWidgetPlacement(rect.id, {
        anchor: latestTarget.anchor,
        offsetX: latestTarget.offsetX,
        offsetY: latestTarget.offsetY,
      })
    } else if (expandOnClick && endEvent.type === 'pointerup') {
      // 延迟一帧展开，避免紧随 pointerup 的合成 click 落在新渲染出的卡片关闭/折叠按钮上
      window.requestAnimationFrame(() => {
        handleExpandPill(rect)
      })
    }
  }

  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', finish)
  window.addEventListener('pointercancel', finish)
  stopDragListeners = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', finish)
    window.removeEventListener('pointercancel', finish)
  }
}

function handleDocumentPointerDown(event: PointerEvent) {
  if (!activePopoverId.value) return
  const target = event.target as Node | null
  if (!target || !target.isConnected) return
  const path = event.composedPath()
  if (popoverRef.value && path.includes(popoverRef.value)) return
  if (
    layerRef.value &&
    path.some((node) => node instanceof HTMLElement && node.classList.contains('lemon-widget-card'))
  ) {
    return
  }
  activePopoverId.value = null
}

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  stopDragListeners?.()
  for (const timer of enterTimerIds.values()) window.clearTimeout(timer)
  enterTimerIds.clear()
})

function cardStyle(rect: ResolvedWidgetRect, index: number): StyleValue {
  const dragging = dragSession.value?.id === rect.id ? dragSession.value : null
  const enterX = rect.side === 'left' ? '-52px' : '52px'
  return {
    left: `${dragging ? dragging.left : rect.left}px`,
    top: `${dragging ? dragging.top : rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    '--enter-x': enterX,
    '--enter-y': '0px',
    '--stagger': `${index * 85}ms`,
  }
}

function shouldKeepInMinimal(id: WidgetId): boolean {
  return id === 'pomodoro' && store.isPomodoroRunning && store.pomodoro.settings.keepInMinimal
}
</script>

<template>
  <div
    v-if="!geometry.isCompactActionMode && renderedCards.length > 0"
    ref="layerRef"
    class="lemon-widget-layer"
    :class="{
      'lemon-widget-layer--search-focused': focusStore?.isFocused,
      'lemon-widget-layer--idle': props.idleActive,
      'lemon-widget-layer--minimal': props.minimalMode,
      'lemon-widget-no-anim': !animEnabled,
    }"
  >
    <div
      v-if="dragSession"
      class="lemon-widget-ghost"
      :class="{ 'lemon-widget-ghost--pill': dragSession.ghost.collapsed }"
      :style="{
        left: `${dragSession.ghost.left}px`,
        top: `${dragSession.ghost.top}px`,
        width: `${dragSession.ghost.width}px`,
        height: `${dragSession.ghost.height}px`,
      }"
    ></div>

    <div
      v-for="(rect, idx) in renderedCards"
      :key="rect.id"
      class="lemon-widget-card lemon-widget-surface"
      :class="[
        surfaceClasses,
        {
          'lemon-widget-card--pill': rect.collapsed,
          'lemon-widget-card--dragging': dragSession?.id === rect.id,
          'lemon-widget-card--keep-minimal': shouldKeepInMinimal(rect.id),
          'lemon-widget-md-enter': enteringIds.has(rect.id),
        },
      ]"
      :style="cardStyle(rect, idx)"
      @pointerdown.stop
      @touchstart.stop
      @dblclick.stop
      @contextmenu.stop
    >
      <widget-pill
        v-if="rect.collapsed"
        :widget-id="rect.id"
        draggable
        @drag-start="startDrag($event, rect, true)"
        @expand="handleExpandPill(rect)"
      />
      <todo-widget-card
        v-else-if="rect.id === 'todo'"
        mode="desktop"
        @drag-start="startDrag($event, rect, false)"
        @collapse="store.setWidgetCollapsed('todo', true)"
        @open-full="handleOpenFull('todo')"
      />
      <pomodoro-widget-card
        v-else
        mode="desktop"
        @drag-start="startDrag($event, rect, false)"
        @collapse="store.setWidgetCollapsed('pomodoro', true)"
        @open-full="handleOpenFull('pomodoro')"
      />
    </div>

    <teleport to="body">
      <div
        v-if="activePopoverRect"
        ref="popoverRef"
        class="lemon-widget-popover lemon-widget-surface lemon-widget-md-enter"
        :class="[popoverSurfaceClasses, { 'lemon-widget-no-anim': !animEnabled }]"
        :style="{
          left: `${activePopoverRect.left}px`,
          top: `${activePopoverRect.top}px`,
          width: `${activePopoverRect.width}px`,
          height: `${activePopoverRect.height}px`,
          '--enter-x': activePopoverRect.side === 'left' ? '-36px' : '36px',
          '--enter-y': '0px',
          '--stagger': '0ms',
        }"
        @pointerdown.stop
        @touchstart.stop
        @dblclick.stop
        @contextmenu.stop
      >
        <todo-widget-card
          v-if="activePopoverRect.id === 'todo'"
          mode="popover"
          @close="activePopoverId = null"
          @open-full="handleOpenFull('todo')"
        />
        <pomodoro-widget-card
          v-else
          mode="popover"
          @close="activePopoverId = null"
          @open-full="handleOpenFull('pomodoro')"
        />
      </div>
    </teleport>
  </div>
</template>
