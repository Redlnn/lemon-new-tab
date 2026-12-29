<script lang="ts" setup>
import { useIdle } from '@vueuse/core'
import { type StyleValue } from 'vue'

import { platformAsyncComponents } from '@platform/asyncComponents'
import { useTranslation } from 'i18next-vue'

import { BgType, DrawerDirection } from '@/shared/enums'
import { DEFAULT_QUICK_LINK_GROUP_ID } from '@/shared/quickLinks'
import { defaultSettings, useEffectiveSettings, useSettingsStore } from '@/shared/settings'

import { showMessage } from '@newtab/shared/feedback'
import {
  FOCUS_STATE,
  GET_ACTIVE_QUICK_LINK_GROUP_ID,
  QUICK_LINKS_EDITING,
} from '@newtab/shared/keys'
import { prefersReducedMotion, prefersReducedTransparency } from '@newtab/shared/motion'
import { isOnlyTouchDevice } from '@newtab/shared/touch'
import { isDockedKeyboardOpen } from '@newtab/shared/viewport'

import DownloadBgBtn from './components/ActionBtn/DownloadBgBtn.vue'
import RefreshBgBtn from './components/ActionBtn/RefreshBgBtn.vue'
import SettingsBtn from './components/ActionBtn/SettingsBtn.vue'
import WidgetsBtn from './components/ActionBtn/WidgetsBtn.vue'
import AppDialogHost from './components/AppDialogHost.vue'
import Background from './components/Background.vue'
import Clock from './components/Clock.vue'
import Dock from './components/QuickLinks/Dock.vue'
import QuickLinks from './components/QuickLinks/index.vue'
import SearchBox from './components/SearchBox/index.vue'
import {
  useWidgetCorridors,
  WIDGET_CORRIDORS,
} from './components/Widgets/composables/useWidgetCorridors'
import { useWidgetsStore } from './components/Widgets/composables/useWidgetsState'
import { APP_DIALOGS, createAppDialogs } from './composables/appDialogs'
import { useAppNotifications } from './composables/useAppNotifications'
import { useElementLang } from './composables/useElementLang'
import { createFocusState } from './composables/useFocus'
import { useQuickLinksBootstrap } from './composables/useQuickLinksBootstrap'
import { useRetiredCloudSync } from './composables/useRetiredCloudSync'
import { useThemeWatcher } from './composables/useThemeWatcher'

const { bookmarkBtn: BookmarkBtn, yiyan: YiYan } = platformAsyncComponents
const WidgetLayer = defineAsyncComponent(() => import('./components/Widgets/WidgetLayer.vue'))
const BackgroundRef = ref<InstanceType<typeof Background>>()
const QuickLinksRef = ref<InstanceType<typeof QuickLinks>>()
const DockRef = ref<InstanceType<typeof Dock>>()
const { t } = useTranslation()

const dialogs = createAppDialogs()
provide(APP_DIALOGS, dialogs)

const elLocale = useElementLang()
const settings = useSettingsStore()
const effective = useEffectiveSettings()
const widgetsStore = useWidgetsStore()
const countdownDesktopPillConfig = computed(() => ({
  multi: widgetsStore.countdownTray.showMultiple && widgetsStore.trayCountdowns.length > 1,
  expanded: widgetsStore.desktopCountdownExpanded,
  count: widgetsStore.trayCountdowns.length,
}))
const widgetCorridors = useWidgetCorridors(
  toRef(widgetsStore, 'layout'),
  countdownDesktopPillConfig,
)
provide(WIDGET_CORRIDORS, widgetCorridors)
onMounted(() => {
  void widgetsStore.init()
})
const { quickLinksReady, quickLinksSettled } = useQuickLinksBootstrap()
const minimalMode = ref(false)
const retirement = useRetiredCloudSync()

// 主题/外观 watcher
useThemeWatcher()

const { idle } = useIdle(5_000, {
  events: ['mousemove', 'mousedown', 'keydown', 'touchstart', 'wheel'],
  listenForVisibilityChange: false,
})

const idleHideEnabled = computed(() => settings.theme.idleHide && !isOnlyTouchDevice.value)
const idleActive = computed(() => idleHideEnabled.value && idle.value && !minimalMode.value)
const keepClockVisibleOnIdle = computed(() => idleActive.value && !settings.theme.hideClockOnIdle)
const hideClockInMinimal = computed(() => minimalMode.value && settings.layout.hideClockInMinimal)
const idleMainStyle = computed<StyleValue>(() =>
  idleActive.value && !keepClockVisibleOnIdle.value ? { opacity: 0.2 } : undefined,
)
const contentStyle = computed<StyleValue>(() =>
  keepClockVisibleOnIdle.value ? { opacity: 0.2 } : undefined,
)

watch(
  isOnlyTouchDevice,
  (onlyTouch) => {
    if (!onlyTouch) return
    settings.theme.idleHide = false
  },
  { immediate: true },
)

watch(
  () => settings.layout.minimalModeOnDoubleClick,
  (enabled) => {
    if (!enabled) minimalMode.value = false
  },
)

const launchpadRightClickEnabled = computed(
  () =>
    settings.dock.enabled &&
    settings.dock.launchpad.enabled &&
    settings.dock.launchpad.rightClickToOpen,
)
const bookmarkSwipeEnabled = computed(
  () => !launchpadRightClickEnabled.value && effective.bookmarkRightClickToOpen.value,
)

function handleBackgroundContextMenu() {
  if (launchpadRightClickEnabled.value) {
    DockRef.value?.toggleLaunchpad()
  } else if (effective.bookmarkRightClickToOpen.value) {
    dialogs.open('bookmark')
  }
}

const focusStore = createFocusState()
provide(FOCUS_STATE, focusStore)
const quickLinksEditing = ref(false)
provide(QUICK_LINKS_EDITING, quickLinksEditing)
const WATER_DRAG_THRESHOLD = 5
const TOUCH_WATER_DRAG_THRESHOLD = 14
const BOOKMARK_SWIPE_THRESHOLD = 64
const BOOKMARK_SWIPE_CANCEL_THRESHOLD = 24
const QUICK_LINKS_INTERACTIVE_SELECTOR = [
  '.quick-links__item',
  '.quick-link-dnd-sortable',
  '.quick-links__nav-btn',
  '.quick-links__pagination-dot',
  '.quick-links__category-item',
  '.quick-links__category-input',
  'a',
  'button',
  'input',
  '[role="button"]',
  '[role="link"]',
].join(', ')
const TOUCH_WATER_IGNORED_SELECTOR =
  'input, textarea, select, [contenteditable="true"], .quick-links__category-input'
let backgroundPressDismissesUi = false
let lastTouchPointerDownAt = -Infinity
let lastTouchStartAt = -Infinity
let backgroundPointerType = ''
let suppressBackgroundClick = false
let stopWaterDragListeners: (() => void) | null = null
let stopBookmarkSwipeListeners: (() => void) | null = null

function isTouchPressDismissingUi(): boolean {
  return (
    focusStore.isFocused ||
    Array.from(document.querySelectorAll('.yiyan:hover, .yiyan:focus-within, .el-popper')).some(
      (element) => element.checkVisibility?.() ?? true,
    )
  )
}

function getTargetElement(target: EventTarget | null): Element | null {
  return target instanceof Element ? target : target instanceof Node ? target.parentElement : null
}

function isBlankBackgroundTarget(target: EventTarget | null): boolean {
  const element = getTargetElement(target)
  return Boolean(
    element && (element.classList.contains('app') || element.classList.contains('app__content')),
  )
}

function isBackgroundTarget(target: EventTarget | null): boolean {
  const element = getTargetElement(target)
  if (!element) return false
  if (element.classList.contains('app') || element.classList.contains('app__content')) return true
  const quickLinks = element.closest('.quick-links')
  if (!quickLinks || quickLinks.classList.contains('quick-links--dragging')) return false
  return !element.closest(QUICK_LINKS_INTERACTIVE_SELECTOR)
}

function isTouchWaterTarget(target: EventTarget | null): boolean {
  const element = getTargetElement(target)
  if (!element) return false
  if (element.classList.contains('app') || element.classList.contains('app__content')) return true
  const quickLinks = element.closest('.quick-links')
  if (!quickLinks || quickLinks.classList.contains('quick-links--dragging')) return false
  return !element.closest(TOUCH_WATER_IGNORED_SELECTOR)
}

function isInsideViewport(x: number, y: number): boolean {
  return x >= 0 && x <= window.innerWidth && y >= 0 && y <= window.innerHeight
}

function findTouchById(list: TouchList, id: number): Touch | undefined {
  for (let i = 0; i < list.length; i++) {
    const touch = list.item(i)
    if (touch?.identifier === id) return touch
  }
  return undefined
}

function stopWaterDrag() {
  stopWaterDragListeners?.()
  stopWaterDragListeners = null
}

function stopBookmarkSwipe() {
  stopBookmarkSwipeListeners?.()
  stopBookmarkSwipeListeners = null
}

function startMouseWaterDragTracking(event: PointerEvent) {
  stopWaterDrag()
  if (!event.isPrimary || event.button !== 0) return
  if (!BackgroundRef.value?.isWallpaperInteractive()) return

  const { pointerId } = event
  const startX = event.clientX
  const startY = event.clientY
  let dragging = false

  const preventSelect = (selectEvent: Event) => {
    selectEvent.preventDefault()
  }
  const preventNativeDrag = (dragEvent: DragEvent) => {
    dragEvent.preventDefault()
  }
  const finish = (endEvent?: PointerEvent) => {
    if (endEvent && endEvent.pointerId !== pointerId) return
    stopWaterDrag()
  }
  const onPointerMove = (moveEvent: PointerEvent) => {
    if (moveEvent.pointerId !== pointerId) return
    if (moveEvent.pointerType === 'mouse' && (moveEvent.buttons & 1) === 0) {
      finish(moveEvent)
      return
    }
    const samples = moveEvent.getCoalescedEvents?.()
    const points = samples?.length ? samples : [moveEvent]
    for (const point of points) {
      if (
        samples?.length &&
        point.clientX === 0 &&
        point.clientY === 0 &&
        Math.hypot(moveEvent.clientX, moveEvent.clientY) > 32
      ) {
        continue
      }
      if (!isInsideViewport(point.clientX, point.clientY)) {
        finish(moveEvent)
        return
      }
      if (!dragging) {
        if (Math.hypot(point.clientX - startX, point.clientY - startY) < WATER_DRAG_THRESHOLD) {
          continue
        }
        dragging = true
        suppressBackgroundClick = true
        BackgroundRef.value?.startWallpaperDrag(startX, startY)
      }
      BackgroundRef.value?.moveWallpaperDrag(point.clientX, point.clientY)
    }
  }
  const onWindowBlur = () => finish()

  window.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('pointerup', finish)
  window.addEventListener('pointercancel', finish)
  window.addEventListener('blur', onWindowBlur)
  document.addEventListener('selectstart', preventSelect)
  document.addEventListener('dragstart', preventNativeDrag)

  stopWaterDragListeners = () => {
    if (dragging) {
      dragging = false
      BackgroundRef.value?.endWallpaperDrag()
    }
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', finish)
    window.removeEventListener('pointercancel', finish)
    window.removeEventListener('blur', onWindowBlur)
    document.removeEventListener('selectstart', preventSelect)
    document.removeEventListener('dragstart', preventNativeDrag)
  }
}

// 触屏使用 passive touch 追踪水波，避免滚动触发 pointercancel 中断拖尾。
function startTouchWaterDragTracking(event: TouchEvent) {
  stopWaterDrag()
  if (event.touches.length !== 1) return
  if (!BackgroundRef.value?.isWallpaperInteractive()) return
  if (!isTouchWaterTarget(event.target)) return

  const touch = event.touches[0]
  if (!touch) return
  const touchId = touch.identifier
  const startX = touch.clientX
  const startY = touch.clientY
  const startedOnBackground = isBackgroundTarget(event.target)
  const quickLinksEl = getTargetElement(event.target)?.closest('.quick-links') ?? null
  let dragging = false

  const finish = () => {
    stopWaterDrag()
  }
  const onTouchMove = (moveEvent: TouchEvent) => {
    if (
      moveEvent.touches.length !== 1 ||
      quickLinksEl?.classList.contains('quick-links--dragging')
    ) {
      finish()
      return
    }
    const current = findTouchById(moveEvent.touches, touchId)
    if (!current) return
    if (!isInsideViewport(current.clientX, current.clientY)) {
      finish()
      return
    }
    if (!dragging) {
      if (
        Math.hypot(current.clientX - startX, current.clientY - startY) < TOUCH_WATER_DRAG_THRESHOLD
      ) {
        return
      }
      dragging = true
      if (startedOnBackground) suppressBackgroundClick = true
      BackgroundRef.value?.startWallpaperDrag(startX, startY)
    }
    BackgroundRef.value?.moveWallpaperDrag(current.clientX, current.clientY)
  }
  const onTouchEnd = (endEvent: TouchEvent) => {
    if (findTouchById(endEvent.changedTouches, touchId) || endEvent.touches.length === 0) {
      finish()
    }
  }

  window.addEventListener('touchmove', onTouchMove, { passive: true })
  window.addEventListener('touchend', onTouchEnd, { passive: true })
  window.addEventListener('touchcancel', onTouchEnd, { passive: true })
  window.addEventListener('blur', finish)

  stopWaterDragListeners = () => {
    if (dragging) {
      dragging = false
      BackgroundRef.value?.endWallpaperDrag()
    }
    window.removeEventListener('touchmove', onTouchMove)
    window.removeEventListener('touchend', onTouchEnd)
    window.removeEventListener('touchcancel', onTouchEnd)
    window.removeEventListener('blur', finish)
  }
}

function startBookmarkSwipeTracking(event: TouchEvent, dismissesUi: boolean) {
  stopBookmarkSwipe()
  if (
    event.touches.length !== 1 ||
    !bookmarkSwipeEnabled.value ||
    dismissesUi ||
    focusStore.isFocused ||
    minimalMode.value ||
    dialogs.states.bookmark?.visible ||
    !isBlankBackgroundTarget(event.target)
  ) {
    return
  }

  const touch = event.touches[0]
  if (!touch) return
  const touchId = touch.identifier
  const startX = touch.clientX
  const startY = touch.clientY
  const expectRight = settings.bookmark.direction === DrawerDirection.ltr

  const finish = () => {
    stopBookmarkSwipe()
  }

  const onTouchMove = (moveEvent: TouchEvent) => {
    if (moveEvent.touches.length !== 1) {
      finish()
      return
    }
    const current = findTouchById(moveEvent.touches, touchId)
    if (!current) return
    const dx = current.clientX - startX
    const dy = current.clientY - startY
    const absX = Math.abs(dx)
    const absY = Math.abs(dy)
    const matchedDistance = expectRight ? dx : -dx

    // 纵向滚动或往反方向明显拖动时尽早取消追踪，避免滚动末段或玩水波折返误触书签栏。
    if (
      (absY > BOOKMARK_SWIPE_CANCEL_THRESHOLD && absY >= absX) ||
      matchedDistance < -BOOKMARK_SWIPE_CANCEL_THRESHOLD
    ) {
      finish()
      return
    }

    if (matchedDistance >= BOOKMARK_SWIPE_THRESHOLD && absX > absY * 1.5) {
      suppressBackgroundClick = true
      stopWaterDrag()
      finish()
      dialogs.open('bookmark')
    }
  }

  const onTouchEnd = (endEvent: TouchEvent) => {
    if (findTouchById(endEvent.changedTouches, touchId) || endEvent.touches.length === 0) {
      finish()
    }
  }

  window.addEventListener('touchmove', onTouchMove, { passive: true })
  window.addEventListener('touchend', onTouchEnd, { passive: true })
  window.addEventListener('touchcancel', onTouchEnd, { passive: true })
  window.addEventListener('blur', finish)

  stopBookmarkSwipeListeners = () => {
    window.removeEventListener('touchmove', onTouchMove)
    window.removeEventListener('touchend', onTouchEnd)
    window.removeEventListener('touchcancel', onTouchEnd)
    window.removeEventListener('blur', finish)
  }
}

onBeforeUnmount(() => {
  stopWaterDrag()
  stopBookmarkSwipe()
})

function handleBackgroundPointerDown(event: PointerEvent) {
  if (!isBackgroundTarget(event.target)) return
  backgroundPointerType = event.pointerType
  suppressBackgroundClick = false
  if (event.pointerType === 'touch') {
    const now = performance.now()
    if (now - lastTouchStartAt >= 50) {
      backgroundPressDismissesUi = isTouchPressDismissingUi()
    }
    lastTouchPointerDownAt = now
  } else {
    backgroundPressDismissesUi = false
    startMouseWaterDragTracking(event)
  }
}

function handleBackgroundTouchStart(event: TouchEvent) {
  const now = performance.now()
  let dismissesUi = false
  if (isBackgroundTarget(event.target)) {
    backgroundPointerType = 'touch'
    suppressBackgroundClick = false
    dismissesUi =
      now - lastTouchPointerDownAt < 50 ? backgroundPressDismissesUi : isTouchPressDismissingUi()
    backgroundPressDismissesUi = dismissesUi
    lastTouchStartAt = now
  }
  // 书签滑出监听先于水波注册，确保快速甩动越过阈值时在同帧立即终止水波，避免过冲划到边缘。
  startBookmarkSwipeTracking(event, dismissesUi)
  startTouchWaterDragTracking(event)
}

function handleBackgroundClick(event: MouseEvent) {
  if (!isBackgroundTarget(event.target)) return
  if (suppressBackgroundClick) {
    suppressBackgroundClick = false
    return
  }
  if (
    backgroundPointerType === 'touch' &&
    !minimalMode.value &&
    !backgroundPressDismissesUi &&
    !focusStore.isFocused &&
    launchpadRightClickEnabled.value
  ) {
    DockRef.value?.toggleLaunchpad()
  } else if (
    !isOnlyTouchDevice.value &&
    backgroundPointerType !== 'touch' &&
    event.button === 0 &&
    event.detail === 1
  ) {
    BackgroundRef.value?.moveMeadowCharacter(event.clientX, event.clientY)
    BackgroundRef.value?.triggerWallpaperTap(event.clientX, event.clientY)
  }
}
provide(
  GET_ACTIVE_QUICK_LINK_GROUP_ID,
  () => QuickLinksRef.value?.getActiveGroupId() ?? DEFAULT_QUICK_LINK_GROUP_ID,
)

// 应用级通知（欢迎、缓存提示、版本更新）
useAppNotifications(() => dialogs.open('changelog'))

const bottomDockEnabled = computed(() => settings.dock.enabled && !settings.dock.replaceQuickLinks)

// Dock 占用底部空间时，将操作按钮位置同步为对应的顶部位置，保证渲染与持久化设置一致。
watch(
  [bottomDockEnabled, () => settings.layout.actionBtnPosition],
  ([dockEnabled, actionBtnPosition], oldValue) => {
    if (!dockEnabled || !actionBtnPosition.startsWith('bottom')) return
    const nextPosition = actionBtnPosition.replace('bottom', 'top') as typeof actionBtnPosition
    settings.layout.actionBtnPosition = nextPosition
    if (oldValue !== undefined && !settings.isApplyingStorage()) {
      const positionKey =
        nextPosition === 'top-left'
          ? 'settings:layout.actionBtn.topLeft'
          : 'settings:layout.actionBtn.topRight'
      void nextTick(() => {
        void showMessage.info({
          message: t('settings:dock.actionBtnMovedToast', {
            position: t(positionKey),
          }),
          grouping: true,
        })
      })
    }
  },
  { immediate: true, flush: 'sync' },
)

const isMobileSearchFocus = computed(() => focusStore.isFocused && isDockedKeyboardOpen.value)

watch(isMobileSearchFocus, (focused) => {
  if (focused) window.scrollTo(0, 0)
})

const actionClass = computed(() => {
  const { perf } = settings
  const enableTransparent =
    !prefersReducedTransparency.value &&
    perf.actionBtns.transparent &&
    perf.actionBtns.transparency > 0
  const enableBlur = perf.actionBtns.blur && enableTransparent

  return {
    'action-btn-container--tran': enableTransparent,
    'action-btn-container--blur': enableBlur,
    'action-btn-container--hidden': isMobileSearchFocus.value,
    [`action-btn-container--${settings.layout.actionBtnPosition}`]: true,
  }
})

function blurPointerClickedActionBtn(event: MouseEvent) {
  const isPointerClick =
    event.detail !== 0 || ('pointerType' in event && Boolean((event as PointerEvent).pointerType))
  if (!isPointerClick) return
  const btn =
    event.target instanceof Element ? event.target.closest<HTMLElement>('.action-btn') : null
  const active = document.activeElement
  if (btn && active instanceof HTMLElement && btn.contains(active)) {
    active.blur()
  }
}

const quickLinksScrollEnabled = computed(
  () => settings.quickLinks.enabled && settings.quickLinks.useScroll,
)

watch(
  quickLinksScrollEnabled,
  (enabled) => {
    if (!enabled || settings.layout.mainPosition.type !== 'center') return
    settings.layout.mainPosition = {
      type: 'dvh',
      value: defaultSettings.layout.mainPosition.value,
    }
  },
  { immediate: true },
)

const mainClass = computed(() => ({
  'app--quick-links-scroll': quickLinksScrollEnabled.value,
  'app--bottom-dock': bottomDockEnabled.value,
  'app--bottom':
    settings.layout.mainPosition.type.startsWith('bottom-') && !isMobileSearchFocus.value,
  'app--mobile-search-focus': isMobileSearchFocus.value,
  'app--search-focused': focusStore.isFocused,
  'app--minimal': minimalMode.value,
  'app--minimal-hide-clock': hideClockInMinimal.value,
}))

const mainStyle = computed<StyleValue>(() => {
  if (isMobileSearchFocus.value) return undefined
  const pos = settings.layout.mainPosition
  if (pos.type === 'center') {
    return { justifyContent: 'center' }
  }
  const paddingVar = pos.type.startsWith('bottom-') ? '--main-pad-bottom' : '--main-pad-top'
  const unit = pos.type.endsWith('dvh') ? 'dvh' : 'px'
  return { [paddingVar]: `${pos.value}${unit}` }
})

async function refreshQuickLinks() {
  await Promise.all([QuickLinksRef.value?.refresh(), DockRef.value?.refresh()])
}

function toggleMinimalMode(event: MouseEvent) {
  if (!isBackgroundTarget(event.target)) return
  if (!settings.layout.minimalModeOnDoubleClick) return
  minimalMode.value = !minimalMode.value
}

function handleQuickLinksContextMenu(event: MouseEvent) {
  if (!isBackgroundTarget(event.target)) event.stopPropagation()
}
</script>

<template>
  <el-config-provider
    :locale="elLocale"
    :dialog="{
      transition: settings.perf.dialog.animation && !prefersReducedMotion ? 'dialog' : 'none',
      alignCenter: true,
    }"
    :message="{
      placement: bottomDockEnabled ? 'top' : 'bottom',
    }"
  >
    <main
      :style="[mainStyle, idleMainStyle]"
      class="app"
      :class="mainClass"
      :aria-label="t('a11y.main')"
      @pointerdown="handleBackgroundPointerDown"
      @touchstart.passive="handleBackgroundTouchStart"
      @click="handleBackgroundClick"
      @contextmenu.prevent="handleBackgroundContextMenu"
      @dblclick="toggleMinimalMode"
    >
      <clock
        v-if="settings.clock.enabled"
        :inert="hideClockInMinimal || undefined"
        @contextmenu.stop
      />
      <div class="app__content" :style="contentStyle" :inert="minimalMode || undefined">
        <search-box v-if="settings.search.enabled" @contextmenu.stop />
        <quick-links
          v-if="settings.quickLinks.enabled"
          ref="QuickLinksRef"
          :ready="quickLinksReady"
          @contextmenu="handleQuickLinksContextMenu"
        />
        <dock v-if="settings.dock.enabled" ref="DockRef" :ready="quickLinksReady" />
        <component :is="YiYan" v-if="YiYan && effective.yiyanEnabled.value" @contextmenu.stop />
      </div>
    </main>
    <background ref="BackgroundRef" :quick-links-ready="quickLinksSettled" />
    <widget-layer
      v-if="widgetsStore.ready && widgetsStore.hasPinnedWidgets"
      :minimal-mode="minimalMode"
      :idle-active="idleActive"
    />
    <div
      class="action-btn-container"
      :class="actionClass"
      role="toolbar"
      :aria-label="t('a11y.actions')"
      @click.capture="blurPointerClickedActionBtn"
    >
      <settings-btn />
      <widgets-btn :minimal-mode="minimalMode" />
      <component
        :is="BookmarkBtn"
        v-if="BookmarkBtn && effective.bookmarkShowBtn.value"
        v-show="!minimalMode"
        @open-bookmark-sidebar="dialogs.open('bookmark')"
      />
      <refresh-bg-btn
        v-if="
          settings.background.bgType === BgType.Online ||
          settings.background.bgType === BgType.Local
        "
        v-show="!minimalMode"
        @refresh-background="BackgroundRef?.refreshBackground"
      >
      </refresh-bg-btn>
      <download-bg-btn
        v-if="
          settings.background.showDownloadBtn &&
          ([BgType.Bing, BgType.Online, BgType.Local] as BgType[]).includes(
            settings.background.bgType,
          )
        "
        v-show="!minimalMode"
      >
      </download-bg-btn>
    </div>
    <AppDialogHost :retirement="retirement" @quick-links-saved="refreshQuickLinks" />
  </el-config-provider>
</template>
