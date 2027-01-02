<script setup lang="ts">
import '@newtab/styles/widgets.scss'
import type { StyleValue } from 'vue'

import { DragDropProvider, type DragEndEvent } from '@dnd-kit/vue'
import type { DropdownInstance } from 'element-plus'
import { useTranslation } from 'i18next-vue'
import Pin12Regular from '~icons/fluent/pin-12-regular'
import OpenInFullRound from '~icons/ic/round-open-in-full'
import RemoveRound from '~icons/ic/round-remove'
import UnfoldMoreRound from '~icons/ic/round-unfold-more'

import { useSettingsStore } from '@/shared/settings'
import type { WidgetId } from '@/shared/widgets'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import usePerfClasses from '@newtab/composables/usePerfClasses'
import { useDismissOnOutsideContextMenu } from '@newtab/composables/useVirtualContextMenu'
import { dndPluginsWithoutCursor, dndSensors } from '@newtab/shared/dnd'
import { FOCUS_STATE } from '@newtab/shared/keys'
import { prefersReducedMotion } from '@newtab/shared/motion'

import {
  clamp,
  EDGE_PADDING,
  isOutsidePointerEvent,
  useInjectedWidgetCorridors,
  useWidgetSurfaceClasses,
  WIDGET_DIMENSIONS,
  type ResolvedWidgetRect,
} from './composables/useWidgetCorridors'
import { useWidgetsStore } from './composables/useWidgetsState'
import CountdownTrayGroup from './CountdownTrayGroup.vue'
import { WIDGET_CARD_COMPONENTS } from './widgetCards'
import WidgetPill from './WidgetPill.vue'

const props = defineProps<{
  minimalMode: boolean
  idleActive: boolean
}>()

const { t } = useTranslation()
const settings = useSettingsStore()
const dialogs = useAppDialogs()
const focusStore = inject(FOCUS_STATE)
const store = useWidgetsStore()
const { geometry, desktopRects, computeDragTarget } = useInjectedWidgetCorridors()

const layerRef = useTemplateRef<HTMLElement>('layerRef')
const popoverRef = useTemplateRef<HTMLElement>('popoverRef')
const ctxDropdownRef = useTemplateRef<DropdownInstance>('ctxDropdownRef')

const { surfaceClasses, popoverSurfaceClasses } = useWidgetSurfaceClasses()
const menuPerf = usePerfClasses(() => settings.perf.quickLinks)
const ctxPopperClass = menuPerf('context-menu-popper', {
  extra: 'context-menu-popper--quick-links',
})

const ctxTarget = ref<ResolvedWidgetRect | null>(null)
const ctxMenuOpen = ref(false)
const ctxPoint = ref({ x: 0, y: 0 })
const ctxTriggerRef = {
  getBoundingClientRect: () =>
    DOMRect.fromRect({ x: ctxPoint.value.x, y: ctxPoint.value.y, width: 0, height: 0 }),
}

useDismissOnOutsideContextMenu(ctxMenuOpen, () => ctxDropdownRef.value?.handleClose())

function handleCardContextMenu(event: MouseEvent, rect: ResolvedWidgetRect) {
  event.stopPropagation()
  if (!rect.collapsed) {
    const target = event.target as HTMLElement | null
    if (!target?.closest('.lemon-widget-header')) return
  }
  event.preventDefault()
  ctxTarget.value = rect
  ctxPoint.value = { x: event.clientX, y: event.clientY }
  ctxDropdownRef.value?.handleOpen()
}

function unpinWidget(id: WidgetId) {
  if (activePopoverId.value === id) activePopoverId.value = null
  void store.setWidgetPinned(id, false)
}

const animEnabled = computed(() => settings.perf.dialog.animation && !prefersReducedMotion.value)

const ENTER_DURATION_MS = 420
const ENTER_STAGGER_MS = 65
const ENTER_FALLBACK_BUFFER_MS = 160

const renderedCards = computed(() =>
  Object.values(desktopRects.value)
    .filter((item): item is ResolvedWidgetRect => Boolean(item))
    .sort((a, b) => (a.side === b.side ? a.top - b.top : a.side === 'left' ? -1 : 1)),
)

const enteringDelays = ref<Map<WidgetId, number>>(new Map())
const enterTimerIds = new Map<WidgetId, number>()

function finishEnterAnimation(id: WidgetId) {
  const timer = enterTimerIds.get(id)
  if (timer !== undefined) {
    window.clearTimeout(timer)
    enterTimerIds.delete(id)
  }
  if (!enteringDelays.value.has(id)) return
  const updated = new Map(enteringDelays.value)
  updated.delete(id)
  enteringDelays.value = updated
}

function triggerEnterAnimation(ids: readonly WidgetId[]) {
  if (!animEnabled.value || ids.length === 0) return
  const idSet = new Set(ids)
  const rects = renderedCards.value.filter((rect) => idSet.has(rect.id))
  if (rects.length === 0) return

  // 左右两侧同步启动，每侧按实际纵坐标 top 从上到下依次错峰进场
  const sideRank: Record<'left' | 'right', number> = { left: 0, right: 0 }
  const next = new Map(enteringDelays.value)
  for (const rect of rects) {
    const delay = sideRank[rect.side] * ENTER_STAGGER_MS
    sideRank[rect.side] += 1
    next.set(rect.id, delay)
    const oldTimer = enterTimerIds.get(rect.id)
    if (oldTimer !== undefined) window.clearTimeout(oldTimer)
    const fallbackMs = ENTER_DURATION_MS + delay + ENTER_FALLBACK_BUFFER_MS
    enterTimerIds.set(
      rect.id,
      window.setTimeout(() => finishEnterAnimation(rect.id), fallbackMs),
    )
  }
  enteringDelays.value = next
}

function handleCardAnimationEnd(id: WidgetId, event: AnimationEvent) {
  if (event.target !== event.currentTarget || event.animationName !== 'lemonWidgetSlideInEdge') {
    return
  }
  finishEnterAnimation(id)
}

watch(
  [() => geometry.value.isCompactActionMode, () => store.pinnedIds] as const,
  ([compact, currentIds], prev) => {
    if (compact) {
      activePopoverId.value = null
      ctxDropdownRef.value?.handleClose()
      return
    }
    if (prev === undefined || prev[0]) {
      triggerEnterAnimation(currentIds)
    } else {
      const prevIds = new Set(prev[1])
      const newlyPinned = currentIds.filter((id) => !prevIds.has(id))
      if (newlyPinned.length > 0) triggerEnterAnimation(newlyPinned)
    }
  },
  { immediate: true },
)

// ==================== 桌面胶囊临时展开浮层 ====================
const activePopoverId = ref<WidgetId | null>(null)
const expandedCountdownFocusId = ref<string | null>(null)

watch(activePopoverId, (id) => {
  if (id !== 'countdown') expandedCountdownFocusId.value = null
})

watch(
  () => Boolean(focusStore?.isFocused) || dialogs.launchpadVisible.value,
  (dismiss) => {
    if (dismiss) {
      activePopoverId.value = null
      ctxDropdownRef.value?.handleClose()
    }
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
  const W = geometry.value.viewportWidth
  const H = geometry.value.viewportHeight
  const corr = geometry.value.corridors[pillRect.side]
  const width = Math.min(dims.expandedW, Math.max(220, W - EDGE_PADDING * 2))
  const height = Math.min(dims.expandedH, Math.max(200, H - EDGE_PADDING * 2))

  // 水平优先对齐胶囊外边缘，并钳制在视口安全区内
  const rawLeft = pillRect.side === 'left' ? pillRect.left : pillRect.left + pillRect.width - width
  const left = Math.round(clamp(rawLeft, EDGE_PADDING, W - EDGE_PADDING - width))

  // 纵向优先落在走廊安全区内，走廊高度不足时退回全视口安全区，避免裁切出屏
  const minTop = corr.height >= height ? corr.top : EDGE_PADDING
  const maxTop = corr.height >= height ? corr.bottom - height : H - EDGE_PADDING - height
  const belowTop = pillRect.top + pillRect.height + 10
  const aboveTop = pillRect.top - height - 10
  const idealTop = belowTop <= maxTop ? belowTop : aboveTop >= minTop ? aboveTop : belowTop
  const top = Math.round(clamp(idealTop, minTop, maxTop))

  return {
    id,
    left,
    top,
    width,
    height,
    side: pillRect.side,
  }
})

function handleExpandPill(
  rect: ResolvedWidgetRect,
  forceOpen = false,
  countdownFocusId: string | null = null,
) {
  expandedCountdownFocusId.value = rect.id === 'countdown' ? countdownFocusId : null
  if (!rect.autoCollapsed) {
    void store.setWidgetCollapsed(rect.id, false)
    activePopoverId.value = null
  } else {
    activePopoverId.value = forceOpen || activePopoverId.value !== rect.id ? rect.id : null
  }
}

function handleCollapseCard(id: WidgetId) {
  if (id === 'countdown') expandedCountdownFocusId.value = null
  void store.setWidgetCollapsed(id, true)
}

function handleCountdownRowDragEnd(event: DragEndEvent) {
  if (event.canceled) return
  const source = event.operation.source as {
    data?: unknown
    initialIndex?: unknown
    index?: unknown
  } | null
  const data = source?.data as { kind?: unknown; index?: number } | undefined
  if (data?.kind !== 'tray-countdown') return
  const from = typeof source?.initialIndex === 'number' ? source.initialIndex : data.index
  const to = typeof source?.index === 'number' ? source.index : from
  if (from === undefined || to === undefined || from === to) return

  void store.reorderVisibleTrayCountdowns(from, to)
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

  const { pointerId } = event
  const startX = event.clientX
  const startY = event.clientY
  const startLeft = rect.left
  const startTop = rect.top
  const w = rect.width
  const h = rect.height

  let moved = false
  let latestTarget: ReturnType<typeof computeDragTarget> | null = null

  const beginDragging = () => {
    moved = true
    activePopoverId.value = null
    ctxDropdownRef.value?.handleClose()
    finishEnterAnimation(rect.id)
    latestTarget = computeDragTarget(rect.id, startLeft, startTop, w, h)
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
    const rawLeft = clamp(startLeft + dx, EDGE_PADDING, W - EDGE_PADDING - w)
    const rawTop = clamp(startTop + dy, EDGE_PADDING, H - EDGE_PADDING - h)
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
    if (moved && latestTarget) {
      dragSession.value = null
      void store.setWidgetPlacements(latestTarget.updates)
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
  const dismissed = isOutsidePointerEvent(event, (path) => {
    if (popoverRef.value && path.includes(popoverRef.value)) return true
    return Boolean(
      layerRef.value &&
      path.some(
        (node) => node instanceof HTMLElement && node.dataset.widgetId === activePopoverId.value,
      ),
    )
  })
  if (dismissed) activePopoverId.value = null
}

watch(
  activePopoverId,
  (id, _, onCleanup) => {
    if (!id) return
    document.addEventListener('pointerdown', handleDocumentPointerDown)
    onCleanup(() => {
      document.removeEventListener('pointerdown', handleDocumentPointerDown)
    })
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  stopDragListeners?.()
  for (const timer of enterTimerIds.values()) window.clearTimeout(timer)
  enterTimerIds.clear()
})

function cardStyle(rect: ResolvedWidgetRect): StyleValue {
  const dragging = dragSession.value?.id === rect.id ? dragSession.value : null
  const enterX = rect.side === 'left' ? '-52px' : '52px'
  const stagger = enteringDelays.value.get(rect.id) ?? 0
  return {
    left: `${dragging ? dragging.left : rect.left}px`,
    top: `${dragging ? dragging.top : rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    '--enter-x': enterX,
    '--enter-y': '0px',
    '--stagger': `${stagger}ms`,
  }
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
      :class="{
        'lemon-widget-ghost--pill':
          dragSession.ghost.collapsed && !dragSession.ghost.isCountdownGroup,
        'lemon-widget-ghost--countdown-group': dragSession.ghost.isCountdownGroup,
      }"
      :style="{
        left: `${dragSession.ghost.left}px`,
        top: `${dragSession.ghost.top}px`,
        width: `${dragSession.ghost.width}px`,
        height: `${dragSession.ghost.height}px`,
      }"
    ></div>

    <div
      v-for="rect in renderedCards"
      :key="rect.id"
      :data-widget-id="rect.id"
      class="lemon-widget-card lemon-widget-surface"
      :class="[
        surfaceClasses,
        {
          'lemon-widget-card--pill': rect.collapsed && !rect.isCountdownGroup,
          'lemon-widget-card--countdown-group': rect.isCountdownGroup,
          'lemon-widget-card--dragging': dragSession?.id === rect.id,
          'lemon-widget-card--keep-minimal': store.isWidgetKeptInMinimal(rect.id),
          'lemon-widget-md-enter': enteringDelays.has(rect.id),
        },
      ]"
      :style="cardStyle(rect)"
      @animationend="handleCardAnimationEnd(rect.id, $event)"
      @pointerdown.stop
      @touchstart.stop
      @dblclick.stop
      @contextmenu="handleCardContextMenu($event, rect)"
    >
      <DragDropProvider
        v-if="rect.collapsed && rect.isCountdownGroup"
        :sensors="dndSensors"
        :plugins="dndPluginsWithoutCursor"
        @dragEnd="handleCountdownRowDragEnd"
      >
        <countdown-tray-group
          draggable
          :expanded="store.desktopCountdownExpanded"
          :scrollable-list="Boolean(rect.countdownGroupClipped)"
          @drag-start="startDrag($event, rect, true)"
          @toggle-expanded="store.desktopCountdownExpanded = !store.desktopCountdownExpanded"
          @expand="handleExpandPill(rect)"
          @expand-item="handleExpandPill(rect, true, $event)"
        />
      </DragDropProvider>
      <widget-pill
        v-else-if="rect.collapsed"
        :widget-id="rect.id"
        draggable
        @drag-start="startDrag($event, rect, true)"
        @expand="handleExpandPill(rect)"
      />
      <component
        :is="WIDGET_CARD_COMPONENTS[rect.id]"
        v-else
        mode="desktop"
        v-bind="rect.id === 'countdown' ? { focusCountdownId: expandedCountdownFocusId } : {}"
        @drag-start="startDrag($event, rect, false)"
        @collapse="handleCollapseCard(rect.id)"
        @open-full="handleOpenFull(rect.id)"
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
        <component
          :is="WIDGET_CARD_COMPONENTS[activePopoverRect.id]"
          mode="popover"
          v-bind="
            activePopoverRect.id === 'countdown'
              ? { focusCountdownId: expandedCountdownFocusId }
              : {}
          "
          @close="activePopoverId = null"
          @open-full="handleOpenFull(activePopoverRect.id)"
        />
      </div>
    </teleport>

    <el-dropdown
      ref="ctxDropdownRef"
      :virtual-ref="ctxTriggerRef"
      :show-arrow="false"
      virtual-triggering
      trigger="contextmenu"
      placement="bottom-start"
      :popper-options="{ modifiers: [{ name: 'offset', options: { offset: [0, 0] } }] }"
      :popper-class="ctxPopperClass"
      @visible-change="ctxMenuOpen = $event"
    >
      <template #dropdown>
        <el-dropdown-menu v-if="ctxTarget" class="noselect">
          <el-dropdown-item
            v-if="ctxTarget.collapsed"
            :icon="UnfoldMoreRound"
            @click="handleExpandPill(ctxTarget, true)"
          >
            <span>{{ t('widgets.common.expandCard') }}</span>
          </el-dropdown-item>
          <el-dropdown-item
            v-else
            :icon="RemoveRound"
            @click="store.setWidgetCollapsed(ctxTarget.id, true)"
          >
            <span>{{ t('widgets.common.collapse') }}</span>
          </el-dropdown-item>
          <el-dropdown-item :icon="OpenInFullRound" @click="handleOpenFull(ctxTarget.id)">
            <span>{{ t('widgets.common.openFull') }}</span>
          </el-dropdown-item>
          <el-dropdown-item :icon="Pin12Regular" divided @click="unpinWidget(ctxTarget.id)">
            <span>{{ t('widgets.common.unpinFromPage') }}</span>
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </div>
</template>
