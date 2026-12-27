import i18next from 'i18next'
import { defineStore } from 'pinia'

import {
  addTodoItem,
  clearCompletedTodos,
  completePomodoroPhase,
  DEFAULT_WIDGET_LAYOUT,
  deleteTodoItem,
  getPhaseDurationMs,
  getPomodoroState,
  getRemainingMs,
  getTodoSnapshot,
  getWidgetLayout,
  normalizePomodoroState,
  normalizeWidgetLayout,
  pausePomodoro,
  pomodoroStorage,
  projectTodoSnapshot,
  resetPomodoro,
  setPomodoroActiveTodo,
  startOrResumePomodoro,
  switchPomodoroPhase,
  todoStorage,
  updatePomodoroSettings,
  updateTodoItem,
  updateWidgetPlacement,
  WIDGET_IDS,
  widgetLayoutStorage,
  type PomodoroPhase,
  type PomodoroSettings,
  type PomodoroState,
  type TodoItem,
  type WidgetId,
  type WidgetLayoutState,
  type WidgetPlacement,
} from '@/shared/widgets'

import { showMessage } from '@newtab/shared/feedback'

function playChime() {
  if (typeof window === 'undefined') return
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) return
  try {
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    const notes = [587.33, 880] // D5 -> A5 轻柔双音提示
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + idx * 0.14)
      gain.gain.setValueAtTime(0.0001, now + idx * 0.14)
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.14 + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.55)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.14)
      osc.stop(now + idx * 0.14 + 0.6)
    })
    window.setTimeout(() => {
      void ctx.close().catch(() => {})
    }, 1000)
  } catch {
    // 浏览器未交互自动播放受限时静默忽略
  }
}

export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export function sortTodoItems(items: readonly TodoItem[]): TodoItem[] {
  return items
    .slice()
    .sort(
      (a, b) =>
        Number(a.completed) - Number(b.completed) ||
        Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)),
    )
}

export const useWidgetsStore = defineStore('widgets', () => {
  const ready = ref(false)
  const todos = ref<TodoItem[]>([])
  const pomodoro = ref<PomodoroState>(normalizePomodoroState(null))
  const layout = ref<WidgetLayoutState>(structuredClone(DEFAULT_WIDGET_LAYOUT))
  const nowMs = ref(Date.now())

  let initialized = false
  let initPromise: Promise<void> | null = null
  let tickTimer: number | null = null
  let lastSeenCompletionId: number | null = null

  const pinnedIds = computed<WidgetId[]>(() =>
    WIDGET_IDS.filter((id) => layout.value[id].pinned),
  )
  const hasPinnedWidgets = computed(() => pinnedIds.value.length > 0)

  const activeTodoCount = computed(() => todos.value.filter((item) => !item.completed).length)
  const completedTodoCount = computed(() => todos.value.length - activeTodoCount.value)
  const totalTodoPomodoros = computed(() =>
    todos.value.reduce((sum, item) => sum + item.focusedCount, 0),
  )

  const activeTodo = computed(
    () => todos.value.find((item) => item.id === pomodoro.value.activeTodoId) ?? null,
  )

  const remainingMs = computed(() => getRemainingMs(pomodoro.value, nowMs.value))
  const formattedRemaining = computed(() => formatCountdown(remainingMs.value))
  const phaseDurationMs = computed(() =>
    getPhaseDurationMs(pomodoro.value.settings, pomodoro.value.phase),
  )
  const progressRatio = computed(() => {
    const total = phaseDurationMs.value
    if (total <= 0) return 0
    return Math.min(1, Math.max(0, 1 - remainingMs.value / total))
  })
  const progressPercent = computed(() => Math.round(progressRatio.value * 100))
  const isPomodoroRunning = computed(() => pomodoro.value.status === 'running')

  const pomodoroStatusKey = computed(() => {
    if (pomodoro.value.status === 'running') {
      return pomodoro.value.phase === 'focus'
        ? 'widgets.pomodoro.statusFocusing'
        : 'widgets.pomodoro.statusResting'
    }
    if (pomodoro.value.status === 'paused') return 'widgets.pomodoro.statusPaused'
    return 'widgets.pomodoro.statusReady'
  })

  const pomodoroActionKey = computed(() => {
    if (pomodoro.value.status === 'running') return 'widgets.pomodoro.pause'
    if (pomodoro.value.status === 'paused') return 'widgets.pomodoro.resume'
    return 'widgets.pomodoro.start'
  })

  function notifyCompletionIfNew(state: PomodoroState) {
    const notice = state.lastCompletion
    if (!notice || notice.id === lastSeenCompletionId) return
    lastSeenCompletionId = notice.id
    // 仅通知最近 15 秒内的新结算，避免打开新标签页时误播历史提示
    if (Date.now() - notice.finishedAt > 15_000) return
    if (document.visibilityState === 'visible') {
      if (state.settings.soundEnabled) playChime()
      const task = notice.activeTodoId
        ? todos.value.find((item) => item.id === notice.activeTodoId)
        : null
      const msg =
        notice.finishedPhase === 'focus'
          ? task
            ? i18next.t('newtab:widgets.pomodoro.focusDoneWithTask', { title: task.title })
            : i18next.t('newtab:widgets.pomodoro.focusDone')
          : i18next.t('newtab:widgets.pomodoro.breakDone')
      void showMessage.success({ message: msg, grouping: true })
    }
  }

  function checkOverdueCompletion() {
    nowMs.value = Date.now()
    if (
      pomodoro.value.status !== 'running' ||
      pomodoro.value.endAt === null ||
      nowMs.value < pomodoro.value.endAt
    ) {
      return
    }
    void completePomodoroPhase()
      .then(({ state }) => {
        pomodoro.value = state
        syncTicker()
        notifyCompletionIfNew(state)
      })
      .catch((error) => {
        console.warn('[Pomodoro] Failed to settle completed phase:', error)
      })
  }

  function syncTicker() {
    if (pomodoro.value.status === 'running' && pomodoro.value.endAt !== null) {
      if (tickTimer === null && typeof window !== 'undefined') {
        tickTimer = window.setInterval(checkOverdueCompletion, 500)
      }
    } else if (tickTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(tickTimer)
      tickTimer = null
    }
  }

  async function init(): Promise<void> {
    if (initialized) return
    if (initPromise) return initPromise
    initPromise = (async () => {
      const [todoSnap, pomoState, layoutState] = await Promise.all([
        getTodoSnapshot(),
        getPomodoroState(),
        getWidgetLayout(),
      ])
      todos.value = todoSnap.items
      layout.value = layoutState
      lastSeenCompletionId = pomoState.lastCompletion?.id ?? null

      // 如果打开页面时已经过了 endAt，立即原子结算一次
      if (pomoState.status === 'running' && pomoState.endAt !== null && pomoState.endAt <= Date.now()) {
        const { state } = await completePomodoroPhase()
        pomodoro.value = state
        lastSeenCompletionId = state.lastCompletion?.id ?? lastSeenCompletionId
      } else {
        pomodoro.value = pomoState
      }

      nowMs.value = Date.now()
      syncTicker()

      todoStorage.watch((next) => {
        todos.value = projectTodoSnapshot(next).items
      })
      pomodoroStorage.watch((next) => {
        const normalized = normalizePomodoroState(next)
        pomodoro.value = normalized
        nowMs.value = Date.now()
        syncTicker()
        notifyCompletionIfNew(normalized)
      })
      widgetLayoutStorage.watch((next) => {
        layout.value = normalizeWidgetLayout(next)
      })

      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') checkOverdueCompletion()
        })
      }

      initialized = true
      ready.value = true
    })().finally(() => {
      initPromise = null
    })
    return initPromise
  }

  // ==================== 待办操作 ====================
  async function addTodo(title: string, estimate?: number) {
    const created = await addTodoItem(title, estimate)
    if (created) todos.value = (await getTodoSnapshot()).items
    return created
  }

  async function toggleTodo(id: string) {
    const target = todos.value.find((item) => item.id === id)
    if (!target) return
    await updateTodoItem(id, { completed: !target.completed })
    todos.value = (await getTodoSnapshot()).items
  }

  async function toggleTodoPin(id: string) {
    const target = todos.value.find((item) => item.id === id)
    if (!target) return
    await updateTodoItem(id, { pinned: !target.pinned })
    todos.value = (await getTodoSnapshot()).items
  }

  async function removeTodo(id: string) {
    await deleteTodoItem(id)
    todos.value = (await getTodoSnapshot()).items
    if (pomodoro.value.activeTodoId === id) {
      pomodoro.value = await setPomodoroActiveTodo(null, false)
    }
  }

  async function clearCompleted() {
    const removed = await clearCompletedTodos()
    if (removed > 0) {
      todos.value = (await getTodoSnapshot()).items
      if (
        pomodoro.value.activeTodoId &&
        !todos.value.some((item) => item.id === pomodoro.value.activeTodoId)
      ) {
        pomodoro.value = await setPomodoroActiveTodo(null, false)
      }
    }
    return removed
  }

  // ==================== 番茄钟操作 ====================
  async function togglePomodoro() {
    nowMs.value = Date.now()
    pomodoro.value =
      pomodoro.value.status === 'running'
        ? await pausePomodoro(nowMs.value)
        : await startOrResumePomodoro(nowMs.value)
    syncTicker()
  }

  async function resetCurrentPomodoro() {
    pomodoro.value = await resetPomodoro()
    nowMs.value = Date.now()
    syncTicker()
  }

  async function skipCurrentPhase() {
    const { state } = await completePomodoroPhase({ force: true, countProgress: false })
    pomodoro.value = state
    nowMs.value = Date.now()
    syncTicker()
  }

  async function changePhase(phase: PomodoroPhase) {
    pomodoro.value = await switchPomodoroPhase(phase)
    nowMs.value = Date.now()
    syncTicker()
  }

  async function focusOnTodo(todoId: string) {
    nowMs.value = Date.now()
    pomodoro.value = await setPomodoroActiveTodo(todoId, true, nowMs.value)
    syncTicker()
    const task = todos.value.find((item) => item.id === todoId)
    if (task) {
      void showMessage.info({
        message: i18next.t('newtab:widgets.pomodoro.startedForTask', { title: task.title }),
        grouping: true,
      })
    }
  }

  async function clearFocusTodo() {
    pomodoro.value = await setPomodoroActiveTodo(null, false)
  }

  async function patchPomodoroSettings(patch: Partial<PomodoroSettings>) {
    pomodoro.value = await updatePomodoroSettings(patch)
    nowMs.value = Date.now()
  }

  // ==================== 贴片布局操作 ====================
  async function setWidgetPinned(id: WidgetId, pinned: boolean) {
    layout.value = await updateWidgetPlacement(id, { pinned })
  }

  async function setWidgetCollapsed(id: WidgetId, userCollapsed: boolean) {
    layout.value = await updateWidgetPlacement(id, { userCollapsed })
  }

  async function setWidgetPlacement(id: WidgetId, patch: Partial<WidgetPlacement>) {
    layout.value = await updateWidgetPlacement(id, patch)
  }

  return {
    ready,
    todos,
    pomodoro,
    layout,
    pinnedIds,
    hasPinnedWidgets,
    activeTodoCount,
    completedTodoCount,
    totalTodoPomodoros,
    activeTodo,
    remainingMs,
    formattedRemaining,
    phaseDurationMs,
    progressRatio,
    progressPercent,
    isPomodoroRunning,
    pomodoroStatusKey,
    pomodoroActionKey,
    init,
    addTodo,
    toggleTodo,
    toggleTodoPin,
    removeTodo,
    clearCompleted,
    togglePomodoro,
    resetCurrentPomodoro,
    skipCurrentPhase,
    changePhase,
    focusOnTodo,
    clearFocusTodo,
    patchPomodoroSettings,
    setWidgetPinned,
    setWidgetCollapsed,
    setWidgetPlacement,
  }
})
