import { KeyboardSensor, PointerSensor } from '@dnd-kit/vue'

import type { QuickLink, useQuickLinksStore } from '@/shared/quickLinks'

import type { QuickLinkDisplayItem } from './quickLinkDisplayItems'

export const QUICK_LINK_GROUP_DND_TYPE = 'quick-link-group'
export const QUICK_LINK_GROUPS_DND_ID = 'quick-link-groups'
export const TOP_SITES_DND_GROUP_ID = '__top-sites__'
export const FLAT_QUICK_LINK_DND_GROUP_ID = 'flat'
export const QUICK_LINK_TOUCH_CONTEXT_MENU_EVENT = 'quick-link-touch-context-menu'
export const QUICK_LINK_DND_ACTIVATION_DELAY = 500
export const QUICK_LINK_TOUCH_DRAG_STATIONARY_DELAY = 100
export const QUICK_LINK_TOUCH_DRAG_MOVE_THRESHOLD = 8
export const QUICK_LINK_MOUSE_DRAG_MOVE_THRESHOLD = 4
export const QUICK_LINK_DND_CLICK_SUPPRESS_DURATION = 350

export type QuickLinkDndSource = 'quick-links' | 'launchpad'

export type QuickLinkDndData =
  | {
      kind: 'quick-link'
      id?: string
      source: QuickLinkDndSource
      groupId: string
      sortableIndex: number
      storeIndex: number
      url: string
      title: string
      favicon?: string
      icon?: QuickLink['icon']
      appId?: QuickLink['appId']
      isPinned: boolean
      origin: 'pinned' | 'top-sites'
      pageIndex?: number
    }
  | {
      kind: 'quick-link-container'
      source: QuickLinkDndSource
      groupId: string
      sortableIndex: number
      storeIndex: number
      pageIndex?: number
    }
  | {
      kind: 'quick-link-group'
      source: QuickLinkDndSource
      groupId: string
      sortableIndex: number
      storeIndex: number
    }

export type QuickLinkMoveTarget = {
  groupId: string
  sortableIndex: number
  storeIndex: number
}

export type SortableMoveState = {
  fromGroupId?: string
  toGroupId?: string
  fromSortableIndex?: number
  toSortableIndex?: number
}

type QuickLinksStore = ReturnType<typeof useQuickLinksStore>

export type QuickLinkDndMoveTarget = {
  beforeFolderViewKey?: string | null
  groupId: string
  storeIndex: number
}

type PointerActivationController = {
  signal: AbortSignal
  activate(event: PointerEvent): void
  abort(event?: PointerEvent): void
}

class QuickLinkLongPressActivationConstraint {
  private controllerRef: PointerActivationController | undefined
  private initialEvent: PointerEvent | undefined
  private latestEvent: PointerEvent | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private stationaryTimer: ReturnType<typeof setTimeout> | undefined
  private touchDragReady = false
  private moved = false
  private activated = false
  private readonly options: { touchMenu: boolean }

  constructor(options: { touchMenu: boolean }) {
    this.options = options
  }

  set controller(controller: PointerActivationController) {
    this.controllerRef = controller
    controller.signal.addEventListener('abort', () => this.abort())
  }

  onEvent(event: PointerEvent) {
    if (event.type === 'pointerdown') {
      this.initialEvent = event
      this.latestEvent = event
      this.touchDragReady = !this.options.touchMenu
      this.moved = false
      this.activated = false
      if (this.options.touchMenu) {
        this.timer = setTimeout(() => this.activateOrOpenMenu(), QUICK_LINK_DND_ACTIVATION_DELAY)
        this.stationaryTimer = setTimeout(() => {
          this.touchDragReady = true
          this.stationaryTimer = undefined
        }, QUICK_LINK_TOUCH_DRAG_STATIONARY_DELAY)
      }
      return
    }

    if (event.type === 'pointermove') {
      this.latestEvent = event
      if (!this.initialEvent) return
      const deltaX = event.clientX - this.initialEvent.clientX
      const deltaY = event.clientY - this.initialEvent.clientY
      const distance = Math.hypot(deltaX, deltaY)
      const moveThreshold = this.options.touchMenu
        ? QUICK_LINK_TOUCH_DRAG_MOVE_THRESHOLD
        : QUICK_LINK_MOUSE_DRAG_MOVE_THRESHOLD
      if (distance > moveThreshold) {
        if (this.options.touchMenu && !this.touchDragReady) {
          this.controllerRef?.abort(event)
          return
        }
        this.moved = true
        this.activateOrOpenMenu()
      }
    }
  }

  abort() {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
    if (this.stationaryTimer) {
      clearTimeout(this.stationaryTimer)
      this.stationaryTimer = undefined
    }
    this.initialEvent = undefined
    this.latestEvent = undefined
    this.touchDragReady = false
    this.moved = false
    this.activated = false
  }

  private activateOrOpenMenu() {
    if (this.activated) return
    const event = this.latestEvent ?? this.initialEvent
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
    if (this.stationaryTimer) {
      clearTimeout(this.stationaryTimer)
      this.stationaryTimer = undefined
    }
    if (!event) return

    if (!this.options.touchMenu && !this.moved) {
      this.controllerRef?.abort(event)
      return
    }

    if (this.options.touchMenu && !this.moved) {
      this.activated = true
      const { target } = event
      const initialEvent = this.initialEvent ?? event
      this.controllerRef?.abort(event)
      target?.dispatchEvent(
        new CustomEvent(QUICK_LINK_TOUCH_CONTEXT_MENU_EVENT, {
          bubbles: true,
          detail: { event: initialEvent },
        }),
      )
      return
    }

    this.activated = true
    this.controllerRef?.activate(event)
  }
}

function createQuickLinkDndSensors() {
  return [
    PointerSensor.configure({
      activationConstraints(event) {
        return [
          new QuickLinkLongPressActivationConstraint({
            touchMenu: event.pointerType === 'touch',
          }),
        ] as never
      },
    }),
    KeyboardSensor,
  ]
}

export const quickLinkDndSensors = createQuickLinkDndSensors()

export const virtualQuickLinkDndSensors = [
  quickLinkDndSensors[0]!,
  KeyboardSensor.configure({
    // 焦点位于真实链接内容，而不是外层拖拽包装；Enter 仍交给链接打开。
    preventActivation: (event, source) =>
      event.code !== 'Space' ||
      !(event.target instanceof Node) ||
      !source.element?.contains(event.target),
  }),
]

export const launchpadDndSensors = createQuickLinkDndSensors()

export function quickLinkDndId(
  source: QuickLinkDndSource,
  groupId: string,
  index: number,
  url: string,
) {
  return `${source}:quick-link:${groupId}:${index}:${url}`
}

export function quickLinkContainerDndId(
  source: QuickLinkDndSource,
  groupId: string,
  pageIndex?: number,
) {
  return `${source}:quick-link-container:${groupId}:${pageIndex ?? 'all'}`
}

export function quickLinkGroupDndId(source: QuickLinkDndSource, groupId: string) {
  return `${source}:quick-link-group:${groupId}`
}

export function toQuickLinkDndData(value: unknown): QuickLinkDndData | null {
  if (!value || typeof value !== 'object' || !('kind' in value)) return null
  const { kind } = value as { kind?: unknown }
  if (kind !== 'quick-link' && kind !== 'quick-link-container' && kind !== 'quick-link-group') {
    return null
  }
  return value as QuickLinkDndData
}

export function getDndData(entity: unknown): QuickLinkDndData | null {
  return toQuickLinkDndData((entity as { data?: unknown } | null | undefined)?.data)
}

export function resolveQuickLinkMoveTarget(
  target: QuickLinkDndData | null,
  fallback?: QuickLinkMoveTarget | null,
): QuickLinkMoveTarget | null {
  if (!target) return fallback ?? null
  if (target.kind === 'quick-link') {
    return {
      groupId: target.groupId,
      sortableIndex: target.sortableIndex,
      storeIndex: target.storeIndex,
    }
  }
  if (target.kind === 'quick-link-container' || target.kind === 'quick-link-group') {
    return {
      groupId: target.groupId,
      sortableIndex: target.sortableIndex,
      storeIndex: target.storeIndex,
    }
  }
  return fallback ?? null
}

export function getPointerClientPoint(event: unknown): { x: number; y: number } | null {
  const nativeEvent = (event as { nativeEvent?: Event } | null | undefined)?.nativeEvent
  if (nativeEvent instanceof PointerEvent || nativeEvent instanceof MouseEvent) {
    return { x: nativeEvent.clientX, y: nativeEvent.clientY }
  }

  const to = (event as { to?: { x?: number; y?: number } } | null | undefined)?.to
  if (typeof to?.x === 'number' && typeof to.y === 'number') {
    return { x: to.x, y: to.y }
  }

  return null
}

export function getSortableMoveState(source: unknown): SortableMoveState {
  const sortable = source as
    | {
        initialGroup?: unknown
        group?: unknown
        initialIndex?: unknown
        index?: unknown
      }
    | null
    | undefined

  return {
    fromGroupId: typeof sortable?.initialGroup === 'string' ? sortable.initialGroup : undefined,
    toGroupId: typeof sortable?.group === 'string' ? sortable.group : undefined,
    fromSortableIndex:
      typeof sortable?.initialIndex === 'number' ? sortable.initialIndex : undefined,
    toSortableIndex: typeof sortable?.index === 'number' ? sortable.index : undefined,
  }
}

export function getSortableStoreIndexes<T extends { isPinned: boolean; originalIndex: number }>(
  items: T[],
) {
  const result: number[] = []
  for (let i = 0, len = items.length; i < len; i++) {
    const item = items[i]!
    if (item.isPinned) result.push(item.originalIndex)
  }
  return result
}

export function resolveStoreIndexFromSortableIndex(
  sortableStoreIndexes: number[],
  sortableIndex: number | undefined,
  fallbackStoreIndex: number,
) {
  if (sortableIndex === undefined) return fallbackStoreIndex
  if (sortableStoreIndexes.length === 0) return fallbackStoreIndex

  if (sortableIndex <= 0) {
    return sortableStoreIndexes[0] ?? fallbackStoreIndex
  }

  if (sortableIndex >= sortableStoreIndexes.length) {
    const lastStoreIndex = sortableStoreIndexes[sortableStoreIndexes.length - 1]
    return lastStoreIndex === undefined ? fallbackStoreIndex : lastStoreIndex + 1
  }

  return sortableStoreIndexes[sortableIndex] ?? fallbackStoreIndex
}

export function getQuickLinkFromDndData(
  source: Extract<QuickLinkDndData, { kind: 'quick-link' }>,
): QuickLink {
  return {
    url: source.url,
    title: source.title,
    favicon: source.favicon,
    icon: source.icon,
    appId: source.appId,
    faviconSource: source.origin === 'top-sites' && source.favicon ? 'automatic' : undefined,
  }
}

export function toQuickLinkDisplayItem(
  source: Extract<QuickLinkDndData, { kind: 'quick-link' }>,
  grouping: boolean,
): QuickLinkDisplayItem {
  return {
    ...getQuickLinkFromDndData(source),
    isPinned: source.origin === 'pinned',
    originalIndex: source.storeIndex,
    groupId: grouping && source.origin === 'pinned' ? source.groupId : undefined,
  }
}

export function createDelayedTargetSwitch(delay = 500) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let target: number | null = null

  const clear = () => {
    if (timer) {
      clearTimeout(timer)
      timer = undefined
    }
    target = null
  }

  const schedule = (nextTarget: number, callback: () => void) => {
    if (target === nextTarget) return

    clear()
    target = nextTarget
    timer = setTimeout(() => {
      timer = undefined
      target = null
      callback()
    }, delay)
  }

  return { clear, schedule }
}

export async function persistQuickLinkDndMove(options: {
  store: QuickLinksStore
  grouping: boolean
  source: Extract<QuickLinkDndData, { kind: 'quick-link' }>
  moveTarget: QuickLinkDndMoveTarget
}) {
  const { store, grouping, source, moveTarget } = options

  if (source.origin === 'top-sites') {
    const quickLink = getQuickLinkFromDndData(source)
    return grouping
      ? await store.insertQuickLinkToGroup({
          beforeFolderViewKey: moveTarget.beforeFolderViewKey,
          groupId: moveTarget.groupId,
          quickLink,
          index: moveTarget.storeIndex,
        })
      : await store.insertFlatQuickLink({
          quickLink,
          index: moveTarget.storeIndex,
        })
  }

  return grouping
    ? await store.moveQuickLink({
        fromGroupId: source.groupId,
        fromIndex: source.storeIndex,
        beforeFolderViewKey: moveTarget.beforeFolderViewKey,
        toGroupId: moveTarget.groupId,
        toIndex: moveTarget.storeIndex,
      })
    : await store.moveFlatQuickLink({
        fromIndex: source.storeIndex,
        toIndex: moveTarget.storeIndex,
      })
}
