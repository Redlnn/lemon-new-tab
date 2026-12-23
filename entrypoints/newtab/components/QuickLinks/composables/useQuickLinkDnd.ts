import {
  KeyboardSensor,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/vue'
import { useTranslation } from 'i18next-vue'

import type { QuickLink, useQuickLinksStore } from '@/shared/quickLinks'

import { dndPointerSensor } from '@newtab/shared/dnd'
import { showMessage } from '@newtab/shared/feedback'

import type { QuickLinkDisplayItem } from './quickLinkDisplayItems'
import type { VirtualQuickLinkDnd } from './useVirtualQuickLinkDnd'

export const QUICK_LINK_GROUP_DND_TYPE = 'quick-link-group'
export const QUICK_LINK_GROUPS_DND_ID = 'quick-link-groups'
export const TOP_SITES_DND_GROUP_ID = '__top-sites__'
export const FLAT_QUICK_LINK_DND_GROUP_ID = 'flat'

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
  toGroupId?: string
  toSortableIndex?: number
}

type QuickLinksStore = ReturnType<typeof useQuickLinksStore>

export type QuickLinkDndMoveTarget = {
  beforeFolderViewKey?: string | null
  groupId: string
  storeIndex: number
}

export const virtualQuickLinkDndSensors = [
  dndPointerSensor,
  KeyboardSensor.configure({
    // 焦点位于真实链接内容，而不是外层拖拽包装；Enter 仍交给链接打开。
    preventActivation: (event, source) =>
      event.code !== 'Space' ||
      !(event.target instanceof Node) ||
      !source.element?.contains(event.target),
  }),
]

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
  return {
    groupId: target.groupId,
    sortableIndex: target.sortableIndex,
    storeIndex: target.storeIndex,
  }
}

export function buildQuickLinkDndData(options: {
  source: QuickLinkDndSource
  item: QuickLinkDisplayItem
  groupId: string
  sortableIndex: number
  pageIndex?: number
}): Extract<QuickLinkDndData, { kind: 'quick-link' }> {
  const { source, item, groupId, sortableIndex, pageIndex } = options
  return {
    kind: 'quick-link',
    id: item.id,
    source,
    groupId,
    sortableIndex,
    storeIndex: item.originalIndex,
    url: item.url,
    title: item.title,
    favicon: item.favicon,
    icon: item.icon,
    appId: item.appId,
    isPinned: item.isPinned,
    origin: item.isPinned ? 'pinned' : 'top-sites',
    pageIndex,
  }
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
        group?: unknown
        index?: unknown
      }
    | null
    | undefined

  return {
    toGroupId: typeof sortable?.group === 'string' ? sortable.group : undefined,
    toSortableIndex: typeof sortable?.index === 'number' ? sortable.index : undefined,
  }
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

export function scheduleEdgeHoverPageSwitch(options: {
  switcher: ReturnType<typeof createDelayedTargetSwitch>
  point: { x: number; y: number } | null
  element?: HTMLElement | null
  currentPage: number
  totalPages: number
  threshold: number
  allowLoop?: boolean
  checkVerticalBounds?: boolean
  onSwitch: (targetPage: number) => void
}) {
  const {
    switcher,
    point,
    element,
    currentPage,
    totalPages,
    threshold,
    allowLoop = false,
    checkVerticalBounds = false,
    onSwitch,
  } = options
  const rect = element?.getBoundingClientRect()
  if (
    !point ||
    !rect ||
    totalPages <= 1 ||
    (checkVerticalBounds && (point.y < rect.top || point.y > rect.bottom))
  ) {
    switcher.clear()
    return
  }

  let target: number | null = null
  if (point.x - rect.left < threshold) {
    if (currentPage > 0) target = currentPage - 1
    else if (allowLoop) target = totalPages - 1
  } else if (rect.right - point.x < threshold) {
    if (currentPage < totalPages - 1) target = currentPage + 1
    else if (allowLoop) target = 0
  }

  if (target === null || target === currentPage) {
    switcher.clear()
    return
  }
  switcher.schedule(target, () => onSwitch(target))
}

export function useQuickLinkDndSession(options: {
  source: QuickLinkDndSource
  store: QuickLinksStore
  virtualDnd: VirtualQuickLinkDnd
  isVirtual: () => boolean
  isGrouping: () => boolean
  isFolderView: () => boolean
  canStartVirtual?: () => boolean
  onDragStart?: (data: QuickLinkDndData | null) => void
  onDragMove?: (point: { x: number; y: number } | null, event: DragMoveEvent) => void
  onDragOver?: (
    event: DragOverEvent,
    source: QuickLinkDndData | null,
    target: QuickLinkDndData | null,
  ) => void
  onFolderMixedDrop: (key: string, slot: number) => Promise<void>
  onGroupDrop?: (
    source: Extract<QuickLinkDndData, { kind: 'quick-link-group' }>,
    target: QuickLinkDndData | null,
    sortableMove: SortableMoveState,
  ) => Promise<void>
  resolveStandardMoveTarget: (
    source: Extract<QuickLinkDndData, { kind: 'quick-link' }>,
    target: QuickLinkDndData | null,
    sortableMove: SortableMoveState,
  ) => QuickLinkDndMoveTarget | null
  onPersisted: (
    source: Extract<QuickLinkDndData, { kind: 'quick-link' }>,
    changed: boolean,
  ) => Promise<void> | void
  onPersistError: () => Promise<void> | void
  onDragFinally?: (context: { requestRemount: () => void }) => void
  onTouchMenu: (event: PointerEvent, item: QuickLinkDisplayItem) => void
}) {
  const { t } = useTranslation()
  const activeDndData = shallowRef<QuickLinkDndData | null>(null)
  const isDragging = ref(false)
  const dndRenderKey = ref(0)
  const edgePageSwitch = createDelayedTargetSwitch()

  const handleDragStart = (event: DragStartEvent) => {
    if (options.isVirtual() && (options.canStartVirtual?.() ?? true)) {
      options.virtualDnd.start(event)
    }
    const data = getDndData(event.operation.source)
    activeDndData.value = data
    isDragging.value = data?.kind === 'quick-link' || data?.kind === 'quick-link-group'
    options.onDragStart?.(data)
  }

  const handleDragMove = (event: DragMoveEvent) => {
    const point = getPointerClientPoint(event)
    options.onDragMove?.(point, event)
    if (options.isVirtual()) {
      options.virtualDnd.move(event)
    }
  }

  const handleDragOver = (event: DragOverEvent) => {
    const source = getDndData(event.operation.source)
    const target = getDndData(event.operation.target)
    if (!source || source.source !== options.source) {
      event.preventDefault()
      return
    }
    options.onDragOver?.(event, source, target)
  }

  const handleDragEnd = async (event: DragEndEvent) => {
    let shouldRemountDnd = false
    const virtualDrop = options.isVirtual() ? event.suspend() : null

    try {
      edgePageSwitch.clear()
      isDragging.value = false

      const source = activeDndData.value ?? getDndData(event.operation.source)
      const target = getDndData(event.operation.target)
      const sortableMove = getSortableMoveState(event.operation.source)
      activeDndData.value = null

      if (!source || event.canceled || source.source !== options.source) {
        return
      }

      const mixed = options.isFolderView() && options.virtualDnd.mixedDestination(event)
      if (mixed) return await options.onFolderMixedDrop(mixed.key, mixed.slot)
      if (options.isFolderView() && source.kind === 'quick-link-group') return

      if (source.kind === 'quick-link-group') {
        await options.onGroupDrop?.(source, target, sortableMove)
        return
      }

      if (source.kind !== 'quick-link') return
      shouldRemountDnd = source.origin === 'top-sites'
      const moveTarget = options.isVirtual()
        ? options.virtualDnd.destination(event)
        : options.resolveStandardMoveTarget(source, target, sortableMove)
      if (!moveTarget) return

      try {
        const changed = await persistQuickLinkDndMove({
          store: options.store,
          grouping: options.isGrouping(),
          source,
          moveTarget,
        })
        if (source.origin === 'top-sites' && changed) {
          void showMessage.success(t('quickLinks.pinnedByDrag'))
        }
        await options.onPersisted(source, changed)
      } catch (error) {
        console.error(`[${options.source}] Failed to persist drag order:`, error)
        void showMessage.error(t('quickLinks.reorderFailed'))
        await options.onPersistError()
      }
    } finally {
      edgePageSwitch.clear()
      isDragging.value = false
      activeDndData.value = null
      let extraRemount = false
      options.onDragFinally?.({
        requestRemount: () => {
          extraRemount = true
        },
      })
      if (shouldRemountDnd || extraRemount) {
        dndRenderKey.value++
      }
      if (virtualDrop) {
        await nextTick()
        virtualDrop.abort()
        await options.virtualDnd.finish()
      }
    }
  }

  const handleTouchMenu = (event: PointerEvent, data: QuickLinkDndData) => {
    if (data.kind !== 'quick-link') return
    options.onTouchMenu(event, toQuickLinkDisplayItem(data, options.isGrouping()))
  }

  onBeforeUnmount(() => {
    edgePageSwitch.clear()
  })

  return {
    activeDndData,
    isDragging,
    dndRenderKey,
    edgePageSwitch,
    handleDragStart,
    handleDragMove,
    handleDragOver,
    handleDragEnd,
    handleTouchMenu,
  }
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
