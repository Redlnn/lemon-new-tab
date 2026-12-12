import { onBeforeUnmount, ref, watch } from 'vue'

import type { DragEndEvent, DragMoveEvent, DragStartEvent } from '@dnd-kit/vue'

import { DEFAULT_QUICK_LINK_GROUP_ID } from '@/shared/quickLinks'
import { folderKey, linkKey } from '@/shared/quickLinks/folderViewOrder'

import type { QuickLinkDisplayItem } from './quickLinkDisplayItems'
import { getDndData, type QuickLinkDndData } from './useQuickLinkDnd'
import { useVirtualGridViewport, type ViewportClipCache } from './useVirtualGridViewport'

export const virtualItemKey = (item: QuickLinkDisplayItem) =>
  `${item.isPinned ? 'pin' : 'top'}:${item.id ?? item.url}`

export interface VirtualQuickLinkGrid {
  groupId: string
  order?: () => string[] | undefined
  items: () => QuickLinkDisplayItem[]
  columns: () => number
  enabled: () => boolean
  hit: (point: { x: number; y: number }, clipCache?: ViewportClipCache) => number | null
  reveal: (index: number, focus?: boolean) => Promise<void>
}

type Source = Extract<QuickLinkDndData, { kind: 'quick-link' }>
export function useVirtualQuickLinkDnd() {
  const grids = new Map<string, VirtualQuickLinkGrid>()
  const layoutGrids = new Set<VirtualQuickLinkGrid>()
  const source = ref<Source | null>(null)
  const folderSource = ref<string>()
  const mixedKey = () =>
    folderSource.value
      ? folderKey(folderSource.value)
      : source.value?.origin === 'pinned' && source.value.id
        ? linkKey(source.value.id)
        : undefined
  const { scrollVersion } = useVirtualGridViewport()
  const preview = ref<{ groupId: string; index: number } | null>(null)
  let pointer: { x: number; y: number } | null = null
  let keyboard = false
  let frame = 0

  const locate = () => {
    if (!pointer || keyboard) return
    let next: typeof preview.value = null
    const element = document.elementFromPoint(pointer.x, pointer.y)
    const button = element?.closest<HTMLElement>('.quick-folders__item')
    const rect = button?.getBoundingClientRect()
    const folderId =
      !folderSource.value &&
      rect &&
      Math.abs(pointer.x - rect.left - rect.width / 2) < rect.width / 4
        ? button?.dataset.groupId
        : undefined
    const folder = folderId ? grids.get(folderId) : undefined
    const layer = element?.closest('.quick-folder-layer')
    const layerGroup =
      layer?.querySelector<HTMLElement>('[data-virtual-group]')?.dataset.virtualGroup
    const clipCache: ViewportClipCache = new Map()
    for (const grid of folder ? [folder] : layoutGrids) {
      if (
        (folderSource.value && !grid.order?.()) ||
        !grid.enabled() ||
        (layer && grid.groupId !== layerGroup)
      )
        continue
      const index = grid.hit(pointer, clipCache)
      if (index !== null) {
        next = { groupId: grid.groupId, index }
        break
      }
    }
    if (next?.groupId !== preview.value?.groupId || next?.index !== preview.value?.index) {
      preview.value = next
    }
  }

  const scheduleLocate = () => {
    if (frame || !pointer || keyboard || (!source.value && !folderSource.value)) return
    frame = requestAnimationFrame(() => {
      frame = 0
      locate()
    })
  }

  watch(scrollVersion, scheduleLocate)

  const start = (event: DragStartEvent) => {
    const data = getDndData(event.operation.source)
    if (data?.kind === 'quick-link-group' && grids.get(DEFAULT_QUICK_LINK_GROUP_ID)?.order?.())
      folderSource.value = data.groupId
    else if (data?.kind === 'quick-link') source.value = data
    else return
    keyboard = event.nativeEvent instanceof KeyboardEvent
    pointer = { ...event.operation.position.current }
    const inlineSite =
      source.value?.origin === 'top-sites' &&
      event.operation.source?.element?.closest<HTMLElement>('[data-virtual-group]')?.dataset
        .virtualGroup === DEFAULT_QUICK_LINK_GROUP_ID &&
      grids.get(DEFAULT_QUICK_LINK_GROUP_ID)?.order?.() !== undefined
    const groupId = folderSource.value || inlineSite ? DEFAULT_QUICK_LINK_GROUP_ID : data.groupId
    const grid = grids.get(groupId)
    const index = inlineSite
      ? grid!.order!()!.length
      : (grid?.order?.()?.indexOf(mixedKey() ?? '') ??
        grid
          ?.items()
          .findIndex((item) => item.id === source.value?.id && item.url === source.value?.url) ??
        -1)
    preview.value = index < 0 ? null : { groupId, index }
    if (keyboard) return
    scheduleLocate()
  }

  const move = (event: DragMoveEvent) => {
    if (!source.value && !folderSource.value) return
    if (!keyboard) {
      if (event.nativeEvent instanceof PointerEvent) {
        const nextX = event.nativeEvent.clientX
        const nextY = event.nativeEvent.clientY
        if (!pointer || pointer.x !== nextX || pointer.y !== nextY) {
          pointer = { x: nextX, y: nextY }
          scheduleLocate()
        }
      }
      return
    }
    event.preventDefault()
    if (!(event.nativeEvent instanceof KeyboardEvent) || !preview.value) return
    const { key } = event.nativeEvent
    const next = { ...preview.value }
    if (event.nativeEvent.altKey && (key === 'ArrowLeft' || key === 'ArrowRight')) {
      const enabled = [...grids.values()].filter(
        (grid) => grid.enabled() && (!folderSource.value || grid.order?.()),
      )
      const index = enabled.findIndex((grid) => grid.groupId === next.groupId)
      next.groupId =
        enabled[Math.max(0, Math.min(enabled.length - 1, index + (key === 'ArrowRight' ? 1 : -1)))]
          ?.groupId ?? next.groupId
    } else {
      const cols = grids.get(next.groupId)?.columns() ?? 1
      const delta =
        (
          { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols } as Record<
            string,
            number
          >
        )[key] ?? 0
      const order = grids.get(next.groupId)?.order?.()
      const from = order?.indexOf(mixedKey() ?? '') ?? -1
      if (order && from >= 0) {
        const current = next.index > from ? next.index - 1 : next.index
        const target = Math.max(0, Math.min(order.length - 1, current + delta))
        next.index = target > from ? target + 1 : target
      } else next.index += delta
    }
    const grid = grids.get(next.groupId)
    if (!grid) return
    next.index = Math.max(0, Math.min(grid.order?.()?.length ?? grid.items().length, next.index))
    preview.value = next
    void grid.reveal(Math.min(next.index, (grid.order?.()?.length ?? next.index + 1) - 1))
  }

  const cancelLocate = () => {
    if (!frame) return
    cancelAnimationFrame(frame)
    frame = 0
  }

  const mixedDestination = (event: DragEndEvent) => {
    cancelLocate()
    locate()
    const drop = preview.value
    const key = mixedKey()
    if (event.canceled || !key || !drop || !grids.get(drop.groupId)?.order?.()?.includes(key))
      return null
    return { key, slot: drop.index }
  }

  const destination = (event: DragEndEvent) => {
    cancelLocate()
    locate()
    const drop = preview.value
    if (event.canceled || !source.value || !drop) return null
    const grid = grids.get(drop.groupId)
    if (!grid?.enabled()) return null
    const items = grid.items()
    // 常用网站不是可写排序节点；其尾部区域只能映射到固定链接的末尾。
    const pinned = items.filter((item) => item.isPinned)
    const order = grid.order?.()
    const targetKey = order?.slice(drop.index).find((k) => k.startsWith('link:'))
    const target = order
      ? items.find((i) => linkKey(i.id!) === targetKey)
      : items.slice(drop.index).find((item) => item.isPinned)
    let storeIndex =
      target?.originalIndex ?? (pinned.length ? pinned[pinned.length - 1]!.originalIndex + 1 : 0)
    const from = source.value
    if (from.origin === 'pinned') {
      const current = grids
        .get(from.groupId)
        ?.items()
        .find((item) => (from.id ? item.id === from.id : item.url === from.url))
      // 外部刷新改变源位置时取消这次提交，不能用拖拽开始时的过期索引移动另一项。
      if (!current || current.originalIndex !== from.storeIndex) return null
    }
    if (from.origin === 'pinned' && from.groupId === grid.groupId && from.storeIndex < storeIndex)
      storeIndex--
    return {
      groupId: grid.groupId,
      storeIndex,
      beforeFolderViewKey: order ? (order[drop.index] ?? null) : undefined,
    }
  }

  const finish = async (restoreFocus = true) => {
    cancelLocate()
    const oldSource = source.value
    const key = mixedKey()
    if (restoreFocus && keyboard && (oldSource || key)) {
      for (const grid of grids.values()) {
        const order = grid.order?.()
        const index =
          order && key
            ? order.indexOf(key)
            : oldSource
              ? grid
                  .items()
                  .findIndex((item) =>
                    oldSource.id ? oldSource.id === item.id : oldSource.url === item.url,
                  )
              : -1
        if (index !== -1) {
          await grid.reveal(index, true)
          break
        }
      }
    }
    folderSource.value = undefined
    source.value = null
    preview.value = null
    pointer = null
  }
  onBeforeUnmount(() => {
    cancelLocate()
    grids.clear()
    layoutGrids.clear()
  })
  return {
    grids,
    layoutGrids,
    source,
    preview,
    start,
    move,
    invalidate: scheduleLocate,
    mixedDestination,
    destination,
    finish,
  }
}

export type VirtualQuickLinkDnd = ReturnType<typeof useVirtualQuickLinkDnd>
