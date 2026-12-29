<script setup lang="ts">
import 'element-plus/theme-chalk/src/dialog.scss'
import '@newtab/styles/dialog.scss'
import '@newtab/styles/settings.scss'
import { useEventListener } from '@vueuse/core'

import { useLocale } from 'element-plus'
import { useTranslation } from 'i18next-vue'
import SearchOutlined from '~icons/ant-design/search-outlined'
import CloseRound from '~icons/ic/round-close'
import KeyboardArrowLeftRound from '~icons/ic/round-keyboard-arrow-left'

import { CAP_YIYAN } from '@/shared/platform/capabilities'
import { useSettingsStore } from '@/shared/settings'

import { useImeAwareDialog } from '@newtab/composables/useImeAwareDialog'
import { useVisualWindowSize } from '@newtab/composables/useVisualWindowSize'
import { prefersReducedMotion } from '@newtab/shared/motion'
import { isOnlyTouchDevice } from '@newtab/shared/touch'

import SettingsDetailView from './components/SettingsDetailView.vue'
import SettingsMenuView from './components/SettingsMenuView.vue'
import SettingsSearchSpotlight, {
  type MobileSearchAnchor,
} from './components/SettingsSearchSpotlight.vue'
import { SETTINGS_PAGES, type SettingsRoute } from './composables/SettingsAsyncViews'
import type { SettingsSearchMatch } from './composables/settingsSearch'
import { useSettingsRouter } from './composables/useSettingsRouter'

const MOBILE_BREAKPOINT = 600
const COLLAPSE_BREAKPOINT = 850
const DESKTOP_DIALOG_WIDTH = 850
const IS_APPLE_PLATFORM =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform)
const SEARCH_SHORTCUT_HINT = IS_APPLE_PLATFORM ? '⌘K' : 'Ctrl K'

const { t } = useTranslation('settings')
const { t: tElement } = useLocale()
const router = useSettingsRouter()
const settings = useSettingsStore()
const { width: windowWidth } = useVisualWindowSize()
const opened = defineModel<boolean>({ required: true })
const { isComposing } = useImeAwareDialog()
const layoutRef = useTemplateRef<HTMLElement>('layoutRef')
const menuViewRef = useTemplateRef<InstanceType<typeof SettingsMenuView>>('menuViewRef')
const detailViewRef = useTemplateRef<InstanceType<typeof SettingsDetailView>>('detailViewRef')
const spotlightRef = useTemplateRef<InstanceType<typeof SettingsSearchSpotlight>>('spotlightRef')
const scrollPositions = { menu: 0, detail: 0 }

const spotlightOpen = ref(false)
const mobileAnchor = ref<MobileSearchAnchor | null>(null)

const isMobile = computed(() => windowWidth.value < MOBILE_BREAKPOINT)
const isCollapse = computed(() => windowWidth.value < COLLAPSE_BREAKPOINT && !isMobile.value)
const isMobileMenu = computed(() => isMobile.value && router.isAtMenu.value)

router.reset(isMobile.value ? 'menu' : 'theme')

const currentPageTitle = computed(() => {
  const route = router.currentRoute.value
  return t(route === 'menu' ? 'title' : SETTINGS_PAGES[route].titleKey)
})

const slideTransitionName = computed(() =>
  isMobile.value ? (router.isForward.value ? 'settings-slide-left' : 'settings-slide-right') : '',
)

function updateMobileSearchAnchor() {
  if (!isMobileMenu.value) {
    mobileAnchor.value = null
    return
  }
  const triggerRect = menuViewRef.value?.getMobileSearchTriggerRect()
  const dialogEl = layoutRef.value?.closest<HTMLElement>('.settings__dialog')
  const dialogRect = dialogEl?.getBoundingClientRect()
  if (triggerRect && dialogEl && dialogRect && triggerRect.width > 0) {
    mobileAnchor.value = {
      top: triggerRect.top - dialogRect.top - dialogEl.clientTop,
      left: triggerRect.left - dialogRect.left - dialogEl.clientLeft,
      width: triggerRect.width,
    }
  } else {
    mobileAnchor.value = null
  }
}

function openSpotlight() {
  updateMobileSearchAnchor()
  if (spotlightOpen.value) {
    spotlightRef.value?.focusInput()
    return
  }
  spotlightOpen.value = true
}

function isSettingsTopmostDialog(): boolean {
  const dialogEl = layoutRef.value?.closest<HTMLElement>('.el-overlay')
  if (!dialogEl) return true
  const visibleOverlays = Array.from(document.querySelectorAll<HTMLElement>('.el-overlay')).filter(
    (el) => el.style.display !== 'none' && getComputedStyle(el).display !== 'none',
  )
  let topOverlay: HTMLElement | null = null
  let topZ = -Infinity
  for (const el of visibleOverlays) {
    const parsedZ = Number.parseInt(getComputedStyle(el).zIndex, 10)
    const effectiveZ = Number.isNaN(parsedZ) ? 0 : parsedZ
    if (effectiveZ >= topZ) {
      topZ = effectiveZ
      topOverlay = el
    }
  }
  return !topOverlay || topOverlay === dialogEl
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target.isContentEditable
  )
}

function handleGlobalKeydown(event: KeyboardEvent) {
  if (!opened.value || event.isComposing || isComposing.value) return
  if (!isSettingsTopmostDialog()) return

  if (spotlightOpen.value && event.key === 'Escape') {
    event.preventDefault()
    event.stopImmediatePropagation()
    spotlightRef.value?.clearOrClose()
    return
  }

  const isModK =
    (event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k'
  const isSlash =
    !spotlightOpen.value &&
    event.key === '/' &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !isEditableElement(event.target)

  if (isModK || isSlash) {
    event.preventDefault()
    openSpotlight()
  }
}

useEventListener(window, 'keydown', handleGlobalKeydown, { capture: true })

async function handleSearchSelect(match: SettingsSearchMatch) {
  mobileAnchor.value = null
  router.push(match.page)
  await nextTick()
  void detailViewRef.value?.focusSettingItem(match.page, [match.id, ...match.fallbackIds])
}

function rememberScrollPositions() {
  scrollPositions.menu = settings.disableSettingsScrollRestore
    ? 0
    : (menuViewRef.value?.getScrollTop() ?? scrollPositions.menu)
  scrollPositions.detail = settings.disableSettingsScrollRestore
    ? 0
    : (detailViewRef.value?.getScrollTop() ?? scrollPositions.detail)
}

async function restoreScrollPositions() {
  await nextTick()
  menuViewRef.value?.setScrollTop(settings.disableSettingsScrollRestore ? 0 : scrollPositions.menu)
  detailViewRef.value?.setScrollTop(
    settings.disableSettingsScrollRestore ? 0 : scrollPositions.detail,
  )
}

async function handleClose() {
  spotlightOpen.value = false
  spotlightRef.value?.resetSearch()
  rememberScrollPositions()
  if (CAP_YIYAN && settings.yiyan.provider === 'custom') {
    settings.yiyan.customLines = settings.yiyan.customLines
      .split('\n')
      .filter((line) => line.trim().length > 0)
      .join('\n')
  }
  if (settings.isDirty()) await settings.save()
}

const handleMenuSelect = (key: string) => router.push(key as SettingsRoute)

const handleBack = () => {
  // 使用 back() 来触发正确的后退动画（isForward = false）
  if (router.canGoBack.value) {
    router.back()
  } else if (isMobile.value) {
    // 边缘情况：如果没有历史记录（如从桌面端切换到移动端），直接重置到 menu
    router.reset('menu')
  }
}

watch(windowWidth, (newWidth, oldWidth) => {
  if (oldWidth) {
    const wasMobile = oldWidth < MOBILE_BREAKPOINT
    const isNowMobile = newWidth < MOBILE_BREAKPOINT
    if (wasMobile !== isNowMobile) {
      if (opened.value) rememberScrollPositions()
      if (!isNowMobile) {
        if (router.isAtMenu.value) router.reset('theme')
        else router.pruneMenuHistory()
      }
      if (opened.value) void restoreScrollPositions()
    }
  }
  if (spotlightOpen.value) {
    void nextTick(updateMobileSearchAnchor)
  }
})
</script>

<template>
  <el-dialog
    v-model="opened"
    :width="isMobile ? 400 : DESKTOP_DIALOG_WIDTH"
    class="settings__dialog"
    :class="[{ 'is-mobile': isMobile }, { 'is-collapse': isCollapse }]"
    :draggable="!isOnlyTouchDevice"
    :show-close="false"
    :close-on-press-escape="!isComposing && !spotlightOpen"
    header-class="dialog-header settings-header noselect"
    body-class="settings-dialog-body"
    @open="restoreScrollPositions"
    @close="handleClose"
  >
    <template #header="{ close, titleId }">
      <button
        v-if="!isMobileMenu"
        class="dialog-back-btn settings-back-btn"
        :aria-label="t('a11y.back')"
        :disabled="!isMobile && !router.canGoBack.value"
        @click="handleBack"
        @keydown.enter="handleBack"
        @keydown.space.prevent="handleBack"
      >
        <el-icon color="currentColor" :size="20">
          <component :is="KeyboardArrowLeftRound" />
        </el-icon>
      </button>
      <div v-if="!isMobileMenu" :id="titleId" class="base-dialog-title">
        {{ currentPageTitle }}
      </div>
      <div v-else style="flex-grow: 1"></div>
      <button
        v-if="!isMobileMenu"
        type="button"
        class="settings-header-search-btn"
        :class="{ 'is-icon-only': isMobile }"
        :aria-label="t('settingsSearch.trigger')"
        @mousedown.stop
        @click="openSpotlight"
      >
        <SearchOutlined class="settings-header-search-btn__icon" aria-hidden="true" />
        <template v-if="!isMobile">
          <span class="settings-header-search-btn__label">{{ t('settingsSearch.trigger') }}</span>
          <kbd v-if="!isOnlyTouchDevice" class="settings-header-search-btn__kbd">
            {{ SEARCH_SHORTCUT_HINT }}
          </kbd>
        </template>
      </button>
      <div
        role="button"
        tabindex="0"
        :aria-label="tElement('el.dialog.close')"
        class="base-dialog-close-btn"
        @click="close"
        @keydown.enter="close"
        @keydown.space.prevent="close"
      >
        <component :is="CloseRound" />
      </div>
    </template>

    <div ref="layoutRef" class="settings-layout">
      <settings-menu-view
        v-if="!isMobile"
        ref="menuViewRef"
        :is-collapse="isCollapse"
        :active-key="router.currentRoute.value"
        @select="handleMenuSelect"
      />

      <Transition
        v-if="isMobile"
        :name="prefersReducedMotion ? undefined : slideTransitionName"
        :css="!prefersReducedMotion"
      >
        <settings-menu-view
          v-if="router.isAtMenu.value"
          key="menu"
          ref="menuViewRef"
          is-mobile
          :active-key="router.currentRoute.value"
          :spotlight-open="spotlightOpen"
          @select="handleMenuSelect"
          @open-search="openSpotlight"
        />
        <settings-detail-view
          v-else
          key="detail"
          ref="detailViewRef"
          disable-transition
          :current-route="router.currentRoute.value"
          :title="currentPageTitle"
        />
      </Transition>

      <settings-detail-view
        v-else
        ref="detailViewRef"
        :current-route="router.currentRoute.value"
        :title="currentPageTitle"
      />
    </div>

    <SettingsSearchSpotlight
      ref="spotlightRef"
      v-model="spotlightOpen"
      :mobile-anchor="mobileAnchor"
      @select="handleSearchSelect"
    />
  </el-dialog>
</template>
