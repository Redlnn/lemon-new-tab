<script setup lang="ts">
import { useTimeoutFn } from '@vueuse/core'

import type { ScrollbarInstance } from 'element-plus'

import { prefersReducedMotion } from '@newtab/shared/motion'

import {
  isSettingsPageDisabled,
  SETTINGS_PAGES,
  type SettingsPageKey,
  type SettingsRoute,
} from '../composables/SettingsAsyncViews'
import {
  isResettableSettingsPage,
  type ResettableSettingsPage,
} from '../composables/useSettingsPageReset'

import SettingsPageResetFooter from './SettingsPageResetFooter.vue'

interface Props {
  currentRoute: SettingsRoute
  title: string
  disableTransition?: boolean
}

const props = defineProps<Props>()

const activeView = computed(() =>
  props.currentRoute === 'menu' || isSettingsPageDisabled(props.currentRoute)
    ? null
    : SETTINGS_PAGES[props.currentRoute].view,
)
const resettablePage = computed<ResettableSettingsPage | null>(() =>
  activeView.value && isResettableSettingsPage(props.currentRoute) ? props.currentRoute : null,
)
const isTransitioning = ref(false)
const scrollbarRef = useTemplateRef<ScrollbarInstance>('scrollbar')
let focusSeq = 0
let highlightedEl: HTMLElement | null = null

const { start: scheduleClearHighlight, stop: stopHighlightTimer } = useTimeoutFn(
  clearHighlight,
  2000,
  { immediate: false },
)

watch(
  () => props.disableTransition,
  (disabled) => {
    if (disabled) isTransitioning.value = false
  },
)

function handleBeforeLeave() {
  if (!props.disableTransition) isTransitioning.value = true
}

function handleEnter() {
  isTransitioning.value = false
}

function clearHighlight() {
  stopHighlightTimer()
  if (highlightedEl) {
    highlightedEl.classList.remove('is-search-highlighted')
    highlightedEl = null
  }
}

function waitForPageRoot(targetRoute: SettingsPageKey, seq: number): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    let attempts = 0
    const check = () => {
      if (seq !== focusSeq) {
        resolve(null)
        return
      }
      const wrap = scrollbarRef.value?.wrapRef
      const pageRoot =
        !isTransitioning.value && wrap
          ? wrap.querySelector<HTMLElement>(`[data-settings-route="${targetRoute}"]`)
          : null
      if (pageRoot) {
        resolve(pageRoot)
        return
      }
      if (++attempts > 90) {
        resolve(null)
        return
      }
      requestAnimationFrame(check)
    }
    requestAnimationFrame(check)
  })
}

async function focusSettingItem(targetRoute: SettingsPageKey, candidateIds: readonly string[]) {
  const seq = ++focusSeq
  await nextTick()
  const pageRoot = await waitForPageRoot(targetRoute, seq)
  if (!pageRoot || seq !== focusSeq) return
  await nextTick()
  if (seq !== focusSeq) return

  const wrapEl = scrollbarRef.value?.wrapRef
  if (!wrapEl) return

  let targetEl: HTMLElement | null = null
  for (const id of candidateIds) {
    const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id
    const found = pageRoot.querySelector<HTMLElement>(`[data-setting-id="${escaped}"]`)
    if (found && !found.closest('[inert]')) {
      targetEl = found
      break
    }
  }

  if (!targetEl) {
    wrapEl.scrollTo({ top: 0 })
    return
  }

  const closedDetails: HTMLDetailsElement[] = []
  let ancestor: HTMLElement | null = targetEl.parentElement
  while (ancestor && ancestor !== pageRoot) {
    if (ancestor instanceof HTMLDetailsElement && !ancestor.open) {
      closedDetails.push(ancestor)
    }
    ancestor = ancestor.parentElement
  }
  if (closedDetails.length > 0) {
    for (const details of closedDetails) {
      details.classList.add('is-instant-open')
      details.open = true
      void details.offsetHeight
    }
    requestAnimationFrame(() => {
      for (const details of closedDetails) details.classList.remove('is-instant-open')
    })
  }

  const wrapRect = wrapEl.getBoundingClientRect()
  const targetRect = targetEl.getBoundingClientRect()
  const desiredTop =
    wrapEl.scrollTop +
    (targetRect.top - wrapRect.top) -
    Math.max(0, (wrapRect.height - targetRect.height) / 2)
  wrapEl.scrollTo({
    top: Math.max(0, desiredTop),
    behavior: prefersReducedMotion.value ? 'auto' : 'smooth',
  })
  scrollbarRef.value?.update()

  clearHighlight()
  void targetEl.offsetWidth
  targetEl.classList.add('is-search-highlighted')
  highlightedEl = targetEl
  scheduleClearHighlight()
}

onBeforeUnmount(() => {
  focusSeq++
  clearHighlight()
})

defineExpose({
  getScrollTop: () => scrollbarRef.value?.wrapRef?.scrollTop ?? 0,
  setScrollTop: (top: number) => scrollbarRef.value?.setScrollTop(top),
  focusSettingItem,
})
</script>

<template>
  <el-main class="settings-main noselect" :aria-label="title">
    <el-scrollbar ref="scrollbar" class="settings-content">
      <Transition
        :name="disableTransition || prefersReducedMotion ? undefined : 'settings-fade'"
        :css="!disableTransition && !prefersReducedMotion"
        mode="out-in"
        @before-leave="handleBeforeLeave"
        @enter="handleEnter"
      >
        <KeepAlive>
          <component
            v-if="activeView"
            :is="activeView"
            :key="currentRoute"
            :data-settings-route="currentRoute"
          />
        </KeepAlive>
      </Transition>
      <SettingsPageResetFooter
        v-if="resettablePage"
        v-show="!isTransitioning"
        :page="resettablePage"
      />
    </el-scrollbar>
  </el-main>
</template>
