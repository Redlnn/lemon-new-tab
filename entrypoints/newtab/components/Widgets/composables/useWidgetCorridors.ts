import { useWindowSize } from '@vueuse/core'
import type { InjectionKey } from 'vue'

import { useSettingsStore } from '@/shared/settings'
import {
  WIDGET_IDS,
  type WidgetAnchor,
  type WidgetId,
  type WidgetLayoutState,
  type WidgetPlacement,
} from '@/shared/widgets'

export interface WidgetDimensions {
  expandedW: number
  expandedH: number
  pillW: number
  pillH: number
}

const WIDGET_CARD_WIDTH = 272

export const WIDGET_DIMENSIONS: Record<WidgetId, WidgetDimensions> = {
  todo: { expandedW: WIDGET_CARD_WIDTH, expandedH: 312, pillW: 128, pillH: 40 },
  pomodoro: { expandedW: WIDGET_CARD_WIDTH, expandedH: 284, pillW: 146, pillH: 40 },
  timer: { expandedW: WIDGET_CARD_WIDTH, expandedH: 296, pillW: 152, pillH: 40 },
  countdown: { expandedW: WIDGET_CARD_WIDTH, expandedH: 290, pillW: 166, pillH: 40 },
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
const MAGNET_SNAP_X_PX = 36
const MAGNET_SNAP_Y_PX = 20
const MIN_PILL_WIDTH = Math.max(...WIDGET_IDS.map((id) => WIDGET_DIMENSIONS[id].pillW))
const PILL_HEIGHT = 40

const CENTER_SELECTORS = [
  '.search-box__form',
  '.quick-links__container--current',
  '.dock',
  '.clock',
] as const

export function clamp(val: number, min: number, max: number): number {
  return Math.min(Math.max(val, min), Math.max(min, max))
}

function measureCenterWidth(viewportWidth: number, searchExpandWidth: number): number {
  const fallback = Math.max(460, Math.min(searchExpandWidth + 40, 620))
  if (typeof document === 'undefined') return Math.min(fallback, viewportWidth - EDGE_PADDING * 2)

  let maxMeasured = 0
  for (const selector of CENTER_SELECTORS) {
    const el = document.querySelector(selector)
    if (!el) continue
    const { width } = el.getBoundingClientRect()
    if (width > maxMeasured) maxMeasured = width
  }
  const effectiveWidth = Math.max(maxMeasured, Math.min(searchExpandWidth, viewportWidth - 32), 420)
  return Math.min(Math.round(effectiveWidth + CENTER_GAP * 2), viewportWidth - EDGE_PADDING * 2)
}

function getSideSortTuple(
  placement: WidgetPlacement,
  id: WidgetId,
  hasAnyExplicitOrder: boolean,
): [number, number, number] {
  const defaultIdx = WIDGET_IDS.indexOf(id)
  const isBottom = placement.anchor.startsWith('bottom') ? 1 : 0
  const offsetKey = isBottom ? -placement.offsetY : placement.offsetY
  if (!hasAnyExplicitOrder) return [isBottom, offsetKey, defaultIdx]
  // 严格弱序标量元组：已拖拽项按 order 排布，未拖拽的新贴片 top 放最前、bottom 放最后
  return [placement.order ?? (isBottom ? 1000 : -1), offsetKey, defaultIdx]
}

function resolveRectCoords(
  rect: ResolvedWidgetRect,
  corr: CorridorBounds,
  offsetX: number,
  offsetY: number,
) {
  // 卡片与胶囊按同一走廊内缩上限钳制水平偏移，避免缩放时左右错位
  const clampedOffsetX = Math.min(offsetX, Math.max(0, corr.width - WIDGET_CARD_WIDTH))
  const rawLeft =
    rect.side === 'left' ? corr.left + clampedOffsetX : corr.right - clampedOffsetX - rect.width
  const rawTop = rect.anchor.startsWith('top')
    ? corr.top + offsetY
    : corr.bottom - offsetY - rect.height
  rect.left = Math.round(clamp(rawLeft, corr.left, corr.right - rect.width))
  rect.top = Math.round(clamp(rawTop, corr.top, corr.bottom - rect.height))
}

function buildRectForPlacement(
  id: WidgetId,
  placement: WidgetPlacement,
  corr: CorridorBounds,
  forceCollapsed = false,
): ResolvedWidgetRect {
  const side: 'left' | 'right' = placement.anchor.endsWith('left') ? 'left' : 'right'
  const dims = WIDGET_DIMENSIONS[id]
  const autoCollapsed =
    forceCollapsed || corr.width < dims.expandedW || corr.height < dims.expandedH
  const collapsed = autoCollapsed || placement.userCollapsed
  const rect: ResolvedWidgetRect = {
    id,
    left: 0,
    top: 0,
    width: collapsed ? dims.pillW : dims.expandedW,
    height: collapsed ? dims.pillH : dims.expandedH,
    side,
    anchor: placement.anchor,
    collapsed,
    autoCollapsed,
  }
  resolveRectCoords(rect, corr, placement.offsetX, placement.offsetY)
  return rect
}

function pushDownGroup(group: ResolvedWidgetRect[], corr: CorridorBounds, clampToBottom: boolean) {
  for (let i = 1; i < group.length; i++) {
    const prev = group[i - 1]!
    const curr = group[i]!
    const minTop = prev.top + prev.height + STACK_GAP
    if (curr.top < minTop) {
      curr.top = Math.round(
        clampToBottom ? Math.min(minTop, Math.max(corr.top, corr.bottom - curr.height)) : minTop,
      )
    }
  }
}

function resolveSideRects(
  side: 'left' | 'right',
  sideIds: WidgetId[],
  placements: Record<WidgetId, WidgetPlacement>,
  geom: WidgetLayoutGeometry,
): ResolvedWidgetRect[] {
  if (sideIds.length === 0) return []
  const corr = geom.corridors[side]
  if (sideIds.length === 1) {
    const id = sideIds[0]!
    return [buildRectForPlacement(id, placements[id], corr)]
  }

  const hasAnyExplicitOrder = sideIds.some((id) => placements[id].order !== undefined)
  sideIds.sort((a, b) => {
    const ka = getSideSortTuple(placements[a], a, hasAnyExplicitOrder)
    const kb = getSideSortTuple(placements[b], b, hasAnyExplicitOrder)
    return ka[0] - kb[0] || ka[1] - kb[1] || ka[2] - kb[2]
  })

  const group = sideIds.map((id) => buildRectForPlacement(id, placements[id], corr))
  let totalHeight = STACK_GAP * (group.length - 1)
  for (const item of group) totalHeight += item.height

  // 保持既定视觉顺序，从靠后的展开卡片开始依次折叠为胶囊，原地更新避免重复分配
  let hasAutoCollapsed = group.some((item) => item.autoCollapsed)
  for (let i = group.length - 1; i >= 0 && totalHeight > corr.height; i--) {
    const item = group[i]!
    if (!item.collapsed) {
      const pill = WIDGET_DIMENSIONS[item.id]
      totalHeight -= item.height - pill.pillH
      item.collapsed = true
      item.autoCollapsed = true
      item.width = pill.pillW
      item.height = pill.pillH
      hasAutoCollapsed = true
    }
  }

  // 该侧发生自动折叠时收敛展开态遗留的 offsetY，避免胶囊之间留出大段空白
  if (hasAutoCollapsed) {
    for (const item of group) {
      resolveRectCoords(item, corr, placements[item.id].offsetX, 0)
    }
  }

  // Pass 1：正向推开重叠项
  pushDownGroup(group, corr, false)

  // Pass 2：若末项超出底边，则反向向上回弹；若回弹顶到顶边再兜底正向推开一次
  const last = group[group.length - 1]!
  if (last.top + last.height > corr.bottom) {
    last.top = Math.round(Math.max(corr.top, corr.bottom - last.height))
    let hitTop = false
    for (let i = group.length - 2; i >= 0; i--) {
      const curr = group[i]!
      const next = group[i + 1]!
      const maxTop = next.top - STACK_GAP - curr.height
      if (curr.top > maxTop) {
        if (maxTop < corr.top) hitTop = true
        curr.top = Math.round(Math.max(corr.top, maxTop))
      }
    }
    if (hitTop) pushDownGroup(group, corr, true)
  }

  return group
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
    measuredCenterWidth.value = measureCenterWidth(viewportWidth.value, settings.search.expandWidth)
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

  // 仅在目标节点挂载/卸载变化时重建 ResizeObserver；宽度/排版参数变化只重测，纯改窗口高度直接短路零回流
  watch(
    [
      hasPinnedWidgets,
      () => settings.quickLinks.enabled,
      () => settings.dock.enabled,
      () => settings.dock.replaceQuickLinks,
    ],
    () => {
      if (!hasPinnedWidgets.value) {
        disconnectObserver()
        return
      }
      void nextTick(syncCenterObservation)
    },
  )

  watch(
    [
      viewportWidth,
      () => settings.search.expandWidth,
      () => settings.quickLinks.layout.columns,
      () => settings.quickLinks.iconSize,
    ],
    () => {
      if (!hasPinnedWidgets.value) return
      void nextTick(refreshCenterMeasure)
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
      let bottom = bottomDockEnabled.value ? H - DOCK_SAFE_HEIGHT : H - EDGE_PADDING
      if (actionPos === `top-${side}`) {
        top = Math.max(top, EDGE_PADDING + ACTION_BAR_SAFE_HEIGHT)
      } else if (actionPos === `bottom-${side}`) {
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

    return {
      viewportWidth: W,
      viewportHeight: H,
      effectiveActionPos: actionPos,
      isCompactActionMode:
        W < 768 || leftWidth < MIN_PILL_WIDTH || rightWidth < MIN_PILL_WIDTH || verticalOverflow,
      corridors: { left: leftCorridor, right: rightCorridor },
    }
  })

  const desktopRects = computed<Partial<Record<WidgetId, ResolvedWidgetRect>>>(() => {
    const geom = geometry.value
    if (!hasPinnedWidgets.value || geom.isCompactActionMode) return {}

    const leftIds: WidgetId[] = []
    const rightIds: WidgetId[] = []
    for (const id of pinnedIds.value) {
      if (layout.value[id].anchor.endsWith('left')) leftIds.push(id)
      else rightIds.push(id)
    }

    const rects: Partial<Record<WidgetId, ResolvedWidgetRect>> = {}
    for (const item of resolveSideRects('left', leftIds, layout.value, geom)) {
      rects[item.id] = item
    }
    for (const item of resolveSideRects('right', rightIds, layout.value, geom)) {
      rects[item.id] = item
    }
    return rects
  })

  const computeDragTarget = (
    id: WidgetId,
    rawLeft: number,
    rawTop: number,
    w: number,
    h: number,
  ) => {
    const geom = geometry.value
    const cx = rawLeft + w / 2
    const cy = rawTop + h / 2
    const side: 'left' | 'right' = cx < geom.viewportWidth / 2 ? 'left' : 'right'
    const isTop = cy < geom.viewportHeight / 2
    const anchor: WidgetAnchor = `${isTop ? 'top' : 'bottom'}-${side}`
    const corr = geom.corridors[side]

    const clampedLeft = clamp(rawLeft, corr.left, corr.right - w)
    const clampedTop = clamp(rawTop, corr.top, corr.bottom - h)

    let offsetX = side === 'left' ? clampedLeft - corr.left : corr.right - (clampedLeft + w)
    let offsetY = isTop ? clampedTop - corr.top : corr.bottom - (clampedTop + h)

    if (offsetX <= MAGNET_SNAP_X_PX) offsetX = 0
    if (offsetY <= MAGNET_SNAP_Y_PX) offsetY = 0

    const normalizedOffsetX = Math.max(0, Math.round(offsetX))
    const normalizedOffsetY = Math.max(0, Math.round(offsetY))

    // 仅求解目标侧同胞排布（跳过未变更的另一侧），确保拖拽预览零冗余且与落位完全一致
    const siblings = pinnedIds.value
      .map((pid) => desktopRects.value[pid])
      .filter((r): r is ResolvedWidgetRect => Boolean(r && r.id !== id && r.side === side))
      .sort((a, b) => a.top - b.top)

    let insertIdx = 0
    for (const sib of siblings) {
      if (cy >= sib.top + sib.height / 2) insertIdx += 1
    }

    const newSideIds = [
      ...siblings.slice(0, insertIdx).map((s) => s.id),
      id,
      ...siblings.slice(insertIdx).map((s) => s.id),
    ]

    const updates: Partial<Record<WidgetId, Partial<WidgetPlacement>>> = {}
    const simulatedPlacements = { ...layout.value }
    for (let idx = 0; idx < newSideIds.length; idx++) {
      const wid = newSideIds[idx]!
      const patch: Partial<WidgetPlacement> =
        wid === id
          ? { anchor, offsetX: normalizedOffsetX, offsetY: normalizedOffsetY, order: idx }
          : { order: idx }
      updates[wid] = patch
      simulatedPlacements[wid] = { ...layout.value[wid], ...patch }
    }

    const resolvedSide = resolveSideRects(side, newSideIds, simulatedPlacements, geom)
    const rect =
      resolvedSide.find((item) => item.id === id) ??
      buildRectForPlacement(id, simulatedPlacements[id], corr)

    return {
      anchor,
      offsetX: normalizedOffsetX,
      offsetY: normalizedOffsetY,
      updates,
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

/** 判断文档级 pointerdown 是否落在给定元素或匹配节点之外（自动忽略已脱离 DOM 的节点） */
export function isOutsidePointerEvent(
  event: PointerEvent,
  isInside: (path: EventTarget[]) => boolean,
): boolean {
  const target = event.target as Node | null
  if (!target || !target.isConnected) return false
  return !isInside(event.composedPath())
}
