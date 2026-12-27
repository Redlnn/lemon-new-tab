import { defineStorageItem } from '@platform/storage'

import { WIDGET_BUILT_IN_APP_IDS, type WidgetBuiltInAppId } from '../builtinAppIds.ts'
import { withNamedLock } from '../storage/syncWrite.ts'

import { clampInt } from './shared.ts'

export type WidgetId = WidgetBuiltInAppId
export type WidgetAnchor = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

export interface WidgetPlacement {
  pinned: boolean
  anchor: WidgetAnchor
  offsetX: number
  offsetY: number
  userCollapsed: boolean
  order?: number
}

export type WidgetLayoutState = Record<WidgetId, WidgetPlacement>

export const WIDGET_IDS: readonly WidgetId[] = WIDGET_BUILT_IN_APP_IDS

const createPlacement = (anchor: WidgetAnchor): WidgetPlacement => ({
  pinned: false,
  anchor,
  offsetX: 0,
  offsetY: 0,
  userCollapsed: false,
})

export const DEFAULT_WIDGET_LAYOUT: WidgetLayoutState = {
  todo: createPlacement('top-left'),
  pomodoro: createPlacement('top-right'),
  timer: createPlacement('bottom-left'),
  countdown: createPlacement('bottom-right'),
}

const VALID_ANCHORS = new Set<WidgetAnchor>([
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
])

export const widgetLayoutStorage = defineStorageItem<WidgetLayoutState>('local:widgetLayout', {
  fallback: structuredClone(DEFAULT_WIDGET_LAYOUT),
})

function normalizePlacement(
  raw: Partial<WidgetPlacement> | undefined,
  fallback: WidgetPlacement,
): WidgetPlacement {
  const anchor = raw?.anchor && VALID_ANCHORS.has(raw.anchor) ? raw.anchor : fallback.anchor
  const order =
    typeof raw?.order === 'number' && Number.isFinite(raw.order)
      ? clampInt(raw.order, 0, 0, 999)
      : undefined
  return {
    pinned: typeof raw?.pinned === 'boolean' ? raw.pinned : fallback.pinned,
    anchor,
    offsetX: clampInt(raw?.offsetX, fallback.offsetX, 0, Number.MAX_SAFE_INTEGER),
    offsetY: clampInt(raw?.offsetY, fallback.offsetY, 0, Number.MAX_SAFE_INTEGER),
    userCollapsed:
      typeof raw?.userCollapsed === 'boolean' ? raw.userCollapsed : fallback.userCollapsed,
    ...(order !== undefined ? { order } : {}),
  }
}

export function normalizeWidgetLayout(
  raw: Partial<WidgetLayoutState> | null | undefined,
): WidgetLayoutState {
  return {
    todo: normalizePlacement(raw?.todo, DEFAULT_WIDGET_LAYOUT.todo),
    pomodoro: normalizePlacement(raw?.pomodoro, DEFAULT_WIDGET_LAYOUT.pomodoro),
    timer: normalizePlacement(raw?.timer, DEFAULT_WIDGET_LAYOUT.timer),
    countdown: normalizePlacement(raw?.countdown, DEFAULT_WIDGET_LAYOUT.countdown),
  }
}

export async function getWidgetLayout(): Promise<WidgetLayoutState> {
  return normalizeWidgetLayout(await widgetLayoutStorage.getValue())
}

export async function updateWidgetPlacements(
  patches: Partial<Record<WidgetId, Partial<WidgetPlacement>>>,
): Promise<WidgetLayoutState> {
  return withNamedLock('lemon-widget-layout', async () => {
    const current = normalizeWidgetLayout(await widgetLayoutStorage.getValue())
    const next: WidgetLayoutState = { ...current }
    for (const id of WIDGET_IDS) {
      const patch = patches[id]
      if (!patch) continue
      next[id] = normalizePlacement({ ...current[id], ...patch }, DEFAULT_WIDGET_LAYOUT[id])
    }
    await widgetLayoutStorage.setValue(next)
    return next
  })
}
