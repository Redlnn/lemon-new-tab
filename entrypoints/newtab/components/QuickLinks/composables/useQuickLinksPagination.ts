import { useRafFn, useSwipe, useTimeoutFn } from '@vueuse/core'

import { DND_CLICK_SUPPRESS_DURATION } from '@newtab/composables/useDragClickGuard'
import { prefersReducedMotion } from '@newtab/shared/motion'

const ANIMATION_DURATION = 300 // ms

export function useQuickLinksPagination(
  pageCount: Ref<number>,
  allowLoop: Ref<boolean> | ComputedRef<boolean> = ref(false),
) {
  const currentPage = ref(0)
  const isAnimating = ref(false)
  const isSwiping = ref(false)
  const isSnapBack = ref(false)
  const slideDirection = ref<'left' | 'right' | null>(null)
  const noTransition = ref(false)
  const preloadTargetPage = ref<number | null>(null)
  const isSliding = computed(() => isAnimating.value || isSwiping.value || isSnapBack.value)
  let transitionVersion = 0
  let disposed = false
  onScopeDispose(() => {
    disposed = true
    transitionVersion++
  })

  const { start: finishSnapBackLater, stop: stopSnapBack } = useTimeoutFn(
    () => {
      isSnapBack.value = false
    },
    ANIMATION_DURATION,
    { immediate: false },
  )

  const totalPages = computed(() => Math.max(1, pageCount.value))

  // 是否显示分页组件
  const showPagination = computed(() => totalPages.value > 1)

  // 页码变化时确保不越界
  watch(totalPages, (newTotal) => {
    if (currentPage.value >= newTotal) {
      currentPage.value = Math.max(0, newTotal - 1)
    }
  })

  const { resume: restoreTransitionNextFrame, pause: stopRestoreTransition } = useRafFn(
    () => {
      noTransition.value = false
      isAnimating.value = false
    },
    { immediate: false, once: true },
  )

  // 在 setup 作用域内创建，后续翻页只重启计时，卸载时自动停止。
  const { start: finishPageAnimationLater, stop: stopPageAnimation } = useTimeoutFn(
    (targetPage: number, version: number) => {
      if (version !== transitionVersion) return
      // 禁用 transition，防止内容更新时触发二次动画。
      noTransition.value = true
      slideDirection.value = null
      currentPage.value = targetPage
      preloadTargetPage.value = null
      restoreTransitionNextFrame()
    },
    ANIMATION_DURATION,
    { immediate: false },
  )

  let pendingPageAnimation: (() => void) | undefined
  const { resume: animatePreloadedPageNextFrame, pause: stopPreloadedPageAnimation } = useRafFn(
    () => {
      const animate = pendingPageAnimation
      pendingPageAnimation = undefined
      animate?.()
    },
    { immediate: false, once: true },
  )

  const resetPagingTransition = () => {
    if (disposed) return
    transitionVersion++
    stopPageAnimation()
    stopPreloadedPageAnimation()
    stopSnapBack()
    pendingPageAnimation = undefined
    isAnimating.value = false
    isSwiping.value = false
    isSnapBack.value = false
    slideDirection.value = null
    preloadTargetPage.value = null
    noTransition.value = true
    restoreTransitionNextFrame()
  }

  const animateToPage = (targetPage: number, direction: 'left' | 'right') => {
    if (disposed || isAnimating.value) return
    if (targetPage < 0 || targetPage >= totalPages.value) return
    if (targetPage === currentPage.value) return

    if (prefersReducedMotion.value) {
      transitionVersion++
      stopRestoreTransition()
      stopSnapBack()
      stopPageAnimation()
      isSnapBack.value = false
      isAnimating.value = false
      noTransition.value = true
      slideDirection.value = null
      currentPage.value = targetPage
      preloadTargetPage.value = null
      restoreTransitionNextFrame()
      return
    }

    const version = ++transitionVersion
    stopRestoreTransition()
    stopSnapBack()
    isSnapBack.value = false
    noTransition.value = false
    isAnimating.value = true
    slideDirection.value = direction

    finishPageAnimationLater(targetPage, version)
  }

  const prevPage = () => {
    if (totalPages.value <= 1) return
    if (!allowLoop.value && currentPage.value <= 0) return
    const targetPage = currentPage.value > 0 ? currentPage.value - 1 : totalPages.value - 1
    if (targetPage > currentPage.value) preloadTargetPage.value = targetPage
    animateToPage(targetPage, 'right')
  }

  const nextPage = () => {
    if (totalPages.value <= 1) return
    if (!allowLoop.value && currentPage.value >= totalPages.value - 1) return
    const targetPage = currentPage.value < totalPages.value - 1 ? currentPage.value + 1 : 0
    if (targetPage < currentPage.value) preloadTargetPage.value = targetPage
    animateToPage(targetPage, 'left')
  }

  const goToPage = (page: number) => {
    if (disposed || page < 0 || page >= totalPages.value || page === currentPage.value) return

    const distance = Math.abs(page - currentPage.value)
    const direction = page > currentPage.value ? 'left' : 'right'

    // 跨页跳转（距离 > 1）：先将目标页内容预加载到即将滑入的 prev/next 位置
    if (distance > 1 && !prefersReducedMotion.value) {
      const version = transitionVersion
      // 设置预加载目标页（组件会据此渲染目标页内容到相邻位置）
      preloadTargetPage.value = page

      // 等待 DOM 更新后再执行翻页动画
      nextTick(() => {
        if (version !== transitionVersion) return
        pendingPageAnimation = () => {
          if (version !== transitionVersion) return
          // 执行翻页动画（不清除 preloadTargetPage，让动画期间目标内容保持在相邻位置）
          // preloadTargetPage 会在 animateToPage 动画结束后清除
          animateToPage(page, direction)
        }
        animatePreloadedPageNextFrame()
      })
    } else {
      // 相邻页直接翻页
      animateToPage(page, direction)
    }
  }

  // 设置滑动手势并保存容器引用
  const setupSwipe = (
    containerRef: Ref<HTMLElement | undefined | null>,
    prevPageRef: Ref<HTMLElement | undefined | null>,
    currentPageRef: Ref<HTMLElement | undefined | null>,
    nextPageRef: Ref<HTMLElement | undefined | null>,
    isDragging?: Ref<boolean>,
    canSwipe?: Ref<boolean> | ComputedRef<boolean>,
  ) => {
    const SWIPE_PAGE_THRESHOLD = 50 // px
    const transX = ref(0)
    let dragCooldownUntil = 0

    if (isDragging) {
      watch(isDragging, (dragging, wasDragging) => {
        if (!dragging && wasDragging) dragCooldownUntil = Date.now() + DND_CLICK_SUPPRESS_DURATION
      })
    }

    const {
      isSwiping: gestureSwiping,
      lengthX,
      lengthY,
    } = useSwipe(containerRef, {
      threshold: 10,
      onSwipeStart() {
        stopSnapBack()
        isSnapBack.value = false
        noTransition.value = true
      },
      onSwipeEnd() {
        const hadOffset = transX.value !== 0
        transX.value = 0
        noTransition.value = false
        if (hadOffset && !isAnimating.value && !prefersReducedMotion.value) {
          isSnapBack.value = true
          finishSnapBackLater()
        }
      },
    })

    watch([lengthX, lengthY, gestureSwiping], () => {
      if (
        isDragging?.value ||
        Date.now() < dragCooldownUntil ||
        canSwipe?.value === false ||
        totalPages.value <= 1
      ) {
        transX.value = 0
        return
      }
      if (lengthX.value === 0 || isAnimating.value) return

      const absX = Math.abs(lengthX.value)
      const absY = Math.abs(lengthY.value)

      if (gestureSwiping.value) {
        if (absY > absX * 0.85) {
          transX.value = 0
          return
        }
        transX.value = -lengthX.value
      } else if (absX > absY * 1.2 && lengthX.value > SWIPE_PAGE_THRESHOLD) {
        nextPage()
      } else if (absX > absY * 1.2 && lengthX.value < -SWIPE_PAGE_THRESHOLD) {
        prevPage()
      }
    })

    const updateTransform = (ref: Ref<HTMLElement | undefined | null>, value: string) => {
      if (ref.value) {
        ref.value.style.transform = value
      }
    }

    watch(transX, () => {
      isSwiping.value = transX.value !== 0
      updateTransform(
        prevPageRef,
        transX.value
          ? `translateX(calc(-100% - var(--quick-links-page-gap, 0px) + ${transX.value}px))`
          : '',
      )
      updateTransform(currentPageRef, transX.value ? `translateX(${transX.value}px)` : '')
      updateTransform(
        nextPageRef,
        transX.value
          ? `translateX(calc(100% + var(--quick-links-page-gap, 0px) + ${transX.value}px))`
          : '',
      )
    })
  }

  return {
    currentPage,
    totalPages,
    showPagination,
    isAnimating,
    isSliding,
    slideDirection,
    noTransition,
    preloadTargetPage,
    prevPage,
    nextPage,
    goToPage,
    resetPagingTransition,
    setupSwipe,
  }
}
