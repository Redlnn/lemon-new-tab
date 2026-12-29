<script setup lang="ts">
import '@newtab/styles/widgets.scss'
import { useStorage } from '@vueuse/core'
import type { StyleValue } from 'vue'

import { DragDropProvider, type DragEndEvent } from '@dnd-kit/vue'

import { isWidgetBuiltInAppId, type BuiltInAppId } from '@/shared/builtinAppIds'
import { useSettingsStore } from '@/shared/settings'
import type { WidgetId } from '@/shared/widgets'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import { dndPluginsWithoutCursor, dndSensors } from '@newtab/shared/dnd'
import { prefersReducedMotion } from '@newtab/shared/motion'

import {
  isOutsidePointerEvent,
  useInjectedWidgetCorridors,
  useWidgetSurfaceClasses,
  WIDGET_DIMENSIONS,
} from './composables/useWidgetCorridors'
import { useWidgetsStore } from './composables/useWidgetsState'
import CountdownTrayGroup from './CountdownTrayGroup.vue'
import TraySortableItem from './TraySortableItem.vue'
import { WIDGET_CARD_COMPONENTS } from './widgetCards'
import WidgetPill from './WidgetPill.vue'

const props = defineProps<{
  items: readonly BuiltInAppId[]
  closing: boolean
  animKey: number
  btnEl: HTMLElement | null
}>()

const emit = defineEmits<{
  close: []
  closeImmediate: []
  expandedChange: [expanded: boolean]
  reorder: [fromId: BuiltInAppId, toId: BuiltInAppId]
}>()

const settings = useSettingsStore()
const dialogs = useAppDialogs()
const store = useWidgetsStore()
const { geometry } = useInjectedWidgetCorridors()
const { surfaceClasses, popoverSurfaceClasses: trayCardSurfaceClasses } = useWidgetSurfaceClasses()

const trayRef = useTemplateRef<HTMLElement>('trayRef')
const expandedWidgetId = ref<WidgetId | null>(null)
const expandedCountdownFocusId = ref<string | null>(null)
const localAnimKey = ref(0)
const listEntering = ref(false)
let enterTimer: number | null = null

const animEnabled = computed(() => settings.perf.dialog.animation && !prefersReducedMotion.value)

function clearEnterTimer() {
  if (enterTimer !== null) {
    window.clearTimeout(enterTimer)
    enterTimer = null
  }
}

function finishListEntering() {
  clearEnterTimer()
  listEntering.value = false
}

function triggerListEntering(count: number) {
  clearEnterTimer()
  if (!animEnabled.value || count <= 0) {
    listEntering.value = false
    return
  }
  listEntering.value = true
  const totalMs = 380 + Math.max(0, count - 1) * 70 + 60
  enterTimer = window.setTimeout(() => {
    listEntering.value = false
    enterTimer = null
  }, totalMs)
}
const isTop = computed(() => geometry.value.effectiveActionPos.startsWith('top'))
const isLeft = computed(() => geometry.value.effectiveActionPos.endsWith('left'))
const trayMaxHeight = computed(() => Math.max(180, geometry.value.viewportHeight - 92))

// 统一用正向 column 排布避免 column-reverse 拖拽坐标翻转；底部操作区通过数据倒序保持首项贴近按钮
const displayedItems = computed<BuiltInAppId[]>(() =>
  isTop.value ? [...props.items] : [...props.items].reverse(),
)

// 仅保存在本机浏览器（不参与设置同步），默认收起
const countdownTrayExpanded = useStorage('lemon-countdown-tray-expanded', false)

const isCountdownGrouped = computed(
  () => store.countdownTray.showMultiple && store.trayCountdowns.length > 1,
)

const estimatedTrayHeight = computed(() => {
  if (expandedWidgetId.value) return 0
  let height = Math.max(0, displayedItems.value.length - 1) * 8
  for (const id of displayedItems.value) {
    if (id === 'countdown' && isCountdownGrouped.value && countdownTrayExpanded.value) {
      height += 54 + store.trayCountdowns.length * 38 + 14
    } else {
      height += 56
    }
  }
  return height
})

const trayScrollable = computed(
  () => !expandedWidgetId.value && estimatedTrayHeight.value > trayMaxHeight.value,
)

const trayStyle = computed<StyleValue>(() => {
  const maxWidth = Math.max(220, geometry.value.viewportWidth - 32)
  const maxHeight = trayMaxHeight.value
  const width = expandedWidgetId.value
    ? Math.min(WIDGET_DIMENSIONS[expandedWidgetId.value].expandedW, maxWidth)
    : Math.min(252, maxWidth)
  const height = expandedWidgetId.value
    ? `${Math.min(WIDGET_DIMENSIONS[expandedWidgetId.value].expandedH, maxHeight)}px`
    : 'auto'

  return {
    top: isTop.value ? 'calc(72px + env(safe-area-inset-top, 0px))' : 'auto',
    bottom: isTop.value ? 'auto' : 'calc(72px + env(safe-area-inset-bottom, 0px))',
    left: isLeft.value ? 'calc(20px + env(safe-area-inset-left, 0px))' : 'auto',
    right: isLeft.value ? 'auto' : 'calc(20px + env(safe-area-inset-right, 0px))',
    width: `${width}px`,
    height,
    maxHeight: `${maxHeight}px`,
  }
})

watch(expandedWidgetId, (id) => {
  emit('expandedChange', Boolean(id))
})

watch(
  () => [props.animKey, localAnimKey.value, expandedWidgetId.value] as const,
  ([, , expanded]) => {
    if (expanded) {
      finishListEntering()
      return
    }
    triggerListEntering(props.items.length)
  },
  { immediate: true },
)

watch(
  () => props.animKey,
  () => {
    expandedWidgetId.value = null
    expandedCountdownFocusId.value = null
  },
)

function itemAnimStyle(index: number, total: number): StyleValue {
  // 进场由近及远错峰 70ms；退场 LIFO 后进先出（最远的先缩回），错峰 45ms
  const anchorIdx = isTop.value ? index : Math.max(0, total - 1 - index)
  const reverseIdx = Math.max(0, total - 1 - anchorIdx)
  return {
    '--enter-x': isLeft.value ? '-40px' : '40px',
    '--enter-y': isTop.value ? '-6px' : '6px',
    '--stagger': `${anchorIdx * 70}ms`,
    '--exit-stagger': `${reverseIdx * 45}ms`,
  }
}

function handlePillExpand(id: BuiltInAppId, countdownFocusId: string | null = null) {
  if (!isWidgetBuiltInAppId(id)) {
    openFullDialog(id)
    return
  }
  expandedCountdownFocusId.value = id === 'countdown' ? countdownFocusId : null
  expandedWidgetId.value = id
  localAnimKey.value += 1
}

function backToList() {
  expandedWidgetId.value = null
  expandedCountdownFocusId.value = null
  localAnimKey.value += 1
}

function openFullDialog(id: BuiltInAppId) {
  emit('closeImmediate')
  dialogs.open(id)
}

type TrayAppDndData = { kind: 'tray-app'; id: BuiltInAppId; index: number }
type TrayCountdownDndData = { kind: 'tray-countdown'; id: string; index: number }
type TrayDndData = TrayAppDndData | TrayCountdownDndData

function getTrayDndData(source: unknown): TrayDndData | null {
  const data = (source as { data?: unknown } | null)?.data
  if (!data || typeof data !== 'object') return null
  const { kind } = data as { kind?: unknown }
  if (kind === 'tray-app' || kind === 'tray-countdown') return data as TrayDndData
  return null
}

function handleDragEnd(event: DragEndEvent) {
  if (event.canceled) return
  const source = event.operation.source as {
    data?: unknown
    initialIndex?: unknown
    index?: unknown
  } | null
  const data = getTrayDndData(source)
  const from = typeof source?.initialIndex === 'number' ? source.initialIndex : data?.index
  const to = typeof source?.index === 'number' ? source.index : from
  if (!data || from === undefined || to === undefined || from === to) return

  if (data.kind === 'tray-app') {
    const targetId = displayedItems.value[to]
    if (targetId && targetId !== data.id) {
      emit('reorder', data.id, targetId)
    }
    return
  }

  void store.reorderVisibleTrayCountdowns(from, to)
}

const expandedCardProps = computed(() =>
  expandedWidgetId.value === 'countdown'
    ? { focusCountdownId: expandedCountdownFocusId.value }
    : {},
)

function handleDocumentPointerDown(event: PointerEvent) {
  if (props.closing) return
  const dismissed = isOutsidePointerEvent(event, (path) =>
    Boolean(
      (trayRef.value && path.includes(trayRef.value)) ||
      (props.btnEl && path.includes(props.btnEl)),
    ),
  )
  if (dismissed) emit('close')
}

function handleDocumentKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && !props.closing) {
    emit('close')
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown)
  document.addEventListener('keydown', handleDocumentKeydown)
})

onBeforeUnmount(() => {
  clearEnterTimer()
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  document.removeEventListener('keydown', handleDocumentKeydown)
})
</script>

<template>
  <teleport to="body">
    <div
      ref="trayRef"
      class="lemon-widgets-tray"
      :class="{
        'lemon-widgets-tray--scrollable': trayScrollable,
        'lemon-widget-no-anim': !animEnabled,
      }"
      :style="trayStyle"
      @pointerdown.stop
      @touchstart.stop
      @dblclick.stop
      @contextmenu.stop
    >
      <div
        v-if="expandedWidgetId"
        :key="`card-${expandedWidgetId}-${animKey}-${localAnimKey}`"
        class="lemon-widgets-tray-card lemon-widget-surface"
        :class="[
          trayCardSurfaceClasses,
          closing ? 'lemon-widget-tray-exit' : 'lemon-widget-tray-enter',
        ]"
        :style="[itemAnimStyle(0, 1), { width: '100%', height: '100%' }]"
      >
        <component
          :is="WIDGET_CARD_COMPONENTS[expandedWidgetId]"
          mode="tray"
          v-bind="expandedCardProps"
          @back="backToList"
          @close="emit('close')"
          @open-full="openFullDialog(expandedWidgetId)"
        />
      </div>

      <DragDropProvider
        v-else
        :sensors="dndSensors"
        :plugins="dndPluginsWithoutCursor"
        @dragStart="finishListEntering"
        @dragEnd="handleDragEnd"
      >
        <tray-sortable-item
          v-for="(id, idx) in displayedItems"
          :key="`pill-${id}-${animKey}-${localAnimKey}`"
          :id="id"
          :index="idx"
          :disabled="closing || displayedItems.length <= 1"
          :entering="listEntering"
          :closing="closing"
          :grouped="id === 'countdown' && isCountdownGrouped"
          :use-external-handle="id === 'countdown' && isCountdownGrouped"
          :surface-classes="surfaceClasses"
          :anim-style="itemAnimStyle(idx, displayedItems.length)"
        >
          <template #default="{ setHandle }">
            <countdown-tray-group
              v-if="id === 'countdown' && isCountdownGrouped"
              :closing="closing"
              :expanded="countdownTrayExpanded"
              :set-handle="setHandle"
              @toggle-expanded="countdownTrayExpanded = !countdownTrayExpanded"
              @expand="handlePillExpand('countdown')"
              @expand-item="handlePillExpand('countdown', $event)"
            />
            <widget-pill
              v-else
              :widget-id="id"
              :draggable="false"
              in-tray
              @expand="handlePillExpand(id)"
            />
          </template>
        </tray-sortable-item>
      </DragDropProvider>
    </div>
  </teleport>
</template>
