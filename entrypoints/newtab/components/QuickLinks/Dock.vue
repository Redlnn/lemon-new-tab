<script setup lang="ts">
import './folderPopover.scss'
import { OnLongPress } from '@vueuse/components'
import '@newtab/styles/quick-links.scss'

import { useDebounceFn, useRafFn, useResizeObserver, useTimeoutFn } from '@vueuse/core'

import { useTranslation } from 'i18next-vue'
import Apps24Regular from '~icons/fluent/apps-24-regular'
import AddRound from '~icons/ic/round-add'

import type { BuiltInAppId } from '@/shared/builtinApps'
import { DEFAULT_QUICK_LINK_GROUP_ID, useQuickLinksStore } from '@/shared/quickLinks'
import { useEffectiveSettings, useSettingsStore } from '@/shared/settings'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import { useDragClickGuard } from '@newtab/composables/useDragClickGuard'
import { useFocusState } from '@newtab/composables/useFocus'
import usePerfClasses from '@newtab/composables/usePerfClasses'
import { useVisualWindowSize } from '@newtab/composables/useVisualWindowSize'
import { defineTrackedAsyncComponent } from '@newtab/shared/asyncProgress'
import { showMessage } from '@newtab/shared/feedback'
import { tryHandleBrowserInternalLinkClick } from '@newtab/shared/linkNavigation'
import { prefersReducedMotion } from '@newtab/shared/motion'
import { isTouchEvent } from '@newtab/shared/touch'
import { stableViewportHeight } from '@newtab/shared/viewport'

import DockGroupFolder from './components/DockGroupFolder.vue'
import FaviconImage from './components/FaviconImage.vue'
import QuickLinkContextMenu from './components/QuickLinkContextMenu.vue'
import QuickLinkGroupContextMenu from './components/QuickLinkGroupContextMenu.vue'
import { filterDisplayedQuickLinks } from './composables/quickLinkDisplayItems'
import type { CtxQuickLinkItem } from './composables/useQuickLinkContextMenu'
import { useQuickLinkGroupActions } from './composables/useQuickLinkGroupActions'
import { useDockLayout } from './composables/useQuickLinksLayout'
import { mergeTopSites } from './composables/useTopSitesMerge'
import { handleQuickLinkAuxClick, tryOpenBuiltInApp } from './utils/quickLink'
import { rawTopSites } from './utils/topSites'

const Launchpad = defineTrackedAsyncComponent(() => import('./Launchpad.vue'))

const props = defineProps<{
  ready: boolean
}>()

const { t } = useTranslation()
const focusStore = useFocusState()
const dialogs = useAppDialogs()
const settings = useSettingsStore()
const effective = useEffectiveSettings()
const quickLinksStore = useQuickLinksStore()

function openDockItem(event: MouseEvent, item: { url: string; appId?: BuiltInAppId }) {
  if (tryOpenBuiltInApp(event, item, dialogs.open)) return
  tryHandleBrowserInternalLinkClick(event, item.url, {
    openInNewTab: settings.dock.openInNewTab,
  })
}

function handleDockItemAuxClick(event: MouseEvent, item: { url: string; appId?: BuiltInAppId }) {
  handleQuickLinkAuxClick(event, item, {
    disabled: isSuppressed(),
  })
}

const perf = usePerfClasses(() => settings.perf.quickLinks)

const popperClass = perf('context-menu-popper', { extra: 'context-menu-popper--quick-links' })

const dockClass = perf('dock', { withoutPrefix: true })
const tooltipClass = perf('dock-tooltip')
const dockTooltipClass = computed(() => `noselect ${tooltipClass.value}`)
const dockTooltipProps = computed(() => ({
  placement: 'top' as const,
  effect: 'light' as const,
  hideAfter: 0,
  showArrow: false,
  enterable: false,
  disabled: isUsingTouch.value,
  transition: 'none',
  popperClass: dockTooltipClass.value,
}))

const { maxFitCols } = useDockLayout()

const refreshDebounced = useDebounceFn(refresh, 100)
onScopeDispose(() => refreshDebounced.cancel())
const dockGroupId = computed(() =>
  settings.dock.groupId === '' || quickLinksStore.getGroup(settings.dock.groupId)
    ? settings.dock.groupId
    : DEFAULT_QUICK_LINK_GROUP_ID,
)
const quickLinks = computed(() =>
  settings.quickLinks.grouping
    ? (quickLinksStore.getGroup(dockGroupId.value)?.items ?? []).slice()
    : quickLinksStore.items.slice(),
)
const folderGroups = computed(() =>
  settings.quickLinks.grouping && (settings.dock.showOtherGroups || dockGroupId.value === '')
    ? quickLinksStore.groups.filter((group) => group.id !== dockGroupId.value)
    : [],
)

async function refresh() {
  await refreshDockScaleLayout()
}

const folderCount = computed(() =>
  settings.quickLinks.grouping && (settings.dock.showOtherGroups || dockGroupId.value === '')
    ? Math.min(settings.dock.folderCount, maxFitCols.value)
    : 0,
)
const folderSlotCount = computed(() => Math.min(folderCount.value, folderGroups.value.length))
const folderScrollable = computed(
  () => settings.dock.folderScroll && folderGroups.value.length > folderSlotCount.value,
)
// 开启横向滑动后保留全部文件夹，可见槽位数仍由 folderCount 限制
const visibleFolderGroups = computed(() =>
  settings.dock.folderScroll
    ? folderGroups.value
    : folderGroups.value.slice(0, folderSlotCount.value),
)
// 达到槽位上限时只展示文件夹，即使分组不足也不补链接。
const linkSlots = computed(() =>
  folderCount.value === maxFitCols.value ? 0 : maxFitCols.value - folderSlotCount.value,
)
const displayedQuickLinks = computed(() =>
  filterDisplayedQuickLinks(
    quickLinks.value,
    settings.quickLinks.grouping || effective.dockShowCustomLinks.value,
  ),
)
const visibleQuickLinksData = computed(() => displayedQuickLinks.value.slice(0, linkSlots.value))
const visibleTopSites = computed(() => {
  const limit = linkSlots.value - visibleQuickLinksData.value.length
  if (!effective.dockTopSites.value || limit <= 0) return []
  return mergeTopSites(rawTopSites.value, {
    quickLinks:
      settings.quickLinks.grouping && (settings.dock.showOtherGroups || dockGroupId.value === '')
        ? quickLinksStore.items
        : displayedQuickLinks.value,
    limit,
  })
})

watch([visibleQuickLinksData, visibleFolderGroups, visibleTopSites], refreshDebounced)

watch(
  [folderScrollable, visibleFolderGroups],
  async () => {
    await nextTick()
    updateFoldersScrollState()
  },
  { flush: 'post' },
)

// 屏幕尺寸变化时刷新缩放测量
// useResizeObserver 会在开始观察时立即触发一次，因此不需要额外的 onMounted 刷新调用
useResizeObserver(document.documentElement, () => {
  refreshDebounced()
})

watch(
  () => [
    settings.dock.iconSize,
    settings.dock.gap,
    settings.dock.limitCount,
    settings.dock.maxCount,
  ],
  refreshDebounced,
)

const isHideDock = computed(() => {
  if (!props.ready) return '0'
  if (!focusStore.isFocused) return '1'
  return settings.dock.showOnSearchFocus ? '1' : '0'
})

// ---- Dock 缩放逻辑（正弦波曲线，直接操作 DOM CSS 变量，不走响应式）----
const { width: windowWidth } = useVisualWindowSize()

const CURVE_RANGE = computed(() => {
  if (windowWidth.value <= 600) return 130
  else if (windowWidth.value <= 800) return 150
  else if (windowWidth.value <= 1000) return 180
  else return 200
})
const TRANSITION_DURATION_MS = 100
const TRANSITION_DURATION = `${TRANSITION_DURATION_MS}ms`
const POSITION_ANIMATION_DURATION_MS = 300
const MIN_SCALE = 1
const MAX_SCALE = computed(() => {
  if (windowWidth.value <= 600) return 1.3
  else if (windowWidth.value <= 800) return 1.4
  else if (windowWidth.value <= 1000) return 1.5
  else return 1.6
})

const dockRef = ref<HTMLElement | null>(null)
const foldersRef = ref<HTMLElement | null>(null)
const foldersCanScrollLeft = ref(false)
const foldersCanScrollRight = ref(false)
const showLaunchpad = dialogs.launchpadVisible
const launchpadOverlayVisible = ref(false)
onBeforeUnmount(() => {
  showLaunchpad.value = false
  launchpadOverlayVisible.value = false
})
const launchpadLoaded = ref(false)
const inlineDock = computed(() => settings.dock.replaceQuickLinks && !showLaunchpad.value)
const replacementMarginTop = computed(() =>
  stableViewportHeight.value > 500 ? `${settings.quickLinks.marginTop}px` : undefined,
)
let positionAnimation: Animation | undefined

const dockScaleEnabled = computed(() => settings.perf.dockScale && !prefersReducedMotion.value)

useResizeObserver(foldersRef, updateFoldersScrollState)

// 保留原位置的占位，通过前后坐标差让 Dock 平滑往返，快速切换时从当前位置继续。
watch(inlineDock, async (_inline, _previous, onCleanup) => {
  const dock = dockRef.value
  if (!dock) return
  if (prefersReducedMotion.value) {
    positionAnimation?.cancel()
    return
  }
  let active = true
  onCleanup(() => {
    active = false
    dock.style.removeProperty('transition')
  })
  const before = dock.getBoundingClientRect()
  positionAnimation?.cancel()
  dock.style.transition = 'none'
  await nextTick()
  if (!active) return
  const after = dock.getBoundingClientRect()
  dock.style.removeProperty('transition')
  positionAnimation = dock.animate(
    [{ translate: `${before.x - after.x}px ${before.y - after.y}px` }, { translate: '0 0' }],
    { duration: POSITION_ANIMATION_DURATION_MS, easing: 'ease' },
  )
})
onBeforeUnmount(() => positionAnimation?.cancel())

// 布局测量时按 DOM 顺序收集，避免子组件更新时函数 ref 重复追加或保留旧节点。
let scalableEls: HTMLElement[] = []
// 缓存元素在 scale=1 时的中心点 X 坐标，避免放大后位置偏移导致波形变形
let naturalCenters: number[] = []
let foldersScrollLeft = 0
let dockPointerX: number | null = null
let scaleLayoutPending = false

function cacheNaturalCenters(): void {
  scalableEls = Array.from(
    dockRef.value?.querySelectorAll<HTMLElement>(
      ':scope > .dock-item, :scope > .dock-gap, :scope > .dock-folders > .dock-item, :scope > .dock-folders > .dock-gap',
    ) ?? [],
  )
  naturalCenters = scalableEls.map((el) => {
    const { left, width } = el.getBoundingClientRect()
    return left + width / 2
  })
  foldersScrollLeft = foldersRef.value?.scrollLeft ?? 0
}

function scaleCurve(curveCentreX: number, itemCentreX: number): number {
  const range = CURVE_RANGE.value
  const beginX = curveCentreX - range / 2
  const endX = curveCentreX + range / 2
  if (itemCentreX < beginX || itemCentreX > endX) return MIN_SCALE
  const amplitude = MAX_SCALE.value - MIN_SCALE
  const angle = ((itemCentreX - beginX) / range) * Math.PI
  return Math.sin(angle) * amplitude + MIN_SCALE
}

function updateScales(clientX: number | null): void {
  const els = scalableEls
  for (let i = 0; i < els.length; i++) {
    const el = els[i]!
    // 优先使用缓存的自然中心点，保证波形形状不随元素大小变化
    let center = naturalCenters[i]
    if (center === undefined) {
      const { left, width } = el.getBoundingClientRect()
      center = left + width / 2
    }
    const scale = clientX === null ? MIN_SCALE : scaleCurve(clientX, center)
    el.style.setProperty('--scale', String(scale))
  }
}

function measureDockScaleLayout() {
  // 弹层退场前保留当前布局，避免重新测量改变其锚点。
  if (openFolderIds.size) {
    scaleLayoutPending = true
    return
  }
  scaleLayoutPending = false
  applyTransition('0s')
  updateScales(null)
  cacheNaturalCenters()
  updateScales(dockScaleEnabled.value && !isUsingTouch.value ? dockPointerX : null)
}

const { resume: measureDockNextFrame } = useRafFn(measureDockScaleLayout, {
  immediate: false,
  once: true,
})
const { start: measureDockAfterTransition } = useTimeoutFn(
  measureDockScaleLayout,
  POSITION_ANIMATION_DURATION_MS + 20,
  {
    immediate: false,
  },
)

async function refreshDockScaleLayout() {
  await nextTick()
  if (!dockRef.value) return
  measureDockNextFrame()
  measureDockAfterTransition()
}

watch(
  () => props.ready,
  (ready) => {
    if (ready) void refreshDockScaleLayout()
  },
  { flush: 'post' },
)

const { start: finishScaleTransition } = useTimeoutFn(
  () => applyTransition('0s'),
  TRANSITION_DURATION_MS + 20,
  {
    immediate: false,
  },
)

// 追踪当前交互是否来自触屏，用于混合设备（鼠标+触屏）的判断
const isUsingTouch = ref(false)
// 弹层打开到退场结束期间冻结当前缩放，保持图标和弹层锚点稳定。
const openFolderIds = new Set<string>()

function onFolderShow(groupId: string) {
  openFolderIds.add(groupId)
}

function onFolderHide(groupId: string) {
  if (!openFolderIds.delete(groupId) || openFolderIds.size) return
  if (scaleLayoutPending) measureDockScaleLayout()
  applyTransition(TRANSITION_DURATION)
  updateScales(dockScaleEnabled.value && !isUsingTouch.value ? dockPointerX : null)
  finishScaleTransition()
}

function onPointerEnter(e: PointerEvent): void {
  isUsingTouch.value = e.pointerType !== 'mouse'
}

function applyTransition(duration: string): void {
  dockRef.value?.style.setProperty('--td', duration)
}

function onMouseEnter(e: MouseEvent): void {
  dockPointerX = e.clientX
  if (!dockScaleEnabled.value || isUsingTouch.value || openFolderIds.size) return

  applyTransition(TRANSITION_DURATION)
  finishScaleTransition()
  cacheNaturalCenters() // 在缩放发生前缓存自然位置
  updateScales(e.clientX)
}

function onMouseMove(e: MouseEvent): void {
  dockPointerX = e.clientX
  if (!dockScaleEnabled.value || isUsingTouch.value || openFolderIds.size) return

  updateScales(e.clientX)
}

function onMouseLeave(): void {
  dockPointerX = null
  if (!dockScaleEnabled.value || isUsingTouch.value || openFolderIds.size) return

  applyTransition(TRANSITION_DURATION)
  updateScales(null)
  finishScaleTransition()
}

function updateFoldersScrollState(): void {
  const el = foldersRef.value
  if (!el || !folderScrollable.value) {
    foldersCanScrollLeft.value = false
    foldersCanScrollRight.value = false
    return
  }
  foldersCanScrollLeft.value = el.scrollLeft > 0.5
  foldersCanScrollRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 0.5
}

function onFoldersWheel(event: WheelEvent): void {
  const el = foldersRef.value
  if (!el || !folderScrollable.value) return
  if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? el.clientWidth : 1
  const before = el.scrollLeft
  el.scrollLeft += event.deltaY * unit
  if (el.scrollLeft !== before) event.preventDefault()
}

function onFoldersScroll(): void {
  const el = foldersRef.value
  if (!el) return
  updateFoldersScrollState()
  const { scrollLeft } = el
  const delta = scrollLeft - foldersScrollLeft
  foldersScrollLeft = scrollLeft
  if (!delta) return
  for (let i = 0; i < scalableEls.length; i++) {
    const target = scalableEls[i]!
    if (el.contains(target)) naturalCenters[i]! -= delta
  }
  if (!openFolderIds.size && dockScaleEnabled.value && !isUsingTouch.value) {
    updateScales(dockPointerX)
  }
}

watch(dockScaleEnabled, (enabled) => {
  if (!enabled) {
    applyTransition('0s')
    updateScales(null)
  }
})

// ---- 右键上下文菜单 ----
const folderMenu = useTemplateRef<InstanceType<typeof QuickLinkGroupContextMenu>>('folderMenu')
const ctxMenuRef = useTemplateRef<InstanceType<typeof QuickLinkContextMenu>>('ctxMenuRef')

const { handleClickCapture, suppressUntilPointerUp, isSuppressed } = useDragClickGuard()

function openDockItemMenu(
  event: MouseEvent | TouchEvent | PointerEvent,
  item: { url: string; title?: string },
  isPinned: boolean,
  originalIndex: number,
  groupId = dockGroupId.value,
): void {
  ctxMenuRef.value?.open(event, {
    url: item.url,
    title: item.title || '',
    isPinned,
    originalIndex,
    groupId: isPinned && settings.quickLinks.grouping ? groupId : undefined,
  })
}

function handleDockContextMenu(
  event: MouseEvent,
  item: { url: string; title?: string },
  isPinned: boolean,
  originalIndex: number,
): void {
  if (isSuppressed()) return
  openDockItemMenu(event, item, isPinned, originalIndex)
}

function onItemLongPress(
  event: PointerEvent,
  item: { url: string; title?: string },
  isPinned: boolean,
  originalIndex: number,
): void {
  if (isTouchEvent(event)) {
    suppressUntilPointerUp()
    openDockItemMenu(event, item, isPinned, originalIndex)
  }
}

const { pinToGroup, moveToGroup, moveGroupByOffset, confirmDeleteGroup } = useQuickLinkGroupActions(
  {
    refresh: refreshDebounced,
  },
)

function getDockQuickLinkCount(groupId = dockGroupId.value) {
  if (!settings.quickLinks.grouping) return quickLinksStore.items.length
  return quickLinksStore.getGroupItemCount(groupId)
}

function canMoveDockQuickLinkLeft(item: CtxQuickLinkItem) {
  return item.isPinned && item.originalIndex > 0
}

function canMoveDockQuickLinkRight(item: CtxQuickLinkItem) {
  return item.isPinned && item.originalIndex < getDockQuickLinkCount(item.groupId) - 1
}

async function moveDockQuickLink(item: CtxQuickLinkItem, direction: -1 | 1) {
  if (!item.isPinned || !item.id) return
  const target = quickLinksStore.findQuickLinkTargetById(item.id)
  if (target === null) return
  if (typeof target !== 'number' && target.groupId !== item.groupId) return
  const fromIndex = typeof target === 'number' ? target : target.index
  const toIndex = fromIndex + direction
  if (toIndex < 0 || toIndex >= getDockQuickLinkCount(item.groupId)) return
  try {
    const changed =
      typeof target !== 'number'
        ? await quickLinksStore.moveQuickLink({
            fromGroupId: target.groupId,
            fromIndex,
            toGroupId: target.groupId,
            toIndex,
          })
        : await quickLinksStore.moveFlatQuickLink({
            fromIndex,
            toIndex,
          })
    if (changed) await refreshDebounced()
  } catch (error) {
    console.error('[dock] Failed to move quick link:', error)
    void showMessage.error(t('quickLinks.moveError'))
    await refreshDebounced()
  } finally {
    await refreshDockScaleLayout()
  }
}

function openAddQuickLink(groupId = dockGroupId.value, fromFolder = false) {
  dialogs.open('quickLink', {
    mode: 'add',
    groupId: settings.quickLinks.grouping ? groupId : undefined,
    fromFolder,
  })
}

function toggleLaunchpad() {
  launchpadLoaded.value = true
  showLaunchpad.value = !showLaunchpad.value
}

function moveFolder(group: (typeof folderGroups.value)[number], direction: number) {
  return moveGroupByOffset(group.id, direction, folderGroups.value)
}
defineExpose({ refresh, toggleLaunchpad })
</script>

<template>
  <div
    v-if="settings.dock.replaceQuickLinks && showLaunchpad"
    aria-hidden="true"
    :style="{ height: `${settings.dock.iconSize + 10}px`, marginTop: replacementMarginTop }"
  />
  <Transition appear name="dock" :css="settings.perf.dockEnterAnim && !prefersReducedMotion">
    <div
      v-if="ready"
      ref="dockRef"
      class="dock noselect"
      :class="[
        dockClass,
        {
          'dock--replace-quick-links': inlineDock,
          'dock--launchpad-open': showLaunchpad || launchpadOverlayVisible,
          'dock--scale': dockScaleEnabled,
        },
      ]"
      :style="{
        '--dock-opacity': isHideDock,
        pointerEvents: isHideDock === '0' ? 'none' : 'auto',
        '--item-size': settings.dock.iconSize + 'px',
        '--item-ratio': settings.dock.iconRatio * 100 + '%',
        '--dock-icon-inset': (settings.dock.iconSize * (1 - settings.dock.iconRatio)) / 2 + 'px',
        '--dock-radius': settings.dock.borderRadius + 'px',
        '--gap-size': settings.dock.gap + 'px',
        marginTop: inlineDock ? replacementMarginTop : undefined,
      }"
      @pointerenter="onPointerEnter"
      @mouseenter="onMouseEnter"
      @mousemove="onMouseMove"
      @mouseleave="onMouseLeave"
      @contextmenu.stop.prevent
      @dragstart.prevent
    >
      <!-- 启动台固定入口 -->
      <template v-if="settings.dock.launchpad.enabled">
        <el-tooltip v-bind="dockTooltipProps" :content="t('dock.launchpad.title')">
          <div
            role="button"
            tabindex="0"
            class="dock-item"
            :aria-label="t('dock.launchpad.title')"
            @click="toggleLaunchpad"
            @keydown.enter.prevent="toggleLaunchpad"
            @keydown.space.prevent="toggleLaunchpad"
          >
            <apps24-regular />
          </div>
        </el-tooltip>
        <div
          v-if="visibleQuickLinksData.length > 0 || visibleFolderGroups.length > 0"
          class="dock-gap"
        ></div>
      </template>
      <template v-for="(item, idx) in visibleQuickLinksData" :key="item.id ?? item.url">
        <el-tooltip v-bind="dockTooltipProps" :content="item.title">
          <OnLongPress
            as="a"
            class="dock-item"
            draggable="false"
            :href="item.url"
            :aria-label="item.title"
            :target="settings.dock.openInNewTab ? '_blank' : '_self'"
            :rel="settings.dock.openInNewTab ? 'noopener noreferrer' : undefined"
            @click.capture="handleClickCapture"
            @contextmenu.stop.prevent="
              handleDockContextMenu($event, item, true, quickLinks.indexOf(item))
            "
            @click="openDockItem($event, item)"
            @auxclick="handleDockItemAuxClick($event, item)"
            @trigger="onItemLongPress($event, item, true, quickLinks.indexOf(item))"
          >
            <favicon-image
              :url="item.url"
              :favicon="item.favicon"
              :icon="item.icon"
              :title="item.title"
            />
          </OnLongPress>
        </el-tooltip>
        <div v-if="idx !== visibleQuickLinksData.length - 1" class="dock-gap"></div>
      </template>
      <template v-if="visibleQuickLinksData.length && visibleFolderGroups.length">
        <div class="dock-gap"></div>
        <div class="dock-separator"></div>
        <div class="dock-gap"></div>
      </template>
      <div
        v-if="visibleFolderGroups.length"
        ref="foldersRef"
        class="dock-folders"
        :class="{
          'dock-folders--scroll': folderScrollable,
          'dock-folders--fade-left': folderScrollable && foldersCanScrollLeft,
          'dock-folders--fade-right': folderScrollable && foldersCanScrollRight,
        }"
        :style="{ '--dock-folder-slots': folderSlotCount }"
        @wheel="onFoldersWheel"
        @scroll.passive="onFoldersScroll"
      >
        <template v-for="(group, idx) in visibleFolderGroups" :key="group.id">
          <dock-group-folder
            :group="group"
            @folder-menu="folderMenu?.open($event, group)"
            :popper-class="dockTooltipClass"
            @item-menu="
              (event, item, index) => openDockItemMenu(event, item, true, index, group.id)
            "
            @add="openAddQuickLink(group.id, true)"
            @show="onFolderShow(group.id)"
            @hide="onFolderHide(group.id)"
          />
          <div v-if="idx !== visibleFolderGroups.length - 1" class="dock-gap"></div>
        </template>
      </div>
      <template
        v-if="
          (settings.dock.launchpad.enabled ||
            visibleQuickLinksData.length > 0 ||
            visibleFolderGroups.length > 0) &&
          visibleTopSites.length > 0
        "
      >
        <div class="dock-gap"></div>
        <div class="dock-separator"></div>
        <div class="dock-gap"></div>
      </template>
      <template v-for="(item, j) in visibleTopSites" :key="`top-${j}`">
        <el-tooltip v-bind="dockTooltipProps" :content="item.title">
          <OnLongPress
            as="a"
            class="dock-item"
            draggable="false"
            :href="item.url"
            :aria-label="item.title"
            :target="settings.dock.openInNewTab ? '_blank' : '_self'"
            :rel="settings.dock.openInNewTab ? 'noopener noreferrer' : undefined"
            @click.capture="handleClickCapture"
            @contextmenu.stop.prevent="handleDockContextMenu($event, item, false, j)"
            @click="openDockItem($event, item)"
            @auxclick="handleDockItemAuxClick($event, item)"
            @trigger="onItemLongPress($event, item, false, j)"
          >
            <favicon-image :url="item.url" :favicon="item.favicon" :title="item.title" />
          </OnLongPress>
        </el-tooltip>
        <div v-if="j !== visibleTopSites.length - 1" class="dock-gap"></div>
      </template>
      <template v-if="!settings.dock.launchpad.enabled">
        <div class="dock-gap"></div>
        <div class="dock-separator"></div>
        <div class="dock-gap"></div>
        <div class="dock-item" @click="openAddQuickLink()">
          <add-round />
        </div>
      </template>

      <!-- 启动台覆盖层 -->
      <Launchpad
        v-if="launchpadLoaded"
        v-model="showLaunchpad"
        @overlay-visible-change="launchpadOverlayVisible = $event"
      />

      <!-- 共享右键菜单 -->
      <quick-link-group-context-menu
        ref="folderMenu"
        surface="dock"
        :groups="folderGroups"
        :popper-class="popperClass"
        @move="moveFolder"
        @delete="confirmDeleteGroup"
      />
      <quick-link-context-menu
        ref="ctxMenuRef"
        placement="top-start"
        :popper-class="popperClass"
        show-edit
        :show-move="settings.quickLinks.grouping"
        :refresh-fn="refreshDebounced"
        :on-pin="pinToGroup"
        :on-move="moveToGroup"
        show-sort-actions
        :can-move-left="canMoveDockQuickLinkLeft"
        :can-move-right="canMoveDockQuickLinkRight"
        :on-move-left="(item) => moveDockQuickLink(item, -1)"
        :on-move-right="(item) => moveDockQuickLink(item, 1)"
      />
    </div>
  </Transition>
</template>

<style lang="scss">
@use '@newtab/styles/mixins/acrylic.scss' as acrylic;

.dock {
  --dock-translate-x: -50%;
  --dock-background: var(--el-bg-color-overlay);
  --dock-item-background: var(--el-color-primary-light-9);
  --dock-padding: 5px;
  --dock-item-radius: max(0px, calc(var(--dock-radius) - var(--dock-padding)));
  --dock-icon-radius: max(0px, calc(var(--dock-item-radius) - var(--dock-icon-inset)));

  position: fixed;
  bottom: calc(20px + env(safe-area-inset-bottom, 0px));
  left: 50%;
  z-index: 2;
  display: flex;
  align-items: flex-end;
  max-width: 93%;
  height: calc(var(--item-size) + var(--dock-padding) * 2);
  padding: var(--dock-padding);
  background-color: var(--dock-background);
  border-radius: var(--dock-radius);
  box-shadow: 0 4px 6px rgb(0 0 0 / 10%);
  opacity: var(--dock-opacity, 1);
  transform: translateX(var(--dock-translate-x));
  transition:
    opacity var(--el-transition-duration-fast) ease,
    bottom var(--el-transition-duration-fast) ease,
    transform var(--el-transition-duration) ease,
    background-color var(--el-transition-duration-fast) ease;

  &--blur {
    @include acrylic.acrylic(var(--le-quick-links-backdrop-blur, 10px), 1.2, 1.1);
  }

  &--opacity {
    --dock-background: var(--le-bg-color-overlay-quick-links);
    --dock-item-background: var(--le-bg-color-overlay-quick-links-strong);
  }

  &--replace-quick-links {
    --dock-translate-x: 0%;

    position: relative;
    inset: auto;
    flex-shrink: 0;
    align-items: center;
    align-self: center;
  }

  &--launchpad-open {
    z-index: 31;
  }
}

html.colorful .dock:not(.dock--opacity) {
  --dock-background: var(--el-color-primary-light-9);
  --dock-item-background: var(--el-color-primary-light-8);
}

.dock-item {
  display: inline-flex;
  flex-shrink: 0;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: calc(var(--scale, 1) * var(--item-size));
  height: calc(var(--scale, 1) * var(--item-size));
  overflow: hidden;
  text-decoration: none;
  cursor: pointer;
  background-color: var(--dock-item-background);
  border-radius: calc(var(--scale, 1) * var(--dock-item-radius));
  transition:
    width var(--td, 0s),
    height var(--td, 0s),
    border-radius var(--td, 0s),
    background-color var(--el-transition-duration-fast) ease;

  img,
  .favicon-image__component,
  .favicon-image__auto-text {
    width: var(--item-ratio);
    height: var(--item-ratio);
    border-radius: calc(var(--scale, 1) * var(--dock-icon-radius));
    transition:
      border-radius var(--td, 0s),
      opacity 0.1s ease;
  }

  img {
    object-fit: cover;

    &.favicon-image--text-shaped {
      border-radius: 0;
    }
  }

  .favicon-image__auto-text {
    font-size: calc(var(--scale, 1) * var(--item-size) * 0.44 * var(--auto-text-scale, 1));
    transition: font-size var(--td, 0s);
  }

  svg {
    width: var(--item-ratio);
    height: var(--item-ratio);
    border-radius: 6px;
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: -2px;
  }
}

html.monet .dock-item:has(> .favicon-image__auto-text) {
  background-color: var(--le-monet-icon-bg);

  > .favicon-image__auto-text {
    width: 100%;
    height: 100%;
    font-size: calc(var(--scale, 1) * var(--item-size) * 0.46 * var(--auto-text-scale, 1));
    color: var(--le-monet-icon-fg);
  }
}

html.monet .dock--opacity .dock-item:has(> .favicon-image__auto-text) {
  background-color: color-mix(
    in oklch,
    var(--le-monet-icon-bg),
    transparent var(--le-quick-links-strong-transparency)
  );
}

.dock-gap {
  width: calc(var(--scale, 1) * var(--gap-size));
  min-width: var(--gap-size);
  height: calc(var(--scale, 1) * var(--item-size));
  margin-bottom: calc((var(--scale, 1) - 1) * var(--item-size));
  transition:
    width var(--td, 0s),
    height var(--td, 0s),
    margin-bottom var(--td, 0s);
}

.dock-separator {
  align-self: center;
  width: 1px;
  height: 60%;
  background-color: rgb(255 255 255 / 50%);
}

.dock-folders {
  display: flex;
  flex: 0 0 auto;
  align-items: flex-end;
}

.dock-folders--scroll {
  --dock-folders-width: calc(
    var(--dock-folder-slots) * (var(--item-size) + var(--gap-size)) - var(--gap-size)
  );

  max-width: var(--dock-folders-width);
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
}

.dock-folders--fade-left {
  mask-image: linear-gradient(to right, transparent 0, #000 14px);
}

.dock-folders--fade-right {
  mask-image: linear-gradient(to left, transparent 0, #000 14px);
}

.dock-folders--fade-left.dock-folders--fade-right {
  mask-image: linear-gradient(
    to right,
    transparent 0,
    #000 14px,
    #000 calc(100% - 14px),
    transparent 100%
  );
}

@media (hover: hover) {
  .dock--scale:hover .dock-folders--scroll {
    max-width: calc(var(--dock-folders-width) + var(--item-size) * 1.2);
  }
}

.dock-enter-from {
  opacity: 0;
  transform: translate(var(--dock-translate-x), 20px);
}

.dock-enter-to {
  opacity: var(--dock-opacity, 1);
  transform: translateX(var(--dock-translate-x));
}

html.reduced-motion {
  .dock,
  .dock-item,
  .dock-item img,
  .dock-item .favicon-image__component,
  .dock-item .favicon-image__auto-text,
  .dock-gap {
    transition: none;
  }
}
</style>
