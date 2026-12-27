<script setup lang="ts">
import '@newtab/styles/widgets.scss'
import type { StyleValue } from 'vue'

import { useTranslation } from 'i18next-vue'
import WidgetsRound from '~icons/ic/round-widgets'

import { useSettingsStore } from '@/shared/settings'
import type { WidgetId } from '@/shared/widgets'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import { FOCUS_STATE } from '@newtab/shared/keys'

import {
  useInjectedWidgetCorridors,
  useWidgetSurfaceClasses,
  WIDGET_DIMENSIONS,
} from '../Widgets/composables/useWidgetCorridors'
import { useWidgetsStore } from '../Widgets/composables/useWidgetsState'
import PomodoroWidgetCard from '../Widgets/PomodoroWidgetCard.vue'
import TodoWidgetCard from '../Widgets/TodoWidgetCard.vue'
import WidgetPill from '../Widgets/WidgetPill.vue'

const props = defineProps<{
  minimalMode: boolean
}>()

const { t } = useTranslation()
const settings = useSettingsStore()
const dialogs = useAppDialogs()
const focusStore = inject(FOCUS_STATE)
const store = useWidgetsStore()
const { geometry } = useInjectedWidgetCorridors()

const btnRef = useTemplateRef<HTMLElement>('btnRef')
const trayRef = useTemplateRef<HTMLElement>('trayRef')

const trayOpen = ref(false)
const trayClosing = ref(false)
const expandedWidgetId = ref<WidgetId | null>(null)
const animKey = ref(0)
let closeTimer: number | null = null

const animEnabled = computed(() => settings.perf.dialog.animation)

const visibleInActionBar = computed(() => {
  if (!geometry.value.isCompactActionMode || !store.hasPinnedWidgets) return false
  if (props.minimalMode) {
    return (
      store.layout.pomodoro.pinned &&
      store.isPomodoroRunning &&
      store.pomodoro.settings.keepInMinimal
    )
  }
  return true
})

const showLiveTime = computed(() => store.layout.pomodoro.pinned && store.isPomodoroRunning)

const trayItems = computed<WidgetId[]>(() => {
  if (props.minimalMode) {
    return store.layout.pomodoro.pinned && store.isPomodoroRunning ? ['pomodoro'] : []
  }
  return store.pinnedIds
})

const { surfaceClasses, popoverSurfaceClasses: trayCardSurfaceClasses } = useWidgetSurfaceClasses()

const isTop = computed(() => geometry.value.effectiveActionPos.startsWith('top'))
const isLeft = computed(() => geometry.value.effectiveActionPos.endsWith('left'))

const trayStyle = computed<StyleValue>(() => {
  const maxWidth = Math.max(220, geometry.value.viewportWidth - 32)
  const width = expandedWidgetId.value
    ? Math.min(WIDGET_DIMENSIONS[expandedWidgetId.value].expandedW, maxWidth)
    : Math.min(252, maxWidth)
  const height = expandedWidgetId.value
    ? `${WIDGET_DIMENSIONS[expandedWidgetId.value].expandedH}px`
    : 'auto'

  return {
    top: isTop.value ? 'calc(72px + env(safe-area-inset-top, 0px))' : 'auto',
    bottom: isTop.value ? 'auto' : 'calc(72px + env(safe-area-inset-bottom, 0px))',
    left: isLeft.value ? 'calc(20px + env(safe-area-inset-left, 0px))' : 'auto',
    right: isLeft.value ? 'auto' : 'calc(20px + env(safe-area-inset-right, 0px))',
    width: `${width}px`,
    height,
  }
})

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

function clearCloseTimer() {
  if (closeTimer !== null) {
    window.clearTimeout(closeTimer)
    closeTimer = null
  }
}

function openTray() {
  clearCloseTimer()
  trayClosing.value = false
  expandedWidgetId.value = null
  trayOpen.value = true
  animKey.value += 1
}

function closeTrayGracefully(immediate = false) {
  if (!trayOpen.value) return
  if (immediate || !animEnabled.value) {
    clearCloseTimer()
    trayClosing.value = false
    trayOpen.value = false
    expandedWidgetId.value = null
    return
  }
  if (trayClosing.value) return
  trayClosing.value = true
  const count = expandedWidgetId.value ? 1 : trayItems.value.length
  const totalMs = 200 + Math.max(0, count - 1) * 45
  clearCloseTimer()
  closeTimer = window.setTimeout(() => {
    trayClosing.value = false
    trayOpen.value = false
    expandedWidgetId.value = null
    closeTimer = null
  }, totalMs)
}

function toggleTray() {
  if (trayOpen.value && !trayClosing.value) {
    closeTrayGracefully()
  } else {
    openTray()
  }
}

function expandWidgetInTray(id: WidgetId) {
  expandedWidgetId.value = id
  animKey.value += 1
}

function backToList() {
  expandedWidgetId.value = null
  animKey.value += 1
}

function openFullDialog(id: WidgetId) {
  closeTrayGracefully(true)
  dialogs.open(id)
}

watch(
  () => [geometry.value.isCompactActionMode, focusStore?.isFocused, visibleInActionBar.value],
  ([compact, focused, visible]) => {
    if (!compact || focused || !visible) {
      closeTrayGracefully(true)
    }
  },
)

function handleDocumentPointerDown(event: PointerEvent) {
  if (!trayOpen.value || trayClosing.value) return
  const target = event.target as Node | null
  // 触摸点击胶囊就地切换卡片时，原胶囊节点已脱离 DOM，必须忽略脱离节点的事件
  if (!target || !target.isConnected) return
  const path = event.composedPath()
  if (
    (trayRef.value && path.includes(trayRef.value)) ||
    (btnRef.value && path.includes(btnRef.value))
  ) {
    return
  }
  closeTrayGracefully()
}

function handleDocumentKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && trayOpen.value && !trayClosing.value) {
    closeTrayGracefully()
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown)
  document.addEventListener('keydown', handleDocumentKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  document.removeEventListener('keydown', handleDocumentKeydown)
  clearCloseTimer()
})
</script>

<template>
  <div
    v-if="visibleInActionBar"
    ref="btnRef"
    role="button"
    tabindex="0"
    :aria-label="t('widgets.common.openWidgets')"
    :aria-expanded="trayOpen && !trayClosing"
    class="action-btn widgets-action-btn"
    :class="{
      'widgets-action-btn--live': showLiveTime,
      'widgets-action-btn--active': trayOpen && !trayClosing,
    }"
    @pointerdown.stop
    @click.stop="toggleTray"
    @keydown.enter.stop="toggleTray"
    @keydown.space.prevent.stop="toggleTray"
  >
    <el-badge is-dot :offset="[2, 1]" :hidden="!showLiveTime" class="widgets-action-btn__badge">
      <span class="widgets-action-btn__content">
        <el-icon><widgets-round /></el-icon>
        <span v-if="showLiveTime" class="widgets-action-btn__time">
          {{ store.formattedRemaining }}
        </span>
      </span>
    </el-badge>
  </div>

  <teleport to="body">
    <div
      v-if="trayOpen && visibleInActionBar"
      ref="trayRef"
      class="lemon-widgets-tray"
      :class="[
        isTop ? 'lemon-widgets-tray--down' : 'lemon-widgets-tray--up',
        { 'lemon-widget-no-anim': !animEnabled },
      ]"
      :style="trayStyle"
      @pointerdown.stop
      @touchstart.stop
      @dblclick.stop
      @contextmenu.stop
    >
      <div
        v-if="expandedWidgetId"
        :key="`card-${expandedWidgetId}-${animKey}`"
        class="lemon-widgets-tray-card lemon-widget-surface"
        :class="[
          trayCardSurfaceClasses,
          trayClosing ? 'lemon-widget-tray-exit' : 'lemon-widget-tray-enter',
        ]"
        :style="[itemAnimStyle(0, 1), { width: '100%', height: '100%' }]"
      >
        <todo-widget-card
          v-if="expandedWidgetId === 'todo'"
          mode="tray"
          @back="backToList"
          @close="closeTrayGracefully()"
          @open-full="openFullDialog('todo')"
        />
        <pomodoro-widget-card
          v-else
          mode="tray"
          @back="backToList"
          @close="closeTrayGracefully()"
          @open-full="openFullDialog('pomodoro')"
        />
      </div>

      <template v-else>
        <div
          v-for="(id, idx) in trayItems"
          :key="`pill-${id}-${animKey}`"
          class="lemon-widgets-tray-pill lemon-widget-surface"
          :class="[
            surfaceClasses,
            trayClosing ? 'lemon-widget-tray-exit' : 'lemon-widget-tray-enter',
          ]"
          :style="itemAnimStyle(idx, trayItems.length)"
        >
          <widget-pill
            :widget-id="id"
            :draggable="false"
            in-tray
            @expand="expandWidgetInTray(id)"
          />
        </div>
      </template>
    </div>
  </teleport>
</template>
