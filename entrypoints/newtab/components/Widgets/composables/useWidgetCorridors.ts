import { useWindowSize } from '@vueuse/core'
import type { InjectionKey } from 'vue'

import { useSettingsStore } from '@/shared/settings'
import { WIDGET_IDS, type WidgetAnchor, type WidgetId, type WidgetLayoutState } from '@/shared/widgets'

export interface WidgetDimensions {
  expandedW: number
  expandedH: number
  pillW: number
  pillH: number
}

export const WIDGET_DIMENSIONS: Record<WidgetId, WidgetDimensions> = {
  todo: { expandedW: 280, expandedH: 312, pillW: 128, pillH: 40 },
  pomodoro: { expandedW: 256, expandedH: 284, pillW: 146, pillH: 40 },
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
  const surfaceClasses = computed(() => {
    const perf = settings.perf.quickLinks
    const tran = perf.transparent && perf.transparency > 0
    const blur = perf.blur && tran
    return {
      'lemon-widget-surface--tran': tran,
      'lemon-widget-surface--blur': blur,
    }
  })
  const popoverSurfaceClasses = computed(() => {
    const perf = settings.perf.quickLinks
    const tran = perf.transparent && perf.transparency > 0
    const blur = perf.blur && tran
    return {
      'lemon-widget-surface--popover-tran': tran,
      'lemon-widget-surface--blur': blur,
    }
  })
  return { surfaceClasses, popoverSurfaceClasses }
}

export function useWidgetCorridors(layout: Ref<WidgetLayoutState>) {
  const settings = useSettingsStore()
  const { width: viewportWidth, height: viewportHeight } = useWindowSize()
  const measuredCenterWidth = ref(520)

  const refreshCenterMeasure = () => {
    measuredCenterWidth.value = measureCenterWidth(
      viewportWidth.value,
      settings.search.expandWidth,
    )
  }

  let resizeObserver: ResizeObserver | null = null

  const observeCenterTargets = () => {
    if (!resizeObserver || typeof document === 'undefined') return
    resizeObserver.disconnect()
    for (const selector of [...CENTER_SELECTORS, '.app__content']) {
      const el = document.querySelector(selector)
      if (el) resizeObserver.observe(el)
    }
  }

  onMounted(() => {
    refreshCenterMeasure()
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        refreshCenterMeasure()
      })
      observeCenterTargets()
    }
  })

  onBeforeUnmount(() => {
    resizeObserver?.disconnect()
    resizeObserver = null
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
      void nextTick(() => {
        observeCenterTargets()
        refreshCenterMeasure()
      })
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

    const minPillWidth = Math.max(WIDGET_DIMENSIONS.todo.pillW, WIDGET_DIMENSIONS.pomodoro.pillW)
    const isCompactActionMode = W < 768 || leftWidth < minPillWidth || rightWidth < minPillWidth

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

    return {
      viewportWidth: W,
      viewportHeight: H,
      effectiveActionPos: actionPos,
      isCompactActionMode,
      corridors: {
        left: {
          left: leftEdge,
          right: leftRight,
          width: leftWidth,
          ...buildVerticalBounds('left'),
        },
        right: {
          left: rightLeft,
          right: rightEdge,
          width: rightWidth,
          ...buildVerticalBounds('right'),
        },
      },
    }
  })

  function computeSingleRect(
    id: WidgetId,
    geom: WidgetLayoutGeometry,
    override?: { anchor: WidgetAnchor; offsetX: number; offsetY: number },
  ): ResolvedWidgetRect {
    const placement = layout.value[id]
    const anchor = override?.anchor ?? placement.anchor
    const offsetX = override?.offsetX ?? placement.offsetX
    const offsetY = override?.offsetY ?? placement.offsetY
    const side: 'left' | 'right' = anchor.endsWith('left') ? 'left' : 'right'
    const corr = geom.corridors[side]
    const dims = WIDGET_DIMENSIONS[id]
    const canFitExpanded = corr.width >= dims.expandedW && corr.height >= dims.expandedH
    const autoCollapsed = !canFitExpanded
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
    const geom = geometry.value
    if (geom.isCompactActionMode) return {}

    const pinned = WIDGET_IDS.filter((id) => layout.value[id].pinned)
    const rects: Partial<Record<WidgetId, ResolvedWidgetRect>> = {}
    for (const id of pinned) {
      rects[id] = computeSingleRect(id, geom)
    }

    // 两个小部件落在同一侧走廊时自动纵向错开，绝不互压
    if (rects.todo && rects.pomodoro && rects.todo.side === rects.pomodoro.side) {
      const a = rects.todo
      const b = rects.pomodoro
      const corr = geom.corridors[a.side]
      const horizOverlap = a.left < b.left + b.width + 4 && b.left < a.left + a.width + 4
      const vertOverlap = a.top < b.top + b.height + STACK_GAP && b.top < a.top + a.height + STACK_GAP

      if (horizOverlap && vertOverlap) {
        const [first, second] = a.top <= b.top ? [a, b] : [b, a]
        const collapseRect = (target: ResolvedWidgetRect) => {
          const pill = WIDGET_DIMENSIONS[target.id]
          target.collapsed = true
          target.autoCollapsed = true
          target.width = pill.pillW
          target.height = pill.pillH
          target.left = Math.min(
            Math.max(target.left, corr.left),
            Math.max(corr.left, corr.right - target.width),
          )
        }

        const nextTop = first.top + first.height + STACK_GAP
        if (nextTop + second.height <= corr.bottom) {
          second.top = Math.round(nextTop)
        } else if (second.top - first.height - STACK_GAP >= corr.top) {
          first.top = Math.round(second.top - first.height - STACK_GAP)
        } else if (first.height + STACK_GAP + second.height <= corr.height) {
          first.top = Math.round(corr.top)
          second.top = Math.round(corr.top + first.height + STACK_GAP)
        } else {
          collapseRect(second)
          if (first.height + STACK_GAP + second.height <= corr.height) {
            if (first.top + first.height + STACK_GAP + second.height <= corr.bottom) {
              second.top = Math.round(first.top + first.height + STACK_GAP)
            } else {
              first.top = Math.round(corr.top)
              second.top = Math.round(corr.top + first.height + STACK_GAP)
            }
          } else {
            collapseRect(first)
            first.top = Math.round(corr.top)
            second.top = Math.round(
              Math.min(corr.top + first.height + STACK_GAP, Math.max(corr.top, corr.bottom - second.height)),
            )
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
