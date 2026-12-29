<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import WidgetsRound from '~icons/ic/round-widgets'

import {
  isWidgetBuiltInAppId,
  normalizeBuiltInAppOrder,
  type BuiltInAppId,
} from '@/shared/builtinAppIds'
import { useSettingsStore } from '@/shared/settings'
import { type WidgetId } from '@/shared/widgets'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import { FOCUS_STATE } from '@newtab/shared/keys'
import { prefersReducedMotion } from '@newtab/shared/motion'

import { useInjectedWidgetCorridors } from '../Widgets/composables/useWidgetCorridors'
import { useWidgetsStore } from '../Widgets/composables/useWidgetsState'

const loadWidgetsTray = () => import('../Widgets/WidgetsTray.vue')
const WidgetsTray = defineAsyncComponent(loadWidgetsTray)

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
const trayOpen = ref(false)
const trayClosing = ref(false)
const trayHasExpanded = ref(false)
const animKey = ref(0)
let closeTimer: number | null = null

const animEnabled = computed(() => settings.perf.dialog.animation && !prefersReducedMotion.value)

const orderedBuiltInApps = computed<BuiltInAppId[]>(() =>
  normalizeBuiltInAppOrder(settings.layout.trayAppOrder),
)

const enabledTrayApps = computed<BuiltInAppId[]>(() => {
  const hidden = new Set(settings.layout.hiddenTrayApps)
  return orderedBuiltInApps.value.filter((id) => !hidden.has(id))
})

const alwaysShow = computed(
  () => settings.layout.showWidgetsBtn && enabledTrayApps.value.length > 0,
)

watch(
  alwaysShow,
  (enabled) => {
    if (enabled) void store.init(true)
  },
  { immediate: true },
)

const minimalActiveIds = computed<WidgetId[]>(() => {
  const pinnedSet = new Set<WidgetId>(store.pinnedIds)
  return orderedBuiltInApps.value.filter(
    (id): id is WidgetId =>
      isWidgetBuiltInAppId(id) &&
      (alwaysShow.value || pinnedSet.has(id)) &&
      store.isWidgetKeptInMinimal(id),
  )
})

const trayItems = computed<readonly BuiltInAppId[]>(() => {
  if (props.minimalMode) return minimalActiveIds.value
  if (alwaysShow.value) {
    if (!geometry.value.isCompactActionMode) return enabledTrayApps.value
    // 窄屏下同时保留已贴到页面的小部件，确保不被隐藏
    const set = new Set<BuiltInAppId>(enabledTrayApps.value)
    for (const id of store.pinnedIds) set.add(id)
    return orderedBuiltInApps.value.filter((id) => set.has(id))
  }
  const pinnedSet = new Set<BuiltInAppId>(store.pinnedIds)
  return orderedBuiltInApps.value.filter((id) => pinnedSet.has(id))
})

function handleReorderTray(fromId: BuiltInAppId, toId: BuiltInAppId) {
  if (fromId === toId) return
  const order = normalizeBuiltInAppOrder(settings.layout.trayAppOrder)
  const fromIdx = order.indexOf(fromId)
  const toIdx = order.indexOf(toId)
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return
  const [moved] = order.splice(fromIdx, 1)
  order.splice(toIdx, 0, moved!)
  settings.layout.trayAppOrder = order
}

const visibleInActionBar = computed(() => {
  const compactPinned = store.ready && geometry.value.isCompactActionMode && store.hasPinnedWidgets
  if (!alwaysShow.value && !compactPinned) return false
  if (props.minimalMode) return minimalActiveIds.value.length > 0
  return trayItems.value.length > 0
})

const liveBadgeText = computed(() =>
  store.getUrgentLiveBadgeText(props.minimalMode, alwaysShow.value),
)
const showLiveTime = computed(() => Boolean(liveBadgeText.value))

function clearCloseTimer() {
  if (closeTimer !== null) {
    window.clearTimeout(closeTimer)
    closeTimer = null
  }
}

function prefetchTray() {
  void loadWidgetsTray()
}

function openTray() {
  clearCloseTimer()
  void store.init(true)
  trayClosing.value = false
  trayHasExpanded.value = false
  trayOpen.value = true
  animKey.value += 1
}

function closeTrayGracefully(immediate = false) {
  if (!trayOpen.value) return
  if (immediate || !animEnabled.value) {
    clearCloseTimer()
    trayClosing.value = false
    trayOpen.value = false
    trayHasExpanded.value = false
    return
  }
  if (trayClosing.value) return
  trayClosing.value = true
  const count = trayHasExpanded.value ? 1 : trayItems.value.length
  const totalMs = 220 + Math.max(0, count - 1) * 45
  clearCloseTimer()
  closeTimer = window.setTimeout(() => {
    trayClosing.value = false
    trayOpen.value = false
    trayHasExpanded.value = false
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

watch(
  () => [focusStore?.isFocused, visibleInActionBar.value, dialogs.launchpadVisible.value],
  ([focused, visible, launchpadOpen]) => {
    if (focused || !visible || launchpadOpen) {
      closeTrayGracefully(true)
    }
  },
)

onBeforeUnmount(clearCloseTimer)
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
      'action-btn--active': trayOpen && !trayClosing,
    }"
    @pointerenter="prefetchTray"
    @pointerdown.stop
    @click.stop="toggleTray"
    @keydown.enter.stop="toggleTray"
    @keydown.space.prevent.stop="toggleTray"
  >
    <el-badge is-dot :offset="[2, 1]" :hidden="!showLiveTime" class="widgets-action-btn__badge">
      <span class="widgets-action-btn__content">
        <el-icon><widgets-round /></el-icon>
        <span v-if="showLiveTime" class="widgets-action-btn__time">
          {{ liveBadgeText }}
        </span>
      </span>
    </el-badge>
  </div>

  <widgets-tray
    v-if="trayOpen && visibleInActionBar"
    :items="trayItems"
    :closing="trayClosing"
    :anim-key="animKey"
    :btn-el="btnRef"
    @expanded-change="trayHasExpanded = $event"
    @reorder="handleReorderTray"
    @close="closeTrayGracefully()"
    @close-immediate="closeTrayGracefully(true)"
  />
</template>
