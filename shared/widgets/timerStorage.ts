import { defineStorageItem } from '@platform/storage'

import { withNamedLock } from '../storage/syncWrite.ts'

import {
  canSettleRunningCountdown,
  clampInt,
  getCountdownRemainingMs,
  type CountdownStatus,
} from './shared.ts'

export type TimerMode = 'countdown' | 'stopwatch'
export type TimerCountdownStatus = CountdownStatus
export type StopwatchStatus = CountdownStatus

export interface TimerCompletionNotice {
  id: number
  label: string
  finishedAt: number
}

export interface TimerState {
  mode: TimerMode
  label: string
  durationMs: number
  remainingMs: number
  endAt: number | null
  status: TimerCountdownStatus
  soundEnabled: boolean
  keepInMinimal: boolean
  lastCompletion: TimerCompletionNotice | null
  // 秒表状态（基于时间戳，跨标签页不漂移）
  swStatus: StopwatchStatus
  swStartedAt: number | null
  swAccumulatedMs: number
  laps: number[]
}

export const TIMER_ALARM_NAME = 'lemon-timer-end'
const DEFAULT_DURATION_MS = 5 * 60_000
const MIN_DURATION_MS = 10_000
const MAX_DURATION_MS = 24 * 60 * 60_000
const MAX_LAPS = 50
const MAX_LABEL_LENGTH = 40

function createDefaultTimerState(): TimerState {
  return {
    mode: 'countdown',
    label: '',
    durationMs: DEFAULT_DURATION_MS,
    remainingMs: DEFAULT_DURATION_MS,
    endAt: null,
    status: 'idle',
    soundEnabled: true,
    keepInMinimal: true,
    lastCompletion: null,
    swStatus: 'idle',
    swStartedAt: null,
    swAccumulatedMs: 0,
    laps: [],
  }
}

export const timerStorage = defineStorageItem<TimerState>('local:timer', {
  fallback: createDefaultTimerState(),
})

export function withTimerLock<T>(operation: () => Promise<T>): Promise<T> {
  return withNamedLock('lemon-timer', operation)
}

export function normalizeTimerState(raw: TimerState | null | undefined): TimerState {
  const base = createDefaultTimerState()
  if (!raw || typeof raw !== 'object') return base

  const mode: TimerMode = raw.mode === 'stopwatch' ? 'stopwatch' : 'countdown'
  const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, MAX_LABEL_LENGTH) : ''
  const durationMs = clampInt(raw.durationMs, DEFAULT_DURATION_MS, MIN_DURATION_MS, MAX_DURATION_MS)
  const rawStatus: TimerCountdownStatus =
    raw.status === 'running' || raw.status === 'paused' ? raw.status : 'idle'
  const endAt =
    rawStatus === 'running' && typeof raw.endAt === 'number' && Number.isFinite(raw.endAt)
      ? raw.endAt
      : null
  const status: TimerCountdownStatus = rawStatus === 'running' && endAt === null ? 'idle' : rawStatus
  const remainingMs =
    status === 'idle'
      ? durationMs
      : clampInt(raw.remainingMs, durationMs, 0, MAX_DURATION_MS)

  const rawSwStatus: StopwatchStatus =
    raw.swStatus === 'running' || raw.swStatus === 'paused' ? raw.swStatus : 'idle'
  const swStartedAt =
    rawSwStatus === 'running' &&
    typeof raw.swStartedAt === 'number' &&
    Number.isFinite(raw.swStartedAt)
      ? raw.swStartedAt
      : null
  const swStatus: StopwatchStatus =
    rawSwStatus === 'running' && swStartedAt === null ? 'idle' : rawSwStatus
  const swAccumulatedMs = clampInt(raw.swAccumulatedMs, 0, 0, Number.MAX_SAFE_INTEGER)
  const laps = Array.isArray(raw.laps)
    ? raw.laps
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0)
        .slice(0, MAX_LAPS)
    : []

  return {
    mode,
    label,
    durationMs,
    remainingMs,
    endAt,
    status,
    soundEnabled: typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : true,
    keepInMinimal: typeof raw.keepInMinimal === 'boolean' ? raw.keepInMinimal : true,
    lastCompletion:
      raw.lastCompletion &&
      typeof raw.lastCompletion === 'object' &&
      typeof raw.lastCompletion.id === 'number'
        ? raw.lastCompletion
        : null,
    swStatus,
    swStartedAt,
    swAccumulatedMs,
    laps,
  }
}

export function getTimerRemainingMs(state: TimerState, now = Date.now()): number {
  return getCountdownRemainingMs(state.status, state.endAt, state.remainingMs, now)
}

export function getStopwatchElapsedMs(state: TimerState, now = Date.now()): number {
  if (state.swStatus === 'running' && state.swStartedAt !== null) {
    return Math.max(0, state.swAccumulatedMs + (now - state.swStartedAt))
  }
  return Math.max(0, state.swAccumulatedMs)
}

export async function getTimerState(): Promise<TimerState> {
  return normalizeTimerState(await timerStorage.getValue())
}

export async function setTimerMode(mode: TimerMode): Promise<TimerState> {
  return withTimerLock(async () => {
    const current = normalizeTimerState(await timerStorage.getValue())
    const next: TimerState = { ...current, mode }
    await timerStorage.setValue(next)
    return next
  })
}

export async function setTimerPreset(durationMs: number): Promise<TimerState> {
  return withTimerLock(async () => {
    const current = normalizeTimerState(await timerStorage.getValue())
    const clamped = clampInt(durationMs, DEFAULT_DURATION_MS, MIN_DURATION_MS, MAX_DURATION_MS)
    const next: TimerState = {
      ...current,
      durationMs: clamped,
      remainingMs: clamped,
      status: 'idle',
      endAt: null,
    }
    await timerStorage.setValue(next)
    return next
  })
}

export async function updateTimerMeta(
  patch: Partial<Pick<TimerState, 'label' | 'soundEnabled' | 'keepInMinimal'>>,
): Promise<TimerState> {
  return withTimerLock(async () => {
    const current = normalizeTimerState(await timerStorage.getValue())
    const next = normalizeTimerState({ ...current, ...patch })
    await timerStorage.setValue(next)
    return next
  })
}

export async function toggleTimerCountdown(now = Date.now()): Promise<TimerState> {
  return withTimerLock(async () => {
    const current = normalizeTimerState(await timerStorage.getValue())
    if (current.status === 'running') {
      const next: TimerState = {
        ...current,
        status: 'paused',
        remainingMs: getTimerRemainingMs(current, now),
        endAt: null,
      }
      await timerStorage.setValue(next)
      return next
    }
    const baseMs =
      current.status === 'paused' && current.remainingMs > 0
        ? current.remainingMs
        : current.durationMs
    const next: TimerState = {
      ...current,
      status: 'running',
      remainingMs: baseMs,
      endAt: now + baseMs,
    }
    await timerStorage.setValue(next)
    return next
  })
}

export async function resetTimerCountdown(): Promise<TimerState> {
  return withTimerLock(async () => {
    const current = normalizeTimerState(await timerStorage.getValue())
    const next: TimerState = {
      ...current,
      status: 'idle',
      remainingMs: current.durationMs,
      endAt: null,
    }
    await timerStorage.setValue(next)
    return next
  })
}

export async function addOneMinuteToTimer(now = Date.now()): Promise<TimerState> {
  return withTimerLock(async () => {
    const current = normalizeTimerState(await timerStorage.getValue())
    const extra = 60_000
    const nextDuration = Math.min(MAX_DURATION_MS, current.durationMs + extra)
    if (current.status === 'running' && current.endAt !== null) {
      const rem = Math.min(MAX_DURATION_MS, getTimerRemainingMs(current, now) + extra)
      const next: TimerState = {
        ...current,
        durationMs: Math.max(nextDuration, rem),
        remainingMs: rem,
        endAt: now + rem,
      }
      await timerStorage.setValue(next)
      return next
    }
    const baseRem = current.status === 'paused' ? current.remainingMs : current.durationMs
    const nextRem = Math.min(MAX_DURATION_MS, baseRem + extra)
    const next: TimerState = {
      ...current,
      durationMs: Math.max(nextDuration, nextRem),
      remainingMs: nextRem,
    }
    await timerStorage.setValue(next)
    return next
  })
}

export async function completeTimerCountdown(
  now = Date.now(),
): Promise<{ state: TimerState; completed: TimerCompletionNotice | null }> {
  return withTimerLock(async () => {
    const current = normalizeTimerState(await timerStorage.getValue())
    if (!canSettleRunningCountdown(current.status, current.endAt, now)) {
      return { state: current, completed: null }
    }
    const notice: TimerCompletionNotice = {
      id: now,
      label: current.label,
      finishedAt: now,
    }
    const next: TimerState = {
      ...current,
      status: 'idle',
      endAt: null,
      remainingMs: current.durationMs,
      lastCompletion: notice,
    }
    await timerStorage.setValue(next)
    return { state: next, completed: notice }
  })
}

// ==================== 秒表操作 ====================
export async function toggleStopwatch(now = Date.now()): Promise<TimerState> {
  return withTimerLock(async () => {
    const current = normalizeTimerState(await timerStorage.getValue())
    if (current.swStatus === 'running') {
      const next: TimerState = {
        ...current,
        swStatus: 'paused',
        swAccumulatedMs: getStopwatchElapsedMs(current, now),
        swStartedAt: null,
      }
      await timerStorage.setValue(next)
      return next
    }
    const next: TimerState = {
      ...current,
      swStatus: 'running',
      swStartedAt: now,
    }
    await timerStorage.setValue(next)
    return next
  })
}

export async function resetStopwatch(): Promise<TimerState> {
  return withTimerLock(async () => {
    const current = normalizeTimerState(await timerStorage.getValue())
    const next: TimerState = {
      ...current,
      swStatus: 'idle',
      swStartedAt: null,
      swAccumulatedMs: 0,
      laps: [],
    }
    await timerStorage.setValue(next)
    return next
  })
}

export async function recordStopwatchLap(now = Date.now()): Promise<TimerState> {
  return withTimerLock(async () => {
    const current = normalizeTimerState(await timerStorage.getValue())
    const elapsed = getStopwatchElapsedMs(current, now)
    if (elapsed <= 0) return current
    const next: TimerState = {
      ...current,
      laps: [elapsed, ...current.laps].slice(0, MAX_LAPS),
    }
    await timerStorage.setValue(next)
    return next
  })
}
