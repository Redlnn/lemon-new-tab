import { useEventListener } from '@vueuse/core'
import type { Ref } from 'vue'

import { useSettingsStore } from '@/shared/settings'

import { useFocusState } from '@newtab/composables/useFocus'
import { QUICK_LINKS_EDITING } from '@newtab/shared/keys'

const MIN_TOP_GAP = 16
const MIN_BOTTOM_EDGE_GAP = 12
const DOCK_TOP_GAP = 16
const RECOVER_HYSTERESIS = 12
const POST_TRANSITION_DELAY_MS = 320

export function useYiYanLayout(yiyanRef: Readonly<Ref<HTMLElement | null>>) {
  const settings = useSettingsStore()
  const focusStore = useFocusState()
  const quickLinksEditing = inject(QUICK_LINKS_EDITING, null)

  const isScrollMode = computed(() => settings.quickLinks.enabled && settings.quickLinks.useScroll)
  const bottomDockEnabled = computed(
    () => settings.dock.enabled && !settings.dock.replaceQuickLinks,
  )

  const getMinBottom = () => {
    // .dock 底部偏移 20px + 上下内边距 10px = 30px，在此基础上为一言留出呼吸间距
    return bottomDockEnabled.value
      ? settings.dock.iconSize + 30 + DOCK_TOP_GAP
      : MIN_BOTTOM_EDGE_GAP
  }

  const hasEnoughSpace = ref(false)
  const resolvedBottom = ref(Math.max(settings.yiyan.bottomOffset, getMinBottom()))
  let hasMeasured = false

  const isObscured = computed(
    () => Boolean(quickLinksEditing?.value) || (!isScrollMode.value && !hasEnoughSpace.value),
  )

  const yiyanStyle = computed(() => ({
    '--yiyan-border-radius': `${settings.yiyan.borderRadius}px`,
    '--yiyan-bottom': `${resolvedBottom.value}px`,
  }))

  const isObstacleVisible = (el: HTMLElement): boolean => {
    if (el.classList.contains('yiyan')) return false
    if (el.classList.contains('dock') && !el.classList.contains('dock--replace-quick-links')) {
      return false
    }
    if (el.classList.contains('quick-links')) {
      return !focusStore.isFocused || settings.quickLinks.showOnSearchFocus
    }
    if (el.classList.contains('dock--replace-quick-links')) {
      return !focusStore.isFocused || settings.dock.showOnSearchFocus
    }
    if (el.classList.contains('clock')) {
      return getComputedStyle(el).display !== 'none'
    }
    return true
  }

  const measurePrimaryBottom = (
    appEl: HTMLElement,
    contentEl: HTMLElement,
    appTop: number,
  ): number => {
    let bottom = 0
    const collectFrom = (container: HTMLElement, skip?: HTMLElement) => {
      for (const child of container.children) {
        if (child === skip) {
          collectFrom(skip)
          continue
        }
        if (!(child instanceof HTMLElement) || !isObstacleVisible(child)) continue
        const rect = child.getBoundingClientRect()
        if (rect.height <= 0) continue
        const relativeBottom = rect.bottom - appTop
        if (relativeBottom > bottom) bottom = relativeBottom
      }
    }
    collectFrom(appEl, contentEl)
    return bottom
  }

  const measureLayout = () => {
    // 编辑模式期间一言本身处于临时隐藏态，跳过空间判定避免完成栏/添加按钮撑高后把 hasEnoughSpace 锁进滞后恢复阈值。
    if (quickLinksEditing?.value) return

    const minBottom = getMinBottom()
    const preferredBottom = Math.max(settings.yiyan.bottomOffset, minBottom)

    if (isScrollMode.value) {
      hasMeasured = true
      hasEnoughSpace.value = true
      resolvedBottom.value = preferredBottom
      return
    }

    const yiyanEl = yiyanRef.value
    if (!yiyanEl) return
    const contentEl = yiyanEl.parentElement
    const appEl = contentEl?.closest('.app')
    if (!(contentEl instanceof HTMLElement) || !(appEl instanceof HTMLElement)) return

    const appRect = appEl.getBoundingClientRect()
    const viewportHeight = appRect.height
    if (viewportHeight <= 0) return

    // 通过 CSS 的 scroll-margin-bottom: env(safe-area-inset-bottom, 0) 读取安全区像素值
    const safeBottom = parseFloat(getComputedStyle(yiyanEl).scrollMarginBottom) || 0
    const yiyanHeight = yiyanEl.offsetHeight
    if (yiyanHeight <= 0) return

    const primaryBottom = measurePrimaryBottom(appEl, contentEl, appRect.top)
    const ceiling = primaryBottom + MIN_TOP_GAP
    const floor = viewportHeight - safeBottom - minBottom
    const available = floor - ceiling
    const required = yiyanHeight + (hasMeasured && !hasEnoughSpace.value ? RECOVER_HYSTERESIS : 0)
    hasMeasured = true

    if (available < required) {
      hasEnoughSpace.value = false
      return
    }

    hasEnoughSpace.value = true
    const maxAllowedBottom = Math.floor(viewportHeight - safeBottom - ceiling - yiyanHeight)
    resolvedBottom.value = Math.max(minBottom, Math.min(preferredBottom, maxAllowedBottom))
  }

  let layoutRaf: number | null = null
  let postTransitionTimer: ReturnType<typeof setTimeout> | null = null
  let resizeObserver: ResizeObserver | null = null
  let mutationObserver: MutationObserver | null = null

  const clearLayoutTimers = () => {
    if (layoutRaf !== null) {
      cancelAnimationFrame(layoutRaf)
      layoutRaf = null
    }
    if (postTransitionTimer !== null) {
      clearTimeout(postTransitionTimer)
      postTransitionTimer = null
    }
  }

  const disconnectObservers = () => {
    resizeObserver?.disconnect()
    resizeObserver = null
    mutationObserver?.disconnect()
    mutationObserver = null
  }

  const scheduleMeasure = (includePostTransition = false) => {
    if (layoutRaf === null) {
      layoutRaf = requestAnimationFrame(() => {
        layoutRaf = null
        measureLayout()
      })
    }
    if (includePostTransition) {
      if (postTransitionTimer !== null) clearTimeout(postTransitionTimer)
      postTransitionTimer = setTimeout(() => {
        postTransitionTimer = null
        measureLayout()
      }, POST_TRANSITION_DELAY_MS)
    }
  }

  const setupObservers = (yiyanEl: HTMLElement) => {
    disconnectObservers()
    const contentEl = yiyanEl.parentElement
    const appEl = contentEl?.closest('.app')
    if (!(contentEl instanceof HTMLElement) || !(appEl instanceof HTMLElement)) return

    resizeObserver = new ResizeObserver(() => scheduleMeasure())
    resizeObserver.observe(appEl)
    resizeObserver.observe(contentEl)
    resizeObserver.observe(yiyanEl)
    for (const child of appEl.children) {
      if (child !== contentEl && child instanceof HTMLElement) resizeObserver.observe(child)
    }
    for (const child of contentEl.children) {
      if (child !== yiyanEl && child instanceof HTMLElement) resizeObserver.observe(child)
    }

    mutationObserver = new MutationObserver(() => {
      setupObservers(yiyanEl)
      scheduleMeasure(true)
    })
    mutationObserver.observe(appEl, { childList: true })
    mutationObserver.observe(contentEl, { childList: true })
  }

  watch(
    yiyanRef,
    (el) => {
      if (el) {
        hasMeasured = false
        setupObservers(el)
        measureLayout()
        scheduleMeasure(true)
      } else {
        disconnectObservers()
        clearLayoutTimers()
      }
    },
    { flush: 'post', immediate: true },
  )

  watch(
    () => [
      settings.yiyan.bottomOffset,
      settings.layout.mainPosition.type,
      settings.layout.mainPosition.value,
      settings.quickLinks.enabled,
      settings.quickLinks.useScroll,
      settings.quickLinks.showOnSearchFocus,
      settings.quickLinks.marginTop,
      settings.dock.enabled,
      settings.dock.replaceQuickLinks,
      settings.dock.iconSize,
      settings.dock.showOnSearchFocus,
      focusStore.isFocused,
      quickLinksEditing?.value,
    ],
    () => scheduleMeasure(true),
  )

  useEventListener(window, 'resize', () => scheduleMeasure())
  if (typeof window !== 'undefined' && window.visualViewport) {
    useEventListener(window.visualViewport, 'resize', () => scheduleMeasure())
  }

  onBeforeUnmount(() => {
    disconnectObservers()
    clearLayoutTimers()
  })

  return {
    isObscured,
    yiyanStyle,
  }
}
