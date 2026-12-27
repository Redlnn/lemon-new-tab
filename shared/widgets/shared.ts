export type CountdownStatus = 'idle' | 'running' | 'paused'

export const COUNTDOWN_SETTLE_EARLY_TOLERANCE_MS = 200

export function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

export function formatLocalIsoDate(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, '0')
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getLocalDateKey(now = Date.now()): string {
  return formatLocalIsoDate(new Date(now))
}

export function getCountdownRemainingMs(
  status: CountdownStatus,
  endAt: number | null,
  remainingMs: number,
  now = Date.now(),
): number {
  if (status === 'running' && endAt !== null) {
    return Math.max(0, endAt - now)
  }
  return Math.max(0, remainingMs)
}

export function canSettleRunningCountdown(
  status: CountdownStatus,
  endAt: number | null,
  now: number,
): boolean {
  return (
    status === 'running' &&
    endAt !== null &&
    endAt <= now + COUNTDOWN_SETTLE_EARLY_TOLERANCE_MS
  )
}

export function projectItemSnapshot<T extends { id: string }>(
  snapshot: { items?: unknown } | null | undefined,
  normalize: (raw: T, index: number) => T | null,
  maxItems: number,
): { items: T[] } {
  const rawItems = Array.isArray(snapshot?.items) ? snapshot.items : []
  const items: T[] = []
  const seen = new Set<string>()
  for (let i = 0; i < rawItems.length; i++) {
    const raw = rawItems[i]
    if (!raw || typeof raw !== 'object') continue
    const normalized = normalize(raw as T, i)
    if (!normalized || seen.has(normalized.id)) continue
    seen.add(normalized.id)
    items.push(normalized)
    if (items.length >= maxItems) break
  }
  return { items }
}
