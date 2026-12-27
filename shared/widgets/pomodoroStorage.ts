import { defineStorageItem } from '@platform/storage'

import { withNamedLock } from '../storage/syncWrite.ts'

import { incrementTodoFocusCount } from './todoStorage.ts'

export type PomodoroPhase = 'focus' | 'shortBreak' | 'longBreak'
export type PomodoroStatus = 'idle' | 'running' | 'paused'

export interface PomodoroSettings {
  focusMinutes: number
  shortBreakMinutes: number
  longBreakMinutes: number
  longBreakInterval: number
  soundEnabled: boolean
  keepInMinimal: boolean
}

export interface PomodoroCompletionNotice {
  id: number
  finishedPhase: PomodoroPhase
  activeTodoId: string | null
  finishedAt: number
}

export interface PomodoroState {
  settings: PomodoroSettings
  phase: PomodoroPhase
  status: PomodoroStatus
  endAt: number | null
  remainingMs: number
  activeTodoId: string | null
  completedRounds: number
  todayDate: string
  todayCompleted: number
  todayFocusMinutes: number
  lastCompletion: PomodoroCompletionNotice | null
}

export const POMODORO_ALARM_NAME = 'lemon-pomodoro-end'

export const DEFAULT_POMODORO_SETTINGS: PomodoroSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakInterval: 4,
  soundEnabled: true,
  keepInMinimal: true,
}

export function getLocalDateKey(now = Date.now()): string {
  const date = new Date(now)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getPhaseDurationMs(settings: PomodoroSettings, phase: PomodoroPhase): number {
  const minutes =
    phase === 'focus'
      ? settings.focusMinutes
      : phase === 'shortBreak'
        ? settings.shortBreakMinutes
        : settings.longBreakMinutes
  return Math.max(1, Math.round(minutes)) * 60_000
}

function createDefaultPomodoroState(now = Date.now()): PomodoroState {
  return {
    settings: { ...DEFAULT_POMODORO_SETTINGS },
    phase: 'focus',
    status: 'idle',
    endAt: null,
    remainingMs: DEFAULT_POMODORO_SETTINGS.focusMinutes * 60_000,
    activeTodoId: null,
    completedRounds: 0,
    todayDate: getLocalDateKey(now),
    todayCompleted: 0,
    todayFocusMinutes: 0,
    lastCompletion: null,
  }
}

export const pomodoroStorage = defineStorageItem<PomodoroState>('local:pomodoro', {
  fallback: createDefaultPomodoroState(),
})

export function withPomodoroLock<T>(operation: () => Promise<T>): Promise<T> {
  return withNamedLock('lemon-pomodoro', operation)
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

export function normalizePomodoroState(
  raw: PomodoroState | null | undefined,
  now = Date.now(),
): PomodoroState {
  const base = createDefaultPomodoroState(now)
  if (!raw || typeof raw !== 'object') return base

  const rawSettings = raw.settings ?? DEFAULT_POMODORO_SETTINGS
  const settings: PomodoroSettings = {
    focusMinutes: clampInt(rawSettings.focusMinutes, DEFAULT_POMODORO_SETTINGS.focusMinutes, 1, 90),
    shortBreakMinutes: clampInt(
      rawSettings.shortBreakMinutes,
      DEFAULT_POMODORO_SETTINGS.shortBreakMinutes,
      1,
      30,
    ),
    longBreakMinutes: clampInt(
      rawSettings.longBreakMinutes,
      DEFAULT_POMODORO_SETTINGS.longBreakMinutes,
      5,
      60,
    ),
    longBreakInterval: clampInt(
      rawSettings.longBreakInterval,
      DEFAULT_POMODORO_SETTINGS.longBreakInterval,
      2,
      8,
    ),
    soundEnabled:
      typeof rawSettings.soundEnabled === 'boolean'
        ? rawSettings.soundEnabled
        : DEFAULT_POMODORO_SETTINGS.soundEnabled,
    keepInMinimal:
      typeof rawSettings.keepInMinimal === 'boolean'
        ? rawSettings.keepInMinimal
        : DEFAULT_POMODORO_SETTINGS.keepInMinimal,
  }

  const phase: PomodoroPhase =
    raw.phase === 'focus' || raw.phase === 'shortBreak' || raw.phase === 'longBreak'
      ? raw.phase
      : 'focus'
  const status: PomodoroStatus =
    raw.status === 'idle' || raw.status === 'running' || raw.status === 'paused'
      ? raw.status
      : 'idle'

  const phaseMs = getPhaseDurationMs(settings, phase)
  const endAt =
    status === 'running' && typeof raw.endAt === 'number' && Number.isFinite(raw.endAt)
      ? raw.endAt
      : null
  const normalizedStatus: PomodoroStatus = status === 'running' && endAt === null ? 'idle' : status
  const remainingMs =
    typeof raw.remainingMs === 'number' && Number.isFinite(raw.remainingMs)
      ? Math.min(phaseMs, Math.max(0, Math.round(raw.remainingMs)))
      : phaseMs

  const todayKey = getLocalDateKey(now)
  const sameDay = raw.todayDate === todayKey

  return {
    settings,
    phase,
    status: normalizedStatus,
    endAt,
    remainingMs: normalizedStatus === 'idle' ? phaseMs : remainingMs,
    activeTodoId: typeof raw.activeTodoId === 'string' && raw.activeTodoId ? raw.activeTodoId : null,
    completedRounds: clampInt(raw.completedRounds, 0, 0, 9999),
    todayDate: todayKey,
    todayCompleted: sameDay ? clampInt(raw.todayCompleted, 0, 0, 999) : 0,
    todayFocusMinutes: sameDay ? clampInt(raw.todayFocusMinutes, 0, 0, 1440) : 0,
    lastCompletion:
      raw.lastCompletion &&
      typeof raw.lastCompletion === 'object' &&
      typeof raw.lastCompletion.id === 'number'
        ? raw.lastCompletion
        : null,
  }
}

export function getRemainingMs(state: PomodoroState, now = Date.now()): number {
  if (state.status === 'running' && state.endAt !== null) {
    return Math.max(0, state.endAt - now)
  }
  return Math.max(0, state.remainingMs)
}

export async function getPomodoroState(now = Date.now()): Promise<PomodoroState> {
  return normalizePomodoroState(await pomodoroStorage.getValue(), now)
}

export async function startOrResumePomodoro(now = Date.now()): Promise<PomodoroState> {
  return withPomodoroLock(async () => {
    const state = normalizePomodoroState(await pomodoroStorage.getValue(), now)
    if (state.status === 'running') return state
    const baseMs =
      state.status === 'paused' && state.remainingMs > 0
        ? state.remainingMs
        : getPhaseDurationMs(state.settings, state.phase)
    const next: PomodoroState = {
      ...state,
      status: 'running',
      remainingMs: baseMs,
      endAt: now + baseMs,
    }
    await pomodoroStorage.setValue(next)
    return next
  })
}

export async function pausePomodoro(now = Date.now()): Promise<PomodoroState> {
  return withPomodoroLock(async () => {
    const state = normalizePomodoroState(await pomodoroStorage.getValue(), now)
    if (state.status !== 'running') return state
    const next: PomodoroState = {
      ...state,
      status: 'paused',
      remainingMs: getRemainingMs(state, now),
      endAt: null,
    }
    await pomodoroStorage.setValue(next)
    return next
  })
}

export async function resetPomodoro(now = Date.now()): Promise<PomodoroState> {
  return withPomodoroLock(async () => {
    const state = normalizePomodoroState(await pomodoroStorage.getValue(), now)
    const next: PomodoroState = {
      ...state,
      status: 'idle',
      endAt: null,
      remainingMs: getPhaseDurationMs(state.settings, state.phase),
    }
    await pomodoroStorage.setValue(next)
    return next
  })
}

export async function switchPomodoroPhase(
  phase: PomodoroPhase,
  now = Date.now(),
): Promise<PomodoroState> {
  return withPomodoroLock(async () => {
    const state = normalizePomodoroState(await pomodoroStorage.getValue(), now)
    const next: PomodoroState = {
      ...state,
      phase,
      status: 'idle',
      endAt: null,
      remainingMs: getPhaseDurationMs(state.settings, phase),
    }
    await pomodoroStorage.setValue(next)
    return next
  })
}

export async function setPomodoroActiveTodo(
  todoId: string | null,
  autoStart = false,
  now = Date.now(),
): Promise<PomodoroState> {
  return withPomodoroLock(async () => {
    const state = normalizePomodoroState(await pomodoroStorage.getValue(), now)
    if (!autoStart) {
      const next: PomodoroState = { ...state, activeTodoId: todoId }
      await pomodoroStorage.setValue(next)
      return next
    }
    const focusMs = getPhaseDurationMs(state.settings, 'focus')
    const next: PomodoroState = {
      ...state,
      phase: 'focus',
      status: 'running',
      activeTodoId: todoId,
      remainingMs: focusMs,
      endAt: now + focusMs,
    }
    await pomodoroStorage.setValue(next)
    return next
  })
}

export async function updatePomodoroSettings(
  patch: Partial<PomodoroSettings>,
  now = Date.now(),
): Promise<PomodoroState> {
  return withPomodoroLock(async () => {
    const current = normalizePomodoroState(await pomodoroStorage.getValue(), now)
    const nextSettings: PomodoroSettings = {
      ...current.settings,
      ...patch,
    }
    const normalized = normalizePomodoroState(
      {
        ...current,
        settings: nextSettings,
      },
      now,
    )
    if (normalized.status === 'idle') {
      normalized.remainingMs = getPhaseDurationMs(normalized.settings, normalized.phase)
    }
    await pomodoroStorage.setValue(normalized)
    return normalized
  })
}

/**
 * 原子结算当前阶段（由到点计时器、Background alarm 或用户手动“跳过”调用）。
 * 持锁检查，确保多个标签页与后台并发触发时只结算一次。
 */
export async function completePomodoroPhase(
  options: { force?: boolean; countProgress?: boolean; now?: number } = {},
): Promise<{ state: PomodoroState; completed: PomodoroCompletionNotice | null }> {
  const now = options.now ?? Date.now()
  const countProgress = options.countProgress ?? true
  return withPomodoroLock(async () => {
    const state = normalizePomodoroState(await pomodoroStorage.getValue(), now)
    if (!options.force) {
      if (state.status !== 'running' || state.endAt === null || state.endAt > now + 200) {
        return { state, completed: null }
      }
    }

    const finishedPhase = state.phase
    let nextCompletedRounds = state.completedRounds
    let nextTodayCompleted = state.todayCompleted
    let nextTodayFocusMinutes = state.todayFocusMinutes
    let nextPhase: PomodoroPhase

    if (finishedPhase === 'focus') {
      if (countProgress) {
        nextCompletedRounds += 1
        nextTodayCompleted += 1
        nextTodayFocusMinutes += state.settings.focusMinutes
        nextPhase =
          nextCompletedRounds > 0 && nextCompletedRounds % state.settings.longBreakInterval === 0
            ? 'longBreak'
            : 'shortBreak'
      } else {
        nextPhase = 'shortBreak'
      }
    } else {
      nextPhase = 'focus'
    }

    const notice: PomodoroCompletionNotice = {
      id: now,
      finishedPhase,
      activeTodoId: state.activeTodoId,
      finishedAt: now,
    }

    const next: PomodoroState = {
      ...state,
      phase: nextPhase,
      status: 'idle',
      endAt: null,
      remainingMs: getPhaseDurationMs(state.settings, nextPhase),
      completedRounds: nextCompletedRounds,
      todayDate: getLocalDateKey(now),
      todayCompleted: nextTodayCompleted,
      todayFocusMinutes: nextTodayFocusMinutes,
      lastCompletion: countProgress ? notice : state.lastCompletion,
    }

    await pomodoroStorage.setValue(next)
    if (finishedPhase === 'focus' && countProgress && state.activeTodoId) {
      await incrementTodoFocusCount(state.activeTodoId)
    }
    return { state: next, completed: countProgress ? notice : null }
  })
}
