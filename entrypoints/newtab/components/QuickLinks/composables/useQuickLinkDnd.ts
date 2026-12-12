import { KeyboardSensor } from '@dnd-kit/vue'

import type { QuickLink, useQuickLinksStore } from '@/shared/quickLinks'

import { dndPointerSensor } from '@newtab/shared/dnd'

import type { QuickLinkDisplayItem } from './quickLinkDisplayItems'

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
