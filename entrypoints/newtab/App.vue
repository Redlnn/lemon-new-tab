<script lang="ts" setup>
import { useIdle } from '@vueuse/core'
import { type StyleValue } from 'vue'

import { platformAsyncComponents } from '@platform/asyncComponents'
import { useTranslation } from 'i18next-vue'

import { BgType } from '@/shared/enums'
import { DEFAULT_QUICK_LINK_GROUP_ID } from '@/shared/quickLinks'
import { defaultSettings, useEffectiveSettings, useSettingsStore } from '@/shared/settings'

import { FOCUS_STATE, GET_ACTIVE_QUICK_LINK_GROUP_ID } from '@newtab/shared/keys'
import { isOnlyTouchDevice } from '@newtab/shared/touch'
import { isDockedKeyboardOpen } from '@newtab/shared/viewport'

import DownloadBgBtn from './components/ActionBtn/DownloadBgBtn.vue'
import RefreshBgBtn from './components/ActionBtn/RefreshBgBtn.vue'
import SettingsBtn from './components/ActionBtn/SettingsBtn.vue'
import AppDialogHost from './components/AppDialogHost.vue'
import Background from './components/Background.vue'
import Clock from './components/Clock.vue'
import Dock from './components/QuickLinks/Dock.vue'
import QuickLinks from './components/QuickLinks/index.vue'
import SearchBox from './components/SearchBox/index.vue'
import { APP_DIALOGS, createAppDialogs } from './composables/appDialogs'
import { useAppNotifications } from './composables/useAppNotifications'
import { useElementLang } from './composables/useElementLang'
import { createFocusState } from './composables/useFocus'
import { useQuickLinksBootstrap } from './composables/useQuickLinksBootstrap'
import { useRetiredCloudSync } from './composables/useRetiredCloudSync'
import { useThemeWatcher } from './composables/useThemeWatcher'

const { bookmarkBtn: BookmarkBtn, yiyan: YiYan } = platformAsyncComponents
const BackgroundRef = ref<InstanceType<typeof Background>>()
const QuickLinksRef = ref<InstanceType<typeof QuickLinks>>()
const DockRef = ref<InstanceType<typeof Dock>>()
const { t } = useTranslation()

const dialogs = createAppDialogs()
provide(APP_DIALOGS, dialogs)

const elLocale = useElementLang()
const settings = useSettingsStore()
const effective = useEffectiveSettings()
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
const keepClockVisibleOnIdle = computed(
  () => idleActive.value && settings.theme.keepClockVisibleOnIdle,
)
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
    settings.background.parallax = false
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

function handleBackgroundContextMenu() {
  if (
    settings.dock.enabled &&
    settings.dock.launchpad.enabled &&
    settings.dock.launchpad.rightClickToOpen
  ) {
    DockRef.value?.toggleLaunchpad()
  } else if (effective.bookmarkRightClickToOpen.value) {
    dialogs.open('bookmark')
  }
}

const focusStore = createFocusState()
provide(FOCUS_STATE, focusStore)
const WATER_DRAG_THRESHOLD = 5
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
let backgroundPressDismissesUi = false
let backgroundPointerType = ''
let suppressBackgroundClick = false
let stopWaterDragListeners: (() => void) | null = null

function isBackgroundTarget(target: EventTarget | null): boolean {
  const element =
    target instanceof Element ? target : target instanceof Node ? target.parentElement : null
  if (!element) return false
  if (element.classList.contains('app') || element.classList.contains('app__content')) return true
  const quickLinks = element.closest('.quick-links')
  if (!quickLinks || quickLinks.classList.contains('quick-links--dragging')) return false
  return !element.closest(QUICK_LINKS_INTERACTIVE_SELECTOR)
}

function stopWaterDrag() {
  stopWaterDragListeners?.()
  stopWaterDragListeners = null
}

function startWaterDragTracking(event: PointerEvent) {
  stopWaterDrag()
  if (!event.isPrimary) return
  if (event.pointerType !== 'touch' && event.button !== 0) return
  if (!BackgroundRef.value?.isWaterInteractive()) return

  const pointerId = event.pointerId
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
    if (dragging) BackgroundRef.value?.endWaterTrail()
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
      if (!dragging) {
        if (Math.hypot(point.clientX - startX, point.clientY - startY) < WATER_DRAG_THRESHOLD)
          continue
        dragging = true
        suppressBackgroundClick = true
        BackgroundRef.value?.startWaterTrail(startX, startY)
      }
      BackgroundRef.value?.moveWaterTrail(point.clientX, point.clientY)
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
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', finish)
    window.removeEventListener('pointercancel', finish)
    window.removeEventListener('blur', onWindowBlur)
    document.removeEventListener('selectstart', preventSelect)
    document.removeEventListener('dragstart', preventNativeDrag)
  }
}

onBeforeUnmount(stopWaterDrag)

function handleBackgroundPointerDown(event: PointerEvent) {
  if (!isBackgroundTarget(event.target)) return
  backgroundPointerType = event.pointerType
  suppressBackgroundClick = false
  // 点击外部会清除焦点、悬停或关闭浮层，需在按下时判断是否用于取消激活。
  backgroundPressDismissesUi =
    isOnlyTouchDevice.value &&
    (focusStore.isFocused ||
      Array.from(document.querySelectorAll('.yiyan:hover, .yiyan:focus-within, .el-popper')).some(
        (element) => element.checkVisibility(),
      ))
  startWaterDragTracking(event)
}

function handleBackgroundClick(event: MouseEvent) {
  if (!isBackgroundTarget(event.target)) return
  if (suppressBackgroundClick) {
    suppressBackgroundClick = false
    return
  }
  if (isOnlyTouchDevice.value && !backgroundPressDismissesUi && !focusStore.isFocused) {
    handleBackgroundContextMenu()
  } else if (
    !isOnlyTouchDevice.value &&
    backgroundPointerType !== 'touch' &&
    event.button === 0 &&
    event.detail === 1
  ) {
    BackgroundRef.value?.moveMeadowCharacter(event.clientX, event.clientY)
    BackgroundRef.value?.rippleBeach(event.clientX, event.clientY)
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
        ElMessage.info({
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

const actionClass = computed(() => {
  const perf = settings.perf
  const enableTransparent = perf.actionBtns.transparent && perf.actionBtns.transparency > 0
  const enableBlur = perf.actionBtns.blur && enableTransparent

  return {
    'action-btn-container--tran': enableTransparent,
    'action-btn-container--blur': enableBlur,
    'action-btn-container--hidden': isMobileSearchFocus.value,
    [`action-btn-container--${settings.layout.actionBtnPosition}`]: true,
  }
})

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
  'app--bottom':
    settings.layout.mainPosition.type.startsWith('bottom-') && !isMobileSearchFocus.value,
  'app--mobile-search-focus': isMobileSearchFocus.value,
  'app--minimal': minimalMode.value,
}))

const mainStyle = computed<StyleValue>(() => {
  if (isMobileSearchFocus.value) return undefined
  const pos = settings.layout.mainPosition
  if (pos.type === 'center') {
    return { justifyContent: 'center' }
  }
  const padding = pos.type.startsWith('bottom-') ? 'paddingBottom' : 'paddingTop'
  if (pos.type.endsWith('dvh')) {
    return [{ [padding]: `${pos.value}vh` }, { [padding]: `${pos.value}dvh` }]
  }
  return { [padding]: `${pos.value}px` }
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
      transition: settings.perf.dialog.animation ? 'dialog' : 'none',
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
      @click="handleBackgroundClick"
      @contextmenu.prevent="handleBackgroundContextMenu"
      @dblclick="toggleMinimalMode"
    >
      <clock v-if="settings.clock.enabled" @contextmenu.stop />
      <div
        class="app__content"
        :style="contentStyle"
        :inert="minimalMode || undefined"
      >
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
    <div
      class="action-btn-container"
      :class="actionClass"
      role="toolbar"
      :aria-label="t('a11y.actions')"
    >
      <settings-btn />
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
