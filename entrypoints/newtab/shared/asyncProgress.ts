import { defineAsyncComponent, type AsyncComponentLoader, type Component } from 'vue'

import { ElMessage } from 'element-plus'
import i18next from 'i18next'

import { IS_WEB } from '@/shared/platform/capabilities'

const SHOW_DELAY_MS = 200
const TRICKLE_INTERVAL_MS = 280
const FINISH_DEBOUNCE_MS = 50
const FINISH_HIDE_MS = 220
const INITIAL_PROGRESS = 0.08
const MAX_REAL_PROGRESS = 0.88
const MAX_TRICKLE_PROGRESS = 0.84
const STALE_CHUNK_RELOAD_KEY = 'lemon-web-chunk-reload-at'
const STALE_CHUNK_RELOAD_COOLDOWN_MS = 30_000
const STALE_CHUNK_ERROR_RE =
  /Failed to fetch dynamically imported module|Importing a module script failed|Unable to preload CSS|error loading dynamically imported module/i

let chunkRecoveryInstalled = false

function tryReloadForStaleChunk(): boolean {
  if (!IS_WEB || !import.meta.env.PROD || typeof window === 'undefined') return false
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false
  try {
    const now = Date.now()
    const last = Number(sessionStorage.getItem(STALE_CHUNK_RELOAD_KEY) || 0)
    if (last > 0 && now - last < STALE_CHUNK_RELOAD_COOLDOWN_MS) return false
    sessionStorage.setItem(STALE_CHUNK_RELOAD_KEY, String(now))
  } catch {
    return false
  }
  window.location.reload()
  return true
}

function isStaleChunkError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '')
  return STALE_CHUNK_ERROR_RE.test(message)
}

/** 网页生产环境监听 Vite 预加载失败，在旧标签页跨版本发版后自动重载一次恢复最新分包。 */
export function installWebChunkErrorRecovery() {
  if (!IS_WEB || !import.meta.env.PROD || chunkRecoveryInstalled || typeof window === 'undefined') {
    return
  }
  chunkRecoveryInstalled = true
  window.addEventListener('vite:preloadError', (event) => {
    if (tryReloadForStaleChunk()) {
      event.preventDefault()
    }
  })
}

interface BootProgressSnapshot {
  rootEl: HTMLDivElement | null
  barEl: HTMLDivElement | null
  visible: boolean
  progress: number
  elapsedMs: number
}

interface BootProgressController {
  claim: () => BootProgressSnapshot
  abort: () => void
}

type BootProgressWindow = Window & {
  __LEMON_BOOT_PROGRESS__?: BootProgressController
}

let activeLoads = 0
let batchTotal = 0
let batchCompleted = 0
let progress = 0
let visible = false
let showTimer: ReturnType<typeof setTimeout> | null = null
let trickleTimer: ReturnType<typeof setInterval> | null = null
let finishTimer: ReturnType<typeof setTimeout> | null = null
let hideTimer: ReturnType<typeof setTimeout> | null = null
let rootEl: HTMLDivElement | null = null
let barEl: HTMLDivElement | null = null
let endBootProgress: (() => void) | null = null

function ensureDom(): HTMLDivElement | null {
  if (typeof document === 'undefined' || !document.documentElement) return null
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
    document.documentElement.appendChild(rootEl)
  }
  return barEl
}

function getRealProgress(): number {
  if (batchTotal <= 0) return INITIAL_PROGRESS
  return Math.min(MAX_REAL_PROGRESS, (batchCompleted / batchTotal) * MAX_REAL_PROGRESS)
}

function computeTrickleCap(): number {
  if (batchTotal <= 1) return MAX_TRICKLE_PROGRESS
  // 多任务并发时，假进度最多超前当前完成量约 0.85 个任务格，避免大量资源未完就冲到末尾。
  const nextSlot = ((batchCompleted + 0.85) / batchTotal) * MAX_REAL_PROGRESS
  return Math.min(MAX_TRICKLE_PROGRESS, Math.max(INITIAL_PROGRESS + 0.04, nextSlot))
}

function computeTrickleStep(current: number, cap: number): number {
  const remaining = cap - current
  if (remaining <= 0.004) return 0
  let base: number
  if (current < 0.25) base = 0.025 + Math.random() * 0.02
  else if (current < 0.55) base = 0.012 + Math.random() * 0.014
  else if (current < 0.75) base = 0.005 + Math.random() * 0.007
  else base = 0.002 + Math.random() * 0.003
  return Math.min(base, remaining * 0.35)
}

function startTrickle() {
  if (trickleTimer !== null) return
  trickleTimer = setInterval(() => {
    if (!visible || activeLoads <= 0) return
    const step = computeTrickleStep(progress, computeTrickleCap())
    if (step > 0) setProgress(progress + step)
  }, TRICKLE_INTERVAL_MS)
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
  setProgress(Math.max(INITIAL_PROGRESS, getRealProgress()))
  startTrickle()
}

function finishBar() {
  finishTimer = null
  if (activeLoads > 0) return
  batchTotal = 0
  batchCompleted = 0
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

function finishOneLoad() {
  activeLoads = Math.max(0, activeLoads - 1)
  batchCompleted += 1
  if (activeLoads === 0) {
    if (finishTimer === null) {
      // 给异步组件挂载后立即触发的次级资源加载（如动态壁纸素材/Worker）留出无缝衔接窗口。
      finishTimer = setTimeout(finishBar, FINISH_DEBOUNCE_MS)
    }
    return
  }
  if (!visible || batchTotal <= 0) return
  const realTarget = getRealProgress()
  if (realTarget > progress) {
    setProgress(realTarget)
  } else if (progress < MAX_REAL_PROGRESS) {
    // 级联新增子任务使分母增大时保持单调不倒退，仅给予轻微正反馈。
    const softCap = Math.min(
      MAX_REAL_PROGRESS,
      ((batchCompleted + 0.5) / batchTotal) * MAX_REAL_PROGRESS,
    )
    if (softCap > progress) setProgress(Math.min(softCap, progress + 0.015))
  }
}

/**
 * 网页端异步模块加载顶部细进度条（NProgress 风格，延迟 200ms 出现，避免已缓存/快网闪烁）。
 * 返回幂等的结束回调；在扩展版中编译期裁剪为空操作。
 */
export function beginAsyncProgress(): () => void {
  if (!IS_WEB) return () => {}
  let ended = false
  activeLoads += 1
  batchTotal += 1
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
    finishOneLoad()
  }
}

export function adoptBootProgress() {
  if (!IS_WEB || typeof window === 'undefined') return
  const boot = (window as BootProgressWindow).__LEMON_BOOT_PROGRESS__
  if (!boot) return
  const snapshot = boot.claim()
  if (snapshot.rootEl && snapshot.barEl) {
    rootEl = snapshot.rootEl
    barEl = snapshot.barEl
  }
  visible = snapshot.visible
  progress = snapshot.progress

  let ended = false
  activeLoads += 1
  batchTotal += 1
  if (visible) {
    startTrickle()
  } else if (showTimer === null) {
    const remainingDelay = Math.max(0, SHOW_DELAY_MS - snapshot.elapsedMs)
    showTimer = setTimeout(showBar, remainingDelay)
  }
  endBootProgress = () => {
    if (ended) return
    ended = true
    finishOneLoad()
  }
}

/** 通知首屏主包启动链已完成，结束或无缝衔接至后续动态壁纸/异步资源加载。 */
export function completeBootProgress() {
  if (!IS_WEB) return
  endBootProgress?.()
  endBootProgress = null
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
      if (isStaleChunkError(error) && tryReloadForStaleChunk()) {
        throw error
      }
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
