import { defineAsyncComponent, type AsyncComponentLoader, type Component } from 'vue'

import { ElMessage } from 'element-plus'
import i18next from 'i18next'

import { IS_WEB } from '@/shared/platform/capabilities'

const SHOW_DELAY_MS = 200
const TRICKLE_INTERVAL_MS = 180
const FINISH_DEBOUNCE_MS = 50
const FINISH_HIDE_MS = 220

let activeLoads = 0
let progress = 0
let visible = false
let showTimer: ReturnType<typeof setTimeout> | null = null
let trickleTimer: ReturnType<typeof setInterval> | null = null
let finishTimer: ReturnType<typeof setTimeout> | null = null
let hideTimer: ReturnType<typeof setTimeout> | null = null
let rootEl: HTMLDivElement | null = null
let barEl: HTMLDivElement | null = null

function ensureDom(): HTMLDivElement | null {
  if (typeof document === 'undefined' || !document.body) return null
  if (!rootEl) {
    rootEl = document.createElement('div')
    rootEl.className = 'le-nprogress'
    rootEl.setAttribute('aria-hidden', 'true')
    barEl = document.createElement('div')
    barEl.className = 'le-nprogress__bar'
    const peg = document.createElement('div')
    peg.className = 'le-nprogress__peg'
    barEl.appendChild(peg)
    rootEl.appendChild(barEl)
    document.body.appendChild(rootEl)
  }
  return barEl
}

function setProgress(next: number) {
  progress = Math.max(0, Math.min(1, next))
  const bar = ensureDom()
  if (bar) {
    bar.style.transform = `translate3d(${(progress - 1) * 100}%, 0, 0)`
  }
}

function showBar() {
  showTimer = null
  if (activeLoads <= 0) return
  if (hideTimer !== null) {
    clearTimeout(hideTimer)
    hideTimer = null
  }
  const bar = ensureDom()
  if (!bar || !rootEl) return
  visible = true
  rootEl.classList.remove('le-nprogress--done')
  rootEl.classList.add('le-nprogress--active')
  void bar.offsetWidth
  setProgress(0.14)
  if (trickleTimer === null) {
    trickleTimer = setInterval(() => {
      if (!visible || activeLoads <= 0) return
      const remaining = 0.94 - progress
      if (remaining <= 0.01) return
      const step = Math.max(0.015, remaining * (0.12 + Math.random() * 0.14))
      setProgress(progress + step)
    }, TRICKLE_INTERVAL_MS)
  }
}

function finishBar() {
  finishTimer = null
  if (activeLoads > 0) return
  if (showTimer !== null) {
    clearTimeout(showTimer)
    showTimer = null
  }
  if (trickleTimer !== null) {
    clearInterval(trickleTimer)
    trickleTimer = null
  }
  if (!visible || !rootEl) return
  setProgress(1)
  rootEl.classList.add('le-nprogress--done')
  visible = false
  hideTimer = setTimeout(() => {
    hideTimer = null
    if (activeLoads > 0 || !rootEl) return
    rootEl.classList.remove('le-nprogress--active', 'le-nprogress--done')
    setProgress(0)
  }, FINISH_HIDE_MS)
}

/**
 * 网页端异步模块加载顶部细进度条（NProgress 风格，延迟 200ms 出现，避免已缓存/快网闪烁）。
 * 返回幂等的结束回调；在扩展版中编译期裁剪为空操作。
 */
export function beginAsyncProgress(): () => void {
  if (!IS_WEB) return () => {}
  let ended = false
  activeLoads += 1
  if (finishTimer !== null) {
    clearTimeout(finishTimer)
    finishTimer = null
  }
  if (hideTimer !== null) {
    clearTimeout(hideTimer)
    hideTimer = null
  }
  if (!visible && showTimer === null) {
    showTimer = setTimeout(showBar, SHOW_DELAY_MS)
  }
  return () => {
    if (ended) return
    ended = true
    activeLoads = Math.max(0, activeLoads - 1)
    if (activeLoads === 0 && finishTimer === null) {
      // 给异步组件挂载后立即触发的次级资源加载（如动态壁纸素材/Worker）留出无缝衔接窗口。
      finishTimer = setTimeout(finishBar, FINISH_DEBOUNCE_MS)
    }
  }
}

export interface TrackedAsyncComponentOptions {
  /** 加载失败后的清理回调（例如重置弹窗挂载状态以支持再次点击重试）。 */
  onError?: (error: unknown) => void
  /** 是否在加载失败时显示错误提示，默认仅网页版开启。 */
  notifyOnError?: boolean
}

export interface TrackedAsyncComponent<T extends Component = Component> {
  component: T
  preload: () => void
}

/**
 * 包装 Vue defineAsyncComponent：
 * - 扩展版直接退化为原生 defineAsyncComponent，零额外开销；
 * - 网页版自动联动主题色 NProgress 进度条、复用进行中的预加载 Promise，并在失败时提示与允许重试。
 */
export function createTrackedAsyncComponent<T extends Component = Component>(
  loader: AsyncComponentLoader<T>,
  options?: TrackedAsyncComponentOptions,
): TrackedAsyncComponent<T> {
  if (!IS_WEB) {
    return {
      component: defineAsyncComponent(loader),
      preload: () => {},
    }
  }

  let resolved = false
  let inflight: ReturnType<AsyncComponentLoader<T>> | null = null

  const runLoader = (): ReturnType<AsyncComponentLoader<T>> => {
    if (!inflight) {
      const task = Promise.resolve()
        .then(() => loader())
        .then((mod) => {
          resolved = true
          return mod
        })
        .catch((error) => {
          inflight = null
          throw error
        })
      inflight = task
    }
    return inflight
  }

  const component = defineAsyncComponent<T>(async () => {
    if (resolved && inflight) return inflight
    const endProgress = beginAsyncProgress()
    try {
      return await runLoader()
    } catch (error) {
      if (options?.notifyOnError !== false) {
        ElMessage.error({
          message: i18next.t('newtab:common.moduleLoadFailed'),
          grouping: true,
        })
      }
      options?.onError?.(error)
      throw error
    } finally {
      endProgress()
    }
  })

  const preload = () => {
    if (resolved || inflight) return
    void runLoader().catch(() => {})
  }

  return { component, preload }
}

export function defineTrackedAsyncComponent<T extends Component = Component>(
  loader: AsyncComponentLoader<T>,
  options?: TrackedAsyncComponentOptions,
): T {
  return createTrackedAsyncComponent(loader, options).component
}
