import { useWindowSize } from '@vueuse/core'
import type { InjectionKey } from 'vue'

import { useSettingsStore } from '@/shared/settings'
import {
  WIDGET_IDS,
  type WidgetAnchor,
  type WidgetId,
  type WidgetLayoutState,
} from '@/shared/widgets'

export interface WidgetDimensions {
  expandedW: number
  expandedH: number
  pillW: number
  pillH: number
}

export const WIDGET_DIMENSIONS: Record<WidgetId, WidgetDimensions> = {
  todo: { expandedW: 280, expandedH: 312, pillW: 128, pillH: 40 },
  pomodoro: { expandedW: 256, expandedH: 284, pillW: 146, pillH: 40 },
  timer: { expandedW: 266, expandedH: 296, pillW: 152, pillH: 40 },
  countdown: { expandedW: 274, expandedH: 290, pillW: 166, pillH: 40 },
}

export interface CorridorBounds {
  left: number
  right: number
  top: number
  bottom: number
  width: number
  height: number
}

export interface ResolvedWidgetRect {
  id: WidgetId
  left: number
  top: number
  width: number
  height: number
  side: 'left' | 'right'
  anchor: WidgetAnchor
  collapsed: boolean
  autoCollapsed: boolean
}

export interface WidgetLayoutGeometry {
  viewportWidth: number
  viewportHeight: number
  effectiveActionPos: WidgetAnchor
  isCompactActionMode: boolean
  corridors: {
    left: CorridorBounds
    right: CorridorBounds
  }
}

export const EDGE_PADDING = 20
const CENTER_GAP = 16
const ACTION_BAR_SAFE_HEIGHT = 58
const DOCK_SAFE_HEIGHT = 96
const STACK_GAP = 12
const MAGNET_SNAP_PX = 20
const MIN_PILL_WIDTH = Math.max(...WIDGET_IDS.map((id) => WIDGET_DIMENSIONS[id].pillW))
const PILL_HEIGHT = 40

const CENTER_SELECTORS = [
  '.search-box__form',
  '.quick-links__container--current',
  '.dock',
  '.clock',
] as const

function measureCenterWidth(viewportWidth: number, searchExpandWidth: number): number {
  const fallback = Math.max(460, Math.min(searchExpandWidth + 40, 620))
  if (typeof document === 'undefined') return Math.min(fallback, viewportWidth - EDGE_PADDING * 2)

  let maxMeasured = 0
  for (const selector of CENTER_SELECTORS) {
    const el = document.querySelector(selector)
    if (!el) continue
    const rect = el.getBoundingClientRect()
    if (rect.width > maxMeasured) maxMeasured = rect.width
  }
  const effectiveWidth = Math.max(maxMeasured, Math.min(searchExpandWidth, viewportWidth - 32), 420)
  return Math.min(Math.round(effectiveWidth + CENTER_GAP * 2), viewportWidth - EDGE_PADDING * 2)
}

export function useWidgetSurfaceClasses() {
  const settings = useSettingsStore()
  const flags = computed(() => {
    const perf = settings.perf.quickLinks
    const tran = perf.transparent && perf.transparency > 0
    return { tran, blur: perf.blur && tran }
  })
  const surfaceClasses = computed(() => ({
    'lemon-widget-surface--tran': flags.value.tran,
    'lemon-widget-surface--blur': flags.value.blur,
  }))
  const popoverSurfaceClasses = computed(() => ({
    'lemon-widget-surface--popover-tran': flags.value.tran,
    'lemon-widget-surface--blur': flags.value.blur,
  }))
  return { surfaceClasses, popoverSurfaceClasses }
}

export function useWidgetCorridors(layout: Ref<WidgetLayoutState>) {
  const settings = useSettingsStore()
  const { width: viewportWidth, height: viewportHeight } = useWindowSize()
  const measuredCenterWidth = ref(520)

  const pinnedIds = computed(() => WIDGET_IDS.filter((id) => layout.value[id].pinned))
  const hasPinnedWidgets = computed(() => pinnedIds.value.length > 0)

  const refreshCenterMeasure = () => {
    if (!hasPinnedWidgets.value) return
    measuredCenterWidth.value = measureCenterWidth(
      viewportWidth.value,
      settings.search.expandWidth,
    )
  }

  let resizeObserver: ResizeObserver | null = null

  const disconnectObserver = () => {
    resizeObserver?.disconnect()
    resizeObserver = null
  }

  const syncCenterObservation = () => {
    if (!hasPinnedWidgets.value || typeof document === 'undefined') {
      disconnectObserver()
      return
    }
    refreshCenterMeasure()
    if (typeof ResizeObserver === 'undefined') return
    if (!resizeObserver) {
      resizeObserver = new ResizeObserver(refreshCenterMeasure)
    } else {
      resizeObserver.disconnect()
    }
    for (const selector of [...CENTER_SELECTORS, '.app__content']) {
      const el = document.querySelector(selector)
      if (el) resizeObserver.observe(el)
    }
  }

  onMounted(syncCenterObservation)
  onBeforeUnmount(disconnectObserver)

  watch(hasPinnedWidgets, (active) => {
    if (!active) {
      disconnectObserver()
      return
    }
    void nextTick(syncCenterObservation)
  })

  watch(
    [
      viewportWidth,
      viewportHeight,
      () => settings.search.expandWidth,
      () => settings.quickLinks.enabled,
      () => settings.quickLinks.layout.columns,
      () => settings.quickLinks.iconSize,
      () => settings.dock.enabled,
      () => settings.dock.replaceQuickLinks,
    ],
    () => {
      if (!hasPinnedWidgets.value) return
      void nextTick(syncCenterObservation)
    },
  )

  const bottomDockEnabled = computed(
    () => settings.dock.enabled && !settings.dock.replaceQuickLinks,
  )

  const effectiveActionPos = computed<WidgetAnchor>(() => {
    const pos = settings.layout.actionBtnPosition as WidgetAnchor
    if (bottomDockEnabled.value && pos.startsWith('bottom')) {
      return pos.replace('bottom', 'top') as WidgetAnchor
    }
    return pos
  })

  const geometry = computed<WidgetLayoutGeometry>(() => {
    const W = Math.max(320, viewportWidth.value)
    const H = Math.max(320, viewportHeight.value)
    const actionPos = effectiveActionPos.value

    const centerWidth = Math.min(measuredCenterWidth.value, W - EDGE_PADDING * 2)
    const centerLeft = Math.round((W - centerWidth) / 2)
    const centerRight = centerLeft + centerWidth

    const leftEdge = EDGE_PADDING
    const leftRight = Math.max(leftEdge, centerLeft - 12)
    const leftWidth = Math.max(0, leftRight - leftEdge)

    const rightLeft = Math.min(W - EDGE_PADDING, centerRight + 12)
    const rightEdge = W - EDGE_PADDING
    const rightWidth = Math.max(0, rightEdge - rightLeft)

    const buildVerticalBounds = (side: 'left' | 'right') => {
      let top = EDGE_PADDING
      let bottom = H - EDGE_PADDING
      if (bottomDockEnabled.value) {
        bottom = Math.min(bottom, H - DOCK_SAFE_HEIGHT)
      }
      if (actionPos === `top-${side}`) {
        top = Math.max(top, EDGE_PADDING + ACTION_BAR_SAFE_HEIGHT)
      }
      if (actionPos === `bottom-${side}`) {
        bottom = Math.min(bottom, H - (EDGE_PADDING + ACTION_BAR_SAFE_HEIGHT))
      }
      return { top, bottom, height: Math.max(0, bottom - top) }
    }

    const leftCorridor: CorridorBounds = {
      left: leftEdge,
      right: leftRight,
      width: leftWidth,
      ...buildVerticalBounds('left'),
    }
    const rightCorridor: CorridorBounds = {
      left: rightLeft,
      right: rightEdge,
      width: rightWidth,
      ...buildVerticalBounds('right'),
    }

    let leftCount = 0
    let rightCount = 0
    for (const id of pinnedIds.value) {
      if (layout.value[id].anchor.endsWith('left')) leftCount += 1
      else rightCount += 1
    }
    const pillsNeed = (count: number) =>
      count > 0 ? count * PILL_HEIGHT + (count - 1) * STACK_GAP : 0
    const verticalOverflow =
      pillsNeed(leftCount) > leftCorridor.height || pillsNeed(rightCount) > rightCorridor.height

    const isCompactActionMode =
      W < 768 || leftWidth < MIN_PILL_WIDTH || rightWidth < MIN_PILL_WIDTH || verticalOverflow

    return {
      viewportWidth: W,
      viewportHeight: H,
      effectiveActionPos: actionPos,
      isCompactActionMode,
      corridors: { left: leftCorridor, right: rightCorridor },
    }
  })

  function computeSingleRect(
    id: WidgetId,
    geom: WidgetLayoutGeometry,
    override?: { anchor: WidgetAnchor; offsetX: number; offsetY: number },
    forceCollapsed = false,
  ): ResolvedWidgetRect {
    const placement = layout.value[id]
    const anchor = override?.anchor ?? placement.anchor
    const offsetX = override?.offsetX ?? placement.offsetX
    const offsetY = override?.offsetY ?? placement.offsetY
    const side: 'left' | 'right' = anchor.endsWith('left') ? 'left' : 'right'
    const corr = geom.corridors[side]
    const dims = WIDGET_DIMENSIONS[id]
    const canFitExpanded = corr.width >= dims.expandedW && corr.height >= dims.expandedH
    const autoCollapsed = forceCollapsed || !canFitExpanded
    const collapsed = autoCollapsed || placement.userCollapsed
    const width = collapsed ? dims.pillW : dims.expandedW
    const height = collapsed ? dims.pillH : dims.expandedH

    let left = side === 'left' ? corr.left + offsetX : corr.right - offsetX - width
    let top = anchor.startsWith('top') ? corr.top + offsetY : corr.bottom - offsetY - height

    left = Math.min(Math.max(left, corr.left), Math.max(corr.left, corr.right - width))
    top = Math.min(Math.max(top, corr.top), Math.max(corr.top, corr.bottom - height))

    return {
      id,
      left: Math.round(left),
      top: Math.round(top),
      width,
      height,
      side,
      anchor,
      collapsed,
      autoCollapsed,
    }
  }

  const desktopRects = computed<Partial<Record<WidgetId, ResolvedWidgetRect>>>(() => {
    if (!hasPinnedWidgets.value) return {}
    const geom = geometry.value
    if (geom.isCompactActionMode) return {}

    const pinned = pinnedIds.value
    const rects: Partial<Record<WidgetId, ResolvedWidgetRect>> = {}
    for (const id of pinned) {
      rects[id] = computeSingleRect(id, geom)
    }

    // 通用 N 项同侧防重叠排布：按需从靠后的展开卡片依次折叠，并采用双向局部推开避免拉动未冲突的底部锚点卡片
    for (const side of ['left', 'right'] as const) {
      const group = pinned
        .map((id) => rects[id])
        .filter((rect): rect is ResolvedWidgetRect => Boolean(rect && rect.side === side))
        .sort((a, b) => a.top - b.top)
      if (group.length <= 1) continue

      const corr = geom.corridors[side]
      const totalHeight = () =>
        group.reduce((sum, item) => sum + item.height, 0) + STACK_GAP * (group.length - 1)

      for (let i = group.length - 1; i >= 0 && totalHeight() > corr.height; i--) {
        const target = group[i]!
        if (!target.collapsed) {
          const collapsedRect = computeSingleRect(target.id, geom, undefined, true)
          group[i] = collapsedRect
          rects[target.id] = collapsedRect
        }
      }

      group.sort((a, b) => a.top - b.top)

      // 正向推开：仅向下推开真正发生重叠的后续项
      for (let i = 1; i < group.length; i++) {
        const prev = group[i - 1]!
        const curr = group[i]!
        const minTop = prev.top + prev.height + STACK_GAP
        if (curr.top < minTop) {
          curr.top = Math.round(minTop)
        }
      }

      // 若末项超出走廊底边，则从底边反向向上回弹
      const last = group[group.length - 1]!
      if (last.top + last.height > corr.bottom) {
        last.top = Math.round(Math.max(corr.top, corr.bottom - last.height))
        for (let i = group.length - 2; i >= 0; i--) {
          const curr = group[i]!
          const next = group[i + 1]!
          const maxTop = next.top - STACK_GAP - curr.height
          if (curr.top > maxTop) {
            curr.top = Math.round(Math.max(corr.top, maxTop))
          }
        }
      }
    }

    return rects
  })

  function computeDragTarget(id: WidgetId, rawLeft: number, rawTop: number, w: number, h: number) {
    const geom = geometry.value
    const cx = rawLeft + w / 2
    const cy = rawTop + h / 2
    const side: 'left' | 'right' = cx < geom.viewportWidth / 2 ? 'left' : 'right'
    const isTop = cy < geom.viewportHeight / 2
    const anchor: WidgetAnchor = `${isTop ? 'top' : 'bottom'}-${side}`
    const corr = geom.corridors[side]

    const clampedLeft = Math.min(Math.max(rawLeft, corr.left), Math.max(corr.left, corr.right - w))
    const clampedTop = Math.min(Math.max(rawTop, corr.top), Math.max(corr.top, corr.bottom - h))

    let offsetX = side === 'left' ? clampedLeft - corr.left : corr.right - (clampedLeft + w)
    let offsetY = isTop ? clampedTop - corr.top : corr.bottom - (clampedTop + h)

    if (offsetX <= MAGNET_SNAP_PX) offsetX = 0
    if (offsetY <= MAGNET_SNAP_PX) offsetY = 0

    const normalizedOffsetX = Math.max(0, Math.round(offsetX))
    const normalizedOffsetY = Math.max(0, Math.round(offsetY))
    const rect = computeSingleRect(id, geom, {
      anchor,
      offsetX: normalizedOffsetX,
      offsetY: normalizedOffsetY,
    })

    return {
      anchor,
      offsetX: normalizedOffsetX,
      offsetY: normalizedOffsetY,
      rect,
    }
  }

  return {
    geometry,
    desktopRects,
    effectiveActionPos,
    computeDragTarget,
  }
}

export type WidgetCorridorsContext = ReturnType<typeof useWidgetCorridors>

export const WIDGET_CORRIDORS: InjectionKey<WidgetCorridorsContext> = Symbol('widgetCorridors')

export function useInjectedWidgetCorridors(): WidgetCorridorsContext {
  const ctx = inject(WIDGET_CORRIDORS)
  if (!ctx) throw new Error('Widget corridors context is missing')
  return ctx
}
