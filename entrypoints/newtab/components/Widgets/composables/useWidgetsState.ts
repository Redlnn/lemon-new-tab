import { useStorage } from '@vueuse/core'
import { defineStore } from 'pinia'

import i18next from 'i18next'

import {
  addCountdownItem,
  addOneMinuteToTimer,
  addTodoItem,
  clearCompletedTodos,
  completePomodoroPhase,
  completeTimerCountdown,
  computeCountdownDisplay,
  countdownStorage,
  DEFAULT_COUNTDOWN_TRAY_SETTINGS,
  DEFAULT_WIDGET_LAYOUT,
  deleteCountdownItem,
  deleteTodoItem,
  getCountdownSnapshot,
  getLocalDateKey,
  getPhaseDurationMs,
  getPomodoroState,
  getRemainingMs,
  getStopwatchElapsedMs,
  getTimerRemainingMs,
  getTimerState,
  getTodoSnapshot,
  getWidgetLayout,
  normalizePomodoroState,
  normalizeTimerState,
  normalizeWidgetLayout,
  pausePomodoro,
  pinCountdownItem,
  pomodoroStorage,
  projectCountdownSnapshot,
  projectTodoSnapshot,
  recordStopwatchLap,
  reorderCountdownTrayItems,
  resetCountdownTrayOrder,
  resetPomodoro,
  resetStopwatch,
  resetTimerCountdown,
  setPomodoroActiveTodo,
  setTimerMode,
  setTimerPreset,
  startOrResumePomodoro,
  switchPomodoroPhase,
  timerStorage,
  todoStorage,
  toggleStopwatch,
  toggleTimerCountdown,
  updateCountdownItem,
  updateCountdownTraySettings,
  updatePomodoroSettings,
  updateTimerMeta,
  updateTodoItem,
  updateWidgetPlacements,
  WIDGET_IDS,
  widgetLayoutStorage,
  type CountdownDisplayInfo,
  type CountdownItem,
  type CountdownTraySettings,
  type PomodoroPhase,
  type PomodoroSettings,
  type PomodoroState,
  type TimerMode,
  type TimerState,
  type TodoItem,
  type WidgetId,
  type WidgetLayoutState,
  type WidgetPlacement,
} from '@/shared/widgets'

import { useSharedDocumentVisibility } from '@newtab/composables/useSharedDocumentVisibility'
import { showMessage } from '@newtab/shared/feedback'

export interface CountdownViewItem extends CountdownItem {
  info: CountdownDisplayInfo
}

function playChime() {
  if (typeof window === 'undefined') return
  const AudioCtx =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) return
  try {
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    for (const [idx, freq] of [587.33, 880].entries()) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      const t0 = now + idx * 0.14
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, t0)
      gain.gain.setValueAtTime(0.0001, t0)
      gain.gain.exponentialRampToValueAtTime(0.08, t0 + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.55)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t0)
      osc.stop(t0 + 0.6)
    }
    window.setTimeout(() => {
      void ctx.close().catch(() => {})
    }, 1000)
  } catch {
    // 浏览器未交互自动播放受限时静默忽略
  }
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return hours > 0
    ? `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`
    : `${pad2(minutes)}:${pad2(seconds)}`
}

export function formatStopwatch(ms: number): string {
  const totalTenths = Math.floor(Math.max(0, ms) / 100)
  const tenths = totalTenths % 10
  const totalSeconds = Math.floor(totalTenths / 10)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return hours > 0
    ? `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}.${tenths}`
    : `${pad2(minutes)}:${pad2(seconds)}.${tenths}`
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

export function formatCountdownPrefixKey(kind: CountdownDisplayInfo['kind']): string {
  if (kind === 'today') return 'widgets.countdown.today'
  return kind === 'upcoming' ? 'widgets.countdown.remaining' : 'widgets.countdown.elapsed'
}

export function formatCountdownCompactDays(
  info: CountdownDisplayInfo,
  t: (key: string) => string,
): string {
  if (info.kind === 'today') return t('widgets.countdown.todayShort')
  return `${info.kind === 'past' ? '+' : ''}${info.days}${t('widgets.countdown.dayUnit')}`
}

function parseTodayDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y!, m! - 1, d!)
}

export const useWidgetsStore = defineStore('widgets', () => {
  const ready = ref(false)
  const todos = ref<TodoItem[]>([])
  const pomodoro = ref<PomodoroState>(normalizePomodoroState(null))
  const timer = ref<TimerState>(normalizeTimerState(null))
  const countdowns = ref<CountdownItem[]>([])
  const countdownTray = ref<CountdownTraySettings>({ ...DEFAULT_COUNTDOWN_TRAY_SETTINGS })
  const countdownTrayOrder = ref<string[]>([])
  // 贴在页面上的倒数日胶囊展开状态，仅存本机浏览器不同步
  const desktopCountdownExpanded = useStorage('lemon-countdown-desktop-pill-expanded', false)
  const layout = ref<WidgetLayoutState>(structuredClone(DEFAULT_WIDGET_LAYOUT))
  const nowMs = ref(Date.now())
  const todayKey = ref(getLocalDateKey())

  const documentVisibility = useSharedDocumentVisibility()
  let layoutInitialized = false
  let layoutInitPromise: Promise<void> | null = null
  let dataLoaded = false
  let dataLoadPromise: Promise<void> | null = null
  let tickTimer: number | null = null
  let tickIntervalMs = 0
  let midnightTimer: number | null = null
  let settlingPomodoro = false
  let settlingTimer = false
  let lastSeenPomoCompletionId: number | null = null
  let lastSeenTimerCompletionId: number | null = null

  const pinnedIds = computed<WidgetId[]>(() => WIDGET_IDS.filter((id) => layout.value[id].pinned))
  const hasPinnedWidgets = computed(() => pinnedIds.value.length > 0)

  // ==================== 待办派生状态 ====================
  const activeTodoCount = computed(() => todos.value.filter((item) => !item.completed).length)
  const completedTodoCount = computed(() => todos.value.length - activeTodoCount.value)
  const totalTodoPomodoros = computed(() =>
    todos.value.reduce((sum, item) => sum + item.focusedCount, 0),
  )
  const activeTodo = computed(
    () => todos.value.find((item) => item.id === pomodoro.value.activeTodoId) ?? null,
  )

  // ==================== 番茄钟派生状态 ====================
  const remainingMs = computed(() => getRemainingMs(pomodoro.value, nowMs.value))
  const formattedRemaining = computed(() => formatCountdown(remainingMs.value))
  const phaseDurationMs = computed(() =>
    getPhaseDurationMs(pomodoro.value.settings, pomodoro.value.phase),
  )
  const progressPercent = computed(() => {
    const total = phaseDurationMs.value
    if (total <= 0) return 0
    return Math.round(Math.min(1, Math.max(0, 1 - remainingMs.value / total)) * 100)
  })
  const isPomodoroRunning = computed(() => pomodoro.value.status === 'running')

  const pomodoroStatusKey = computed(() => {
    if (pomodoro.value.status === 'running') {
      return pomodoro.value.phase === 'focus'
        ? 'widgets.pomodoro.statusFocusing'
        : 'widgets.pomodoro.statusResting'
    }
    return pomodoro.value.status === 'paused'
      ? 'widgets.pomodoro.statusPaused'
      : 'widgets.pomodoro.statusReady'
  })

  const pomodoroActionKey = computed(() => {
    if (pomodoro.value.status === 'running') return 'widgets.pomodoro.pause'
    return pomodoro.value.status === 'paused' ? 'widgets.pomodoro.resume' : 'widgets.pomodoro.start'
  })

  // ==================== 计时器 & 秒表派生状态 ====================
  const timerRemainingMs = computed(() => getTimerRemainingMs(timer.value, nowMs.value))
  const stopwatchElapsedMs = computed(() => getStopwatchElapsedMs(timer.value, nowMs.value))
  const isTimerCountdownRunning = computed(() => timer.value.status === 'running')
  const isStopwatchRunning = computed(() => timer.value.swStatus === 'running')
  const isTimerActiveRunning = computed(() =>
    timer.value.mode === 'countdown' ? isTimerCountdownRunning.value : isStopwatchRunning.value,
  )

  const timerDisplayText = computed(() =>
    timer.value.mode === 'countdown'
      ? formatCountdown(timerRemainingMs.value)
      : formatStopwatch(stopwatchElapsedMs.value),
  )

  const timerProgressPercent = computed(() => {
    if (timer.value.mode === 'countdown') {
      const total = timer.value.durationMs
      if (total <= 0) return 0
      return Math.round(Math.min(1, Math.max(0, 1 - timerRemainingMs.value / total)) * 100)
    }
    return Math.round(((stopwatchElapsedMs.value % 60_000) / 60_000) * 100)
  })

  const timerStatusKey = computed(() => {
    if (timer.value.mode === 'countdown') {
      if (timer.value.status === 'running') return 'widgets.timer.statusCounting'
      return timer.value.status === 'paused'
        ? 'widgets.pomodoro.statusPaused'
        : 'widgets.pomodoro.statusReady'
    }
    if (timer.value.swStatus === 'running') return 'widgets.timer.statusStopwatchRunning'
    return stopwatchElapsedMs.value > 0
      ? 'widgets.pomodoro.statusPaused'
      : 'widgets.timer.statusStopwatchReady'
  })

  const timerActionKey = computed(() => {
    if (timer.value.mode === 'countdown') {
      if (timer.value.status === 'running') return 'widgets.pomodoro.pause'
      return timer.value.status === 'paused' ? 'widgets.pomodoro.resume' : 'widgets.pomodoro.start'
    }
    if (timer.value.swStatus === 'running') return 'widgets.pomodoro.pause'
    return stopwatchElapsedMs.value > 0 ? 'widgets.pomodoro.resume' : 'widgets.pomodoro.start'
  })

  const isWidgetKeptInMinimal = (id: WidgetId): boolean => {
    if (id === 'pomodoro') {
      return isPomodoroRunning.value && pomodoro.value.settings.keepInMinimal
    }
    if (id === 'timer') {
      return (
        (isTimerCountdownRunning.value || isStopwatchRunning.value) && timer.value.keepInMinimal
      )
    }
    return false
  }

  // 操作按钮聚合：优先展示剩余时间最短（最紧急）的运行中倒计时，其次秒表；极简模式下遵循 keepInMinimal
  const getUrgentLiveBadgeText = (minimalMode: boolean, includeUnpinned = false): string => {
    const canShowPomo =
      (includeUnpinned || layout.value.pomodoro.pinned) &&
      isPomodoroRunning.value &&
      (!minimalMode || pomodoro.value.settings.keepInMinimal)
    const canShowTimerCountdown =
      (includeUnpinned || layout.value.timer.pinned) &&
      isTimerCountdownRunning.value &&
      (!minimalMode || timer.value.keepInMinimal)

    if (canShowPomo && canShowTimerCountdown) {
      return remainingMs.value <= timerRemainingMs.value
        ? formattedRemaining.value
        : formatCountdown(timerRemainingMs.value)
    }
    if (canShowPomo) return formattedRemaining.value
    if (canShowTimerCountdown) return formatCountdown(timerRemainingMs.value)
    if (
      (includeUnpinned || layout.value.timer.pinned) &&
      isStopwatchRunning.value &&
      (!minimalMode || timer.value.keepInMinimal)
    ) {
      return formatStopwatch(stopwatchElapsedMs.value)
    }
    return ''
  }

  // ==================== 倒数日派生状态（按天粒度更新，避免随秒表 10Hz 重算） ====================
  const orderedCountdowns = computed<CountdownViewItem[]>(() => {
    if (countdowns.value.length === 0) return []
    const todayDate = parseTodayDateKey(todayKey.value)
    return countdowns.value
      .map((item) => ({ ...item, info: computeCountdownDisplay(item, todayDate) }))
      .sort((a, b) => {
        if (Boolean(b.pinned) !== Boolean(a.pinned)) {
          return Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
        }
        const aUp = a.info.kind !== 'past'
        const bUp = b.info.kind !== 'past'
        if (aUp !== bUp) return aUp ? -1 : 1
        return a.info.days - b.info.days
      })
  })

  const heroCountdown = computed<CountdownViewItem | null>(() => orderedCountdowns.value[0] ?? null)

  const hasCustomCountdownTrayOrder = computed(() => countdownTrayOrder.value.length > 0)

  const orderedTrayCountdowns = computed<CountdownViewItem[]>(() => {
    if (orderedCountdowns.value.length === 0) return []
    if (countdownTrayOrder.value.length === 0) return orderedCountdowns.value
    const byId = new Map(orderedCountdowns.value.map((item) => [item.id, item]))
    const result: CountdownViewItem[] = []
    const seen = new Set<string>()
    for (const id of countdownTrayOrder.value) {
      const item = byId.get(id)
      if (!item || seen.has(id)) continue
      seen.add(id)
      result.push(item)
    }
    for (const item of orderedCountdowns.value) {
      if (!seen.has(item.id)) result.push(item)
    }
    return result
  })

  const trayCountdowns = computed<CountdownViewItem[]>(() => {
    if (!countdownTray.value.showMultiple) {
      return heroCountdown.value ? [heroCountdown.value] : []
    }
    const max = countdownTray.value.maxCount
    return max > 0 ? orderedTrayCountdowns.value.slice(0, max) : orderedTrayCountdowns.value
  })

  // ==================== 完成通知与定时驱动 ====================
  const notifyIfFreshVisible = (
    notice: { id: number; finishedAt: number } | null,
    lastSeenId: number | null,
    soundEnabled: boolean,
    buildMessage: () => string,
  ): number | null => {
    if (!notice || notice.id === lastSeenId) return lastSeenId
    if (Date.now() - notice.finishedAt <= 15_000 && document.visibilityState === 'visible') {
      if (soundEnabled) playChime()
      void showMessage.success({ message: buildMessage(), grouping: true })
    }
    return notice.id
  }

  const notifyPomodoroCompletionIfNew = (state: PomodoroState) => {
    const notice = state.lastCompletion
    lastSeenPomoCompletionId = notifyIfFreshVisible(
      notice,
      lastSeenPomoCompletionId,
      state.settings.soundEnabled,
      () => {
        const task = notice!.activeTodoId
          ? todos.value.find((item) => item.id === notice!.activeTodoId)
          : null
        if (notice!.finishedPhase === 'focus') {
          return task
            ? i18next.t('newtab:widgets.pomodoro.focusDoneWithTask', { title: task.title })
            : i18next.t('newtab:widgets.pomodoro.focusDone')
        }
        return i18next.t('newtab:widgets.pomodoro.breakDone')
      },
    )
  }

  const notifyTimerCompletionIfNew = (state: TimerState) => {
    const notice = state.lastCompletion
    lastSeenTimerCompletionId = notifyIfFreshVisible(
      notice,
      lastSeenTimerCompletionId,
      state.soundEnabled,
      () =>
        notice!.label
          ? i18next.t('newtab:widgets.timer.doneWithLabel', { label: notice!.label })
          : i18next.t('newtab:widgets.timer.done'),
    )
  }

  const refreshTodayKey = () => {
    const now = Date.now()
    const nextKey = getLocalDateKey(now)
    if (nextKey !== todayKey.value) {
      todayKey.value = nextKey
      if (pomodoro.value.todayDate !== nextKey) {
        pomodoro.value = normalizePomodoroState(pomodoro.value, now)
      }
    }
  }

  const scheduleMidnightRefresh = () => {
    if (typeof window === 'undefined') return
    if (midnightTimer !== null) {
      window.clearTimeout(midnightTimer)
      midnightTimer = null
    }
    if (!dataLoaded) return
    const now = new Date()
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime()
    const delay = Math.max(1000, nextMidnight - now.getTime() + 100)
    midnightTimer = window.setTimeout(() => {
      midnightTimer = null
      refreshTodayKey()
      scheduleMidnightRefresh()
    }, delay)
  }

  const checkOverdueCompletions = () => {
    const now = Date.now()
    nowMs.value = now
    if (
      !settlingPomodoro &&
      pomodoro.value.status === 'running' &&
      pomodoro.value.endAt !== null &&
      now >= pomodoro.value.endAt
    ) {
      settlingPomodoro = true
      void completePomodoroPhase()
        .then(({ state }) => {
          pomodoro.value = state
          syncTicker()
          notifyPomodoroCompletionIfNew(state)
        })
        .catch((error) => {
          console.warn('[Pomodoro] Failed to settle completed phase:', error)
        })
        .finally(() => {
          settlingPomodoro = false
        })
    }
    if (
      !settlingTimer &&
      timer.value.status === 'running' &&
      timer.value.endAt !== null &&
      now >= timer.value.endAt
    ) {
      settlingTimer = true
      void completeTimerCountdown()
        .then(({ state }) => {
          timer.value = state
          syncTicker()
          notifyTimerCompletionIfNew(state)
        })
        .catch((error) => {
          console.warn('[Timer] Failed to settle completed countdown:', error)
        })
        .finally(() => {
          settlingTimer = false
        })
    }
  }

  const syncTicker = () => {
    if (typeof window === 'undefined') return
    const needFast = timer.value.swStatus === 'running'
    const needNormal =
      (pomodoro.value.status === 'running' && pomodoro.value.endAt !== null) ||
      (timer.value.status === 'running' && timer.value.endAt !== null)
    const desiredInterval = needFast ? 100 : needNormal ? 500 : 0

    if (desiredInterval === tickIntervalMs) return
    if (tickTimer !== null) {
      window.clearInterval(tickTimer)
      tickTimer = null
    }
    tickIntervalMs = desiredInterval
    if (desiredInterval > 0) {
      tickTimer = window.setInterval(checkOverdueCompletions, desiredInterval)
    }
  }

  const ensureDataLoaded = async (): Promise<void> => {
    if (dataLoaded) return
    if (dataLoadPromise) return dataLoadPromise
    dataLoadPromise = (async () => {
      const [todoSnap, pomoState, timerState, countdownSnap] = await Promise.all([
        getTodoSnapshot(),
        getPomodoroState(),
        getTimerState(),
        getCountdownSnapshot(),
      ])
      todos.value = todoSnap.items
      countdowns.value = countdownSnap.items
      countdownTray.value = countdownSnap.tray
      countdownTrayOrder.value = countdownSnap.trayOrder ?? []
      lastSeenPomoCompletionId = pomoState.lastCompletion?.id ?? null
      lastSeenTimerCompletionId = timerState.lastCompletion?.id ?? null

      const now = Date.now()
      if (pomoState.status === 'running' && pomoState.endAt !== null && pomoState.endAt <= now) {
        const { state } = await completePomodoroPhase()
        pomodoro.value = state
        lastSeenPomoCompletionId = state.lastCompletion?.id ?? lastSeenPomoCompletionId
      } else {
        pomodoro.value = pomoState
      }

      if (timerState.status === 'running' && timerState.endAt !== null && timerState.endAt <= now) {
        const { state } = await completeTimerCountdown()
        timer.value = state
        lastSeenTimerCompletionId = state.lastCompletion?.id ?? lastSeenTimerCompletionId
      } else {
        timer.value = timerState
      }

      nowMs.value = Date.now()
      refreshTodayKey()
      dataLoaded = true
      syncTicker()
      scheduleMidnightRefresh()

      todoStorage.watch((next) => {
        todos.value = projectTodoSnapshot(next).items
      })
      pomodoroStorage.watch((next) => {
        const normalized = normalizePomodoroState(next)
        pomodoro.value = normalized
        nowMs.value = Date.now()
        syncTicker()
        notifyPomodoroCompletionIfNew(normalized)
      })
      timerStorage.watch((next) => {
        const normalized = normalizeTimerState(next)
        timer.value = normalized
        nowMs.value = Date.now()
        syncTicker()
        notifyTimerCompletionIfNew(normalized)
      })
      countdownStorage.watch((next) => {
        const projected = projectCountdownSnapshot(next)
        countdowns.value = projected.items
        countdownTray.value = projected.tray
        countdownTrayOrder.value = projected.trayOrder ?? []
      })

      watch(documentVisibility, (state) => {
        if (state !== 'visible') return
        refreshTodayKey()
        checkOverdueCompletions()
      })
    })().finally(() => {
      dataLoadPromise = null
    })
    return dataLoadPromise
  }

  const init = async (loadAllData = false): Promise<void> => {
    if (!layoutInitialized) {
      if (!layoutInitPromise) {
        layoutInitPromise = (async () => {
          layout.value = await getWidgetLayout()
          widgetLayoutStorage.watch((next) => {
            layout.value = normalizeWidgetLayout(next)
            if (hasPinnedWidgets.value && !dataLoaded) {
              void ensureDataLoaded()
            }
          })
          layoutInitialized = true
        })().finally(() => {
          layoutInitPromise = null
        })
      }
      await layoutInitPromise
    }

    if (loadAllData || hasPinnedWidgets.value) {
      await ensureDataLoaded()
    }
    ready.value = true
  }

  // ==================== 待办操作 ====================
  const addTodo = async (title: string, estimate?: number) => {
    const res = await addTodoItem(title, estimate)
    if (res) todos.value = res.items
    return res?.item ?? null
  }

  const toggleTodo = async (id: string) => {
    const target = todos.value.find((item) => item.id === id)
    if (!target) return
    const items = await updateTodoItem(id, { completed: !target.completed })
    if (items) todos.value = items
  }

  const toggleTodoPin = async (id: string) => {
    const target = todos.value.find((item) => item.id === id)
    if (!target) return
    const items = await updateTodoItem(id, { pinned: !target.pinned })
    if (items) todos.value = items
  }

  const removeTodo = async (id: string) => {
    todos.value = await deleteTodoItem(id)
    if (pomodoro.value.activeTodoId === id) {
      pomodoro.value = await setPomodoroActiveTodo(null, false)
    }
  }

  const clearCompleted = async () => {
    const { removed, items } = await clearCompletedTodos()
    if (removed > 0) {
      todos.value = items
      if (
        pomodoro.value.activeTodoId &&
        !items.some((item) => item.id === pomodoro.value.activeTodoId)
      ) {
        pomodoro.value = await setPomodoroActiveTodo(null, false)
      }
    }
    return removed
  }

  // ==================== 番茄钟操作 ====================
  const togglePomodoro = async () => {
    nowMs.value = Date.now()
    pomodoro.value =
      pomodoro.value.status === 'running'
        ? await pausePomodoro(nowMs.value)
        : await startOrResumePomodoro(nowMs.value)
    syncTicker()
  }

  const resetCurrentPomodoro = async () => {
    pomodoro.value = await resetPomodoro()
    nowMs.value = Date.now()
    syncTicker()
  }

  const skipCurrentPhase = async () => {
    const { state } = await completePomodoroPhase({ force: true, countProgress: false })
    pomodoro.value = state
    nowMs.value = Date.now()
    syncTicker()
  }

  const changePhase = async (phase: PomodoroPhase) => {
    pomodoro.value = await switchPomodoroPhase(phase)
    nowMs.value = Date.now()
    syncTicker()
  }

  const focusOnTodo = async (todoId: string) => {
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

  const clearFocusTodo = async () => {
    pomodoro.value = await setPomodoroActiveTodo(null, false)
  }

  const patchPomodoroSettings = async (patch: Partial<PomodoroSettings>) => {
    pomodoro.value = await updatePomodoroSettings(patch)
    nowMs.value = Date.now()
  }

  // ==================== 计时器 & 秒表操作 ====================
  const switchTimerMode = async (mode: TimerMode) => {
    timer.value = await setTimerMode(mode)
    nowMs.value = Date.now()
    syncTicker()
  }

  const applyTimerPreset = async (durationMs: number) => {
    timer.value = await setTimerPreset(durationMs)
    nowMs.value = Date.now()
    syncTicker()
  }

  const toggleActiveTimer = async () => {
    nowMs.value = Date.now()
    timer.value =
      timer.value.mode === 'countdown'
        ? await toggleTimerCountdown(nowMs.value)
        : await toggleStopwatch(nowMs.value)
    syncTicker()
  }

  const resetActiveTimer = async () => {
    timer.value =
      timer.value.mode === 'countdown' ? await resetTimerCountdown() : await resetStopwatch()
    nowMs.value = Date.now()
    syncTicker()
  }

  const addTimerMinute = async () => {
    nowMs.value = Date.now()
    timer.value = await addOneMinuteToTimer(nowMs.value)
    syncTicker()
  }

  const addStopwatchLap = async () => {
    nowMs.value = Date.now()
    timer.value = await recordStopwatchLap(nowMs.value)
  }

  const patchTimerMeta = async (
    patch: Partial<Pick<TimerState, 'label' | 'soundEnabled' | 'keepInMinimal'>>,
  ) => {
    timer.value = await updateTimerMeta(patch)
  }

  // ==================== 倒数日操作 ====================
  const addCountdown = async (input: {
    title: string
    date: string
    repeatYearly?: boolean
    color?: string
  }) => {
    const res = await addCountdownItem(input)
    if (res) countdowns.value = res.items
    return res?.item ?? null
  }

  const editCountdown = async (
    id: string,
    patch: Partial<Pick<CountdownItem, 'title' | 'date' | 'repeatYearly' | 'color'>>,
  ): Promise<boolean> => {
    const items = await updateCountdownItem(id, patch)
    if (!items) return false
    countdowns.value = items
    return true
  }

  const setHeroCountdown = async (id: string) => {
    countdowns.value = await pinCountdownItem(id)
  }

  const removeCountdown = async (id: string) => {
    const snap = await deleteCountdownItem(id)
    countdowns.value = snap.items
    countdownTray.value = snap.tray
    countdownTrayOrder.value = snap.trayOrder ?? []
  }

  const patchCountdownTraySettings = async (patch: Partial<CountdownTraySettings>) => {
    const snap = await updateCountdownTraySettings(patch)
    countdowns.value = snap.items
    countdownTray.value = snap.tray
    countdownTrayOrder.value = snap.trayOrder ?? []
  }

  const reorderTrayCountdowns = async (orderedIds: readonly string[]) => {
    const snap = await reorderCountdownTrayItems(orderedIds)
    countdowns.value = snap.items
    countdownTray.value = snap.tray
    countdownTrayOrder.value = snap.trayOrder ?? []
  }

  const reorderVisibleTrayCountdowns = async (from: number, to: number) => {
    const visibleIds = trayCountdowns.value.map((item) => item.id)
    if (from === to || from < 0 || to < 0 || from >= visibleIds.length || to >= visibleIds.length) {
      return
    }
    const [moved] = visibleIds.splice(from, 1)
    visibleIds.splice(to, 0, moved!)
    const visibleSet = new Set(visibleIds)
    const remainingIds = orderedTrayCountdowns.value
      .map((item) => item.id)
      .filter((id) => !visibleSet.has(id))
    await reorderTrayCountdowns([...visibleIds, ...remainingIds])
  }

  const resetTrayCountdownOrder = async () => {
    const snap = await resetCountdownTrayOrder()
    countdowns.value = snap.items
    countdownTray.value = snap.tray
    countdownTrayOrder.value = snap.trayOrder ?? []
  }

  // ==================== 贴片布局操作 ====================
  const setWidgetPinned = async (id: WidgetId, pinned: boolean) => {
    if (pinned && !dataLoaded) await ensureDataLoaded()
    layout.value = await updateWidgetPlacements({ [id]: { pinned } })
  }

  const setWidgetCollapsed = async (id: WidgetId, userCollapsed: boolean) => {
    layout.value = await updateWidgetPlacements({ [id]: { userCollapsed } })
  }

  const setWidgetPlacements = async (
    patches: Partial<Record<WidgetId, Partial<WidgetPlacement>>>,
  ) => {
    layout.value = await updateWidgetPlacements(patches)
  }

  return {
    ready,
    todos,
    pomodoro,
    timer,
    countdowns,
    countdownTray,
    countdownTrayOrder,
    desktopCountdownExpanded,
    hasCustomCountdownTrayOrder,
    orderedTrayCountdowns,
    trayCountdowns,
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
    progressPercent,
    isPomodoroRunning,
    pomodoroStatusKey,
    pomodoroActionKey,
    timerRemainingMs,
    stopwatchElapsedMs,
    isTimerCountdownRunning,
    isStopwatchRunning,
    isTimerActiveRunning,
    timerDisplayText,
    timerProgressPercent,
    timerStatusKey,
    timerActionKey,
    isWidgetKeptInMinimal,
    getUrgentLiveBadgeText,
    orderedCountdowns,
    heroCountdown,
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
    switchTimerMode,
    applyTimerPreset,
    toggleActiveTimer,
    resetActiveTimer,
    addTimerMinute,
    addStopwatchLap,
    patchTimerMeta,
    addCountdown,
    editCountdown,
    setHeroCountdown,
    removeCountdown,
    patchCountdownTraySettings,
    reorderTrayCountdowns,
    reorderVisibleTrayCountdowns,
    resetTrayCountdownOrder,
    setWidgetPinned,
    setWidgetCollapsed,
    setWidgetPlacements,
  }
})
