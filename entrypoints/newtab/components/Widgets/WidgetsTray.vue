<script setup lang="ts">
import '@newtab/styles/widgets.scss'
import type { StyleValue } from 'vue'

import { isWidgetBuiltInAppId, type BuiltInAppId } from '@/shared/builtinAppIds'
import { useSettingsStore } from '@/shared/settings'
import type { WidgetId } from '@/shared/widgets'

import { useAppDialogs } from '@newtab/composables/appDialogs'

import {
  useInjectedWidgetCorridors,
  useWidgetSurfaceClasses,
  WIDGET_DIMENSIONS,
} from './composables/useWidgetCorridors'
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
}>()

const settings = useSettingsStore()
const dialogs = useAppDialogs()
const { geometry } = useInjectedWidgetCorridors()
const { surfaceClasses, popoverSurfaceClasses: trayCardSurfaceClasses } = useWidgetSurfaceClasses()

const trayRef = useTemplateRef<HTMLElement>('trayRef')
const expandedWidgetId = ref<WidgetId | null>(null)
const localAnimKey = ref(0)

const animEnabled = computed(() => settings.perf.dialog.animation)
const isTop = computed(() => geometry.value.effectiveActionPos.startsWith('top'))
const isLeft = computed(() => geometry.value.effectiveActionPos.endsWith('left'))
const trayMaxHeight = computed(() => Math.max(180, geometry.value.viewportHeight - 92))
const trayScrollable = computed(
  () => !expandedWidgetId.value && props.items.length * 58 > trayMaxHeight.value,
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
  () => props.animKey,
  () => {
    expandedWidgetId.value = null
  },
)

function itemAnimStyle(index: number, total: number): StyleValue {
  // 进场由近及远错峰 70ms；退场 LIFO 后进先出（最远的先缩回），错峰 45ms
  const reverseIdx = Math.max(0, total - 1 - index)
  return {
    '--enter-x': isLeft.value ? '-40px' : '40px',
    '--enter-y': isTop.value ? '-6px' : '6px',
    '--stagger': `${index * 70}ms`,
    '--exit-stagger': `${reverseIdx * 45}ms`,
  }
}

function handlePillExpand(id: BuiltInAppId) {
  if (!isWidgetBuiltInAppId(id)) {
    openFullDialog(id)
    return
  }
  expandedWidgetId.value = id
  localAnimKey.value += 1
}

function backToList() {
  expandedWidgetId.value = null
  localAnimKey.value += 1
}

function openFullDialog(id: BuiltInAppId) {
  emit('closeImmediate')
  dialogs.open(id)
}

function handleDocumentPointerDown(event: PointerEvent) {
  if (props.closing) return
  const target = event.target as Node | null
  // 触摸点击胶囊就地切换卡片时，原胶囊节点已脱离 DOM，必须忽略脱离节点的事件
  if (!target || !target.isConnected) return
  const path = event.composedPath()
  if ((trayRef.value && path.includes(trayRef.value)) || (props.btnEl && path.includes(props.btnEl))) {
    return
  }
  emit('close')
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
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  document.removeEventListener('keydown', handleDocumentKeydown)
})
</script>

<template>
  <teleport to="body">
    <div
      ref="trayRef"
      class="lemon-widgets-tray"
      :class="[
        isTop ? 'lemon-widgets-tray--down' : 'lemon-widgets-tray--up',
        {
          'lemon-widgets-tray--scrollable': trayScrollable,
          'lemon-widget-no-anim': !animEnabled,
        },
      ]"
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
          @back="backToList"
          @close="emit('close')"
          @open-full="openFullDialog(expandedWidgetId)"
        />
      </div>

      <template v-else>
        <div
          v-for="(id, idx) in items"
          :key="`pill-${id}-${animKey}-${localAnimKey}`"
          class="lemon-widgets-tray-pill lemon-widget-surface"
          :class="[surfaceClasses, closing ? 'lemon-widget-tray-exit' : 'lemon-widget-tray-enter']"
          :style="itemAnimStyle(idx, items.length)"
        >
          <widget-pill
            :widget-id="id"
            :draggable="false"
            in-tray
            @expand="handlePillExpand(id)"
          />
        </div>
      </template>
    </div>
  </teleport>
</template>
