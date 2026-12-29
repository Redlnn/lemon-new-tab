import { useSettingsStore } from '@/shared/settings'

import { useVisualWindowSize } from '@newtab/composables/useVisualWindowSize'
import { prefersReducedMotion } from '@newtab/shared/motion'
import { isOnlyTouchDevice } from '@newtab/shared/touch'
import { stableViewportHeight } from '@newtab/shared/viewport'

/**
 * 列优先网格求解
 * @param n     当前页需要的格子数
 * @param cMax  最大列
 * @param rMax  最大行
 */
export function solveGridColumnFirst(n: number, cMax: number, rMax: number) {
  if (n <= 0) return { cols: 1, rows: 1 }

  const cols = Math.min(cMax, n)
  const rows = Math.min(rMax, Math.ceil(n / cols))
  return { cols, rows }
}

export function usePagedGridLayout() {
  const settings = useSettingsStore()
  const { width: windowWidth } = useVisualWindowSize()

  // 单个项目实际渲染宽度：隐藏标题时仅占图标宽度，显示标题时加上标题扩展宽度
  const getItemWidth = () =>
    settings.quickLinks.title.show
      ? settings.quickLinks.iconSize + Math.max(0, settings.quickLinks.title.extraWidth)
      : settings.quickLinks.iconSize

  // 计算在当前窗口宽度下可容纳的最大列数
  const computeFitColumns = () => {
    const isScrollContainer =
      settings.quickLinks.useScroll ||
      (settings.quickLinks.grouping &&
        settings.quickLinks.folderView &&
        !settings.quickLinks.paging)
    const containerWidth = isScrollContainer
      ? Math.min(1000, windowWidth.value * 0.9)
      : windowWidth.value * 0.85
    const marginH = settings.quickLinks.spacing.itemGapX
    const unitWidth = getItemWidth() + marginH
    // 视口/滚动容器与页内网格的水平内边距总计 40px（20px + 20px）
    let extra = 40
    if (!isScrollContainer && !isOnlyTouchDevice.value && settings.quickLinks.paging) {
      // 桌面端左右翻页按钮（2 × 32px）与间距（2 × 10px）
      extra += 84
    }

    // 假设有 n 列，则总宽度为 n * unitWidth - marginH + extra
    // 其中 - marginH 是因为最后一列不需要右侧间距
    // 要求这个总宽度小于等于 containerWidth：
    // n * unitWidth - marginH + extra <= containerWidth
    const raw = Math.floor((containerWidth + marginH - extra) / unitWidth)
    return Math.max(1, Math.min(settings.quickLinks.layout.columns, raw))
  }

  // 最大列数
  const maxFitCols = computed(computeFitColumns)

  // 纯最大行数
  const maxFitRows = computed(() =>
    stableViewportHeight.value < 450 ? 1 : settings.quickLinks.layout.rows,
  )

  return { maxFitCols, maxFitRows }
}

export function useDockLayout() {
  const settings = useSettingsStore()
  const { width: windowWidth } = useVisualWindowSize()

  // 计算在当前窗口宽度下可容纳的最大列数
  const computeFitColumns = () => {
    const { iconSize, gap } = settings.dock
    // .dock 最大宽 93%、左右内边距共 10px，固定包含 1 个启动台或添加按钮及分隔线；桌面端开启缩放时预留悬停放大余量
    const containerWidth = windowWidth.value * 0.93
    const hoverHeadroom =
      settings.perf.dockScale && !prefersReducedMotion.value && !isOnlyTouchDevice.value
        ? Math.round(iconSize * 1.2)
        : 0
    const fixedChrome =
      10 +
      iconSize +
      gap +
      (settings.dock.launchpad.enabled ? gap + 1 : gap * 2 + 2) +
      hoverHeadroom
    const unitWidth = iconSize + gap
    const raw = Math.floor((containerWidth - fixedChrome + gap) / unitWidth)
    const fitCols = Math.max(1, raw)
    return settings.dock.limitCount ? Math.min(settings.dock.maxCount, fitCols) : fitCols
  }

  return { maxFitCols: computed(computeFitColumns) }
}
