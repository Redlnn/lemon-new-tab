import { defineStorageItem } from '@platform/storage'

import { withNamedLock } from '../storage/syncWrite.ts'

export type WidgetId = 'todo' | 'pomodoro'
export type WidgetAnchor = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

export interface WidgetPlacement {
  pinned: boolean
  anchor: WidgetAnchor
  offsetX: number
  offsetY: number
  userCollapsed: boolean
}

export type WidgetLayoutState = Record<WidgetId, WidgetPlacement>

export const WIDGET_IDS: readonly WidgetId[] = ['todo', 'pomodoro']

export const DEFAULT_WIDGET_LAYOUT: WidgetLayoutState = {
  todo: {
    pinned: false,
    anchor: 'top-left',
    offsetX: 0,
    offsetY: 0,
    userCollapsed: false,
  },
  pomodoro: {
    pinned: false,
    anchor: 'top-right',
    offsetX: 0,
    offsetY: 0,
    userCollapsed: false,
  },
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

function normalizePlacement(raw: Partial<WidgetPlacement> | undefined, fallback: WidgetPlacement): WidgetPlacement {
  const anchor = raw?.anchor && VALID_ANCHORS.has(raw.anchor) ? raw.anchor : fallback.anchor
  const offsetX =
    typeof raw?.offsetX === 'number' && Number.isFinite(raw.offsetX)
      ? Math.max(0, Math.round(raw.offsetX))
      : fallback.offsetX
  const offsetY =
    typeof raw?.offsetY === 'number' && Number.isFinite(raw.offsetY)
      ? Math.max(0, Math.round(raw.offsetY))
      : fallback.offsetY
  return {
    pinned: typeof raw?.pinned === 'boolean' ? raw.pinned : fallback.pinned,
    anchor,
    offsetX,
    offsetY,
    userCollapsed:
      typeof raw?.userCollapsed === 'boolean' ? raw.userCollapsed : fallback.userCollapsed,
  }
}

export function normalizeWidgetLayout(raw: Partial<WidgetLayoutState> | null | undefined): WidgetLayoutState {
  return {
    todo: normalizePlacement(raw?.todo, DEFAULT_WIDGET_LAYOUT.todo),
    pomodoro: normalizePlacement(raw?.pomodoro, DEFAULT_WIDGET_LAYOUT.pomodoro),
  }
}

export async function getWidgetLayout(): Promise<WidgetLayoutState> {
  return normalizeWidgetLayout(await widgetLayoutStorage.getValue())
}

export async function updateWidgetPlacement(
  id: WidgetId,
  patch: Partial<WidgetPlacement>,
): Promise<WidgetLayoutState> {
  return withNamedLock('lemon-widget-layout', async () => {
    const current = normalizeWidgetLayout(await widgetLayoutStorage.getValue())
    const next: WidgetLayoutState = {
      ...current,
      [id]: normalizePlacement({ ...current[id], ...patch }, DEFAULT_WIDGET_LAYOUT[id]),
    }
    await widgetLayoutStorage.setValue(next)
    return next
  })
}
