import { defineStorageItem } from '@platform/storage'

import { createRandomId } from '../id.ts'
import { withNamedLock } from '../storage/syncWrite.ts'

import { formatLocalIsoDate, projectItemSnapshot } from './shared.ts'

export const COUNTDOWN_COLORS = [
  '#8b5cf6',
  '#2f7df6',
  '#10b981',
  '#f97316',
  '#ec4899',
  '#eab308',
] as const

export interface CountdownItem {
  id: string
  title: string
  /** YYYY-MM-DD 本地日期 */
  date: string
  repeatYearly?: boolean
  pinned?: boolean
  color: string
  createdAt: string
  updatedAt: string
}

export interface CountdownSnapshot {
  items: CountdownItem[]
}

export interface CountdownDisplayInfo {
  kind: 'upcoming' | 'today' | 'past'
  days: number
  targetDateIso: string
  progressPercent: number
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const MIN_COUNTDOWN_YEAR = 1000
const MAX_COUNTDOWN_YEAR = 9999
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i
const MAX_COUNTDOWN_ITEMS = 100
const MAX_TITLE_LENGTH = 80

export const countdownStorage = defineStorageItem<CountdownSnapshot>('local:countdowns', {
  fallback: { items: [] },
})

export function withCountdownLock<T>(operation: () => Promise<T>): Promise<T> {
  return withNamedLock('lemon-countdowns', operation)
}

function parseLocalIsoDate(iso: string): Date | null {
  if (!ISO_DATE_RE.test(iso)) return null
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d || y < MIN_COUNTDOWN_YEAR || y > MAX_COUNTDOWN_YEAR) return null
  const dt = new Date(y, m - 1, d)
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null
  return dt
}

export function isValidLocalIsoDate(iso: string): boolean {
  return parseLocalIsoDate(iso) !== null
}

function resolveYearlyDate(year: number, monthIndex: number, day: number): Date {
  const lastDay = new Date(year, monthIndex + 1, 0).getDate()
  return new Date(year, monthIndex, Math.min(day, lastDay))
}

export function computeCountdownDisplay(
  item: Pick<CountdownItem, 'date' | 'repeatYearly'>,
  todayDate: Date,
): CountdownDisplayInfo {
  const baseTarget = parseLocalIsoDate(item.date) ?? todayDate
  let target = baseTarget

  if (item.repeatYearly && baseTarget.getTime() < todayDate.getTime()) {
    target = resolveYearlyDate(
      todayDate.getFullYear(),
      baseTarget.getMonth(),
      baseTarget.getDate(),
    )
    if (target.getTime() < todayDate.getTime()) {
      target = resolveYearlyDate(
        todayDate.getFullYear() + 1,
        baseTarget.getMonth(),
        baseTarget.getDate(),
      )
    }
  }

  const diffDays =
    (Date.UTC(target.getFullYear(), target.getMonth(), target.getDate()) -
      Date.UTC(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate())) /
    86_400_000
  const targetDateIso = formatLocalIsoDate(target)

  if (diffDays > 0) {
    const progressPercent = Math.max(
      6,
      Math.min(98, Math.round((1 - Math.min(diffDays, 365) / 365) * 100)),
    )
    return { kind: 'upcoming', days: diffDays, targetDateIso, progressPercent }
  }
  if (diffDays === 0) {
    return { kind: 'today', days: 0, targetDateIso, progressPercent: 100 }
  }
  return { kind: 'past', days: Math.abs(diffDays), targetDateIso, progressPercent: 100 }
}

function normalizeCountdownItem(item: CountdownItem, index: number): CountdownItem | null {
  const title = typeof item.title === 'string' ? item.title.trim().slice(0, MAX_TITLE_LENGTH) : ''
  if (!title || !parseLocalIsoDate(item.date)) return null
  const now = new Date().toISOString()
  const color =
    typeof item.color === 'string' && HEX_COLOR_RE.test(item.color)
      ? item.color.toLowerCase()
      : COUNTDOWN_COLORS[index % COUNTDOWN_COLORS.length]!
  return {
    id: typeof item.id === 'string' && item.id ? item.id : createRandomId(),
    title,
    date: item.date,
    ...(item.repeatYearly ? { repeatYearly: true } : {}),
    ...(item.pinned ? { pinned: true } : {}),
    color,
    createdAt: typeof item.createdAt === 'string' && item.createdAt ? item.createdAt : now,
    updatedAt: typeof item.updatedAt === 'string' && item.updatedAt ? item.updatedAt : now,
  }
}

export function projectCountdownSnapshot(
  snapshot: CountdownSnapshot | null | undefined,
): CountdownSnapshot {
  return projectItemSnapshot(snapshot, normalizeCountdownItem, MAX_COUNTDOWN_ITEMS)
}

export async function getCountdownSnapshot(): Promise<CountdownSnapshot> {
  return projectCountdownSnapshot(await countdownStorage.getValue())
}

export async function addCountdownItem(input: {
  title: string
  date: string
  repeatYearly?: boolean
  color?: string
}): Promise<{ item: CountdownItem; items: CountdownItem[] } | null> {
  const title = input.title.trim().slice(0, MAX_TITLE_LENGTH)
  if (!title || !parseLocalIsoDate(input.date)) return null
  return withCountdownLock(async () => {
    const snapshot = projectCountdownSnapshot(await countdownStorage.getValue())
    const now = new Date().toISOString()
    const color =
      input.color && HEX_COLOR_RE.test(input.color)
        ? input.color.toLowerCase()
        : COUNTDOWN_COLORS[snapshot.items.length % COUNTDOWN_COLORS.length]!
    const next: CountdownItem = {
      id: createRandomId(),
      title,
      date: input.date,
      ...(input.repeatYearly ? { repeatYearly: true } : {}),
      ...(snapshot.items.length === 0 ? { pinned: true } : {}),
      color,
      createdAt: now,
      updatedAt: now,
    }
    snapshot.items.unshift(next)
    if (snapshot.items.length > MAX_COUNTDOWN_ITEMS) {
      snapshot.items = snapshot.items.slice(0, MAX_COUNTDOWN_ITEMS)
    }
    await countdownStorage.setValue(snapshot)
    return { item: next, items: snapshot.items }
  })
}

export async function updateCountdownItem(
  id: string,
  patch: Partial<Pick<CountdownItem, 'title' | 'date' | 'repeatYearly' | 'color'>>,
): Promise<CountdownItem[] | null> {
  return withCountdownLock(async () => {
    const snapshot = projectCountdownSnapshot(await countdownStorage.getValue())
    const idx = snapshot.items.findIndex((item) => item.id === id)
    if (idx < 0) return null
    const next = normalizeCountdownItem(
      { ...snapshot.items[idx]!, ...patch, updatedAt: new Date().toISOString() },
      idx,
    )
    if (!next) return null
    snapshot.items.splice(idx, 1, next)
    await countdownStorage.setValue(snapshot)
    return snapshot.items
  })
}

export async function pinCountdownItem(id: string): Promise<CountdownItem[]> {
  return withCountdownLock(async () => {
    const snapshot = projectCountdownSnapshot(await countdownStorage.getValue())
    const now = new Date().toISOString()
    snapshot.items = snapshot.items.map((item) => ({
      ...item,
      pinned: item.id === id ? true : undefined,
      updatedAt: item.id === id ? now : item.updatedAt,
    }))
    await countdownStorage.setValue(snapshot)
    return snapshot.items
  })
}

export async function deleteCountdownItem(id: string): Promise<CountdownItem[]> {
  return withCountdownLock(async () => {
    const snapshot = projectCountdownSnapshot(await countdownStorage.getValue())
    snapshot.items = snapshot.items.filter((item) => item.id !== id)
    await countdownStorage.setValue(snapshot)
    return snapshot.items
  })
}
