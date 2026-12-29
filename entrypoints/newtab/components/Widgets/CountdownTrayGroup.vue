<script setup lang="ts">
import type { ComponentPublicInstance } from 'vue'

import { useTranslation } from 'i18next-vue'
import ArrowDropDownRound from '~icons/ic/round-arrow-drop-down'
import EventRound from '~icons/ic/round-event'

import { formatCountdownCompactDays, useWidgetsStore } from './composables/useWidgetsState'
import CountdownTrayRow from './CountdownTrayRow.vue'

const props = withDefaults(
  defineProps<{
    closing?: boolean
    draggable?: boolean
    scrollableList?: boolean
    expanded: boolean
    setHandle?: (el: Element | ComponentPublicInstance | null) => void
  }>(),
  { closing: false, draggable: false, scrollableList: false },
)

const emit = defineEmits<{
  dragStart: [event: PointerEvent]
  expand: []
  expandItem: [id: string]
  toggleExpanded: []
}>()

const { t } = useTranslation()
const store = useWidgetsStore()

const primaryItem = computed(() => store.heroCountdown)
const visibleItems = computed(() => store.trayCountdowns)
const totalCount = computed(() => store.orderedCountdowns.length)
const countLabel = computed(() =>
  visibleItems.value.length < totalCount.value
    ? `${visibleItems.value.length}/${totalCount.value}`
    : String(totalCount.value),
)

function bindHandle(el: Element | ComponentPublicInstance | null) {
  props.setHandle?.(el)
}

function handleHeadPointerDown(event: PointerEvent) {
  if (!props.draggable) return
  emit('dragStart', event)
}

function handleHeadClick(event: MouseEvent) {
  // 桌面拖拽模式由 pointerup 判定点击展开；键盘 Enter/Space (detail === 0) 直接展开
  if (props.draggable && event.detail !== 0) return
  emit('expand')
}
</script>

<template>
  <div class="lemon-countdown-tray noselect">
    <div
      :ref="bindHandle"
      class="lemon-countdown-tray-head"
      :class="{ 'lemon-countdown-tray-head--expanded': expanded }"
    >
      <button
        type="button"
        class="lemon-countdown-tray-head__main"
        :aria-label="t('builtinApps.countdown')"
        @pointerdown="handleHeadPointerDown"
        @click="handleHeadClick"
      >
        <el-icon class="lemon-widget-pill-icon"><event-round /></el-icon>
        <span class="lemon-countdown-tray-head__swap">
          <span
            class="lemon-countdown-tray-head__layer lemon-countdown-tray-head__summary"
            :class="{ 'is-visible': !expanded && Boolean(primaryItem) }"
            :aria-hidden="expanded || !primaryItem || undefined"
          >
            <span v-if="primaryItem" class="lemon-widget-pill-text">
              <span class="lemon-widget-pill-title">{{ primaryItem.title }}</span>
              <span class="lemon-widget-pill-sub">{{ primaryItem.info.targetDateIso }}</span>
            </span>
            <span
              v-if="primaryItem"
              class="lemon-widget-pill-days"
              :style="{ '--cd-accent': primaryItem.color }"
            >
              {{ formatCountdownCompactDays(primaryItem.info, t) }}
            </span>
          </span>
          <span
            class="lemon-countdown-tray-head__layer lemon-countdown-tray-head__heading"
            :class="{ 'is-visible': expanded || !primaryItem }"
            :aria-hidden="(!expanded && Boolean(primaryItem)) || undefined"
          >
            <span class="lemon-countdown-tray-head__title">{{ t('builtinApps.countdown') }}</span>
            <span class="lemon-widget-badge">{{ countLabel }}</span>
          </span>
        </span>
      </button>

      <button
        type="button"
        class="lemon-widget-pill-action lemon-countdown-tray-toggle"
        :aria-expanded="expanded"
        :aria-label="
          expanded
            ? t('widgets.countdown.collapseTrayList')
            : t('widgets.countdown.expandTrayList')
        "
        :title="
          expanded
            ? t('widgets.countdown.collapseTrayList')
            : t('widgets.countdown.expandTrayList')
        "
        @pointerdown.stop
        @click.stop="emit('toggleExpanded')"
      >
        <el-icon
          :size="18"
          class="lemon-countdown-tray-toggle__icon"
          :class="{ 'lemon-countdown-tray-toggle__icon--expanded': expanded }"
        >
          <arrow-drop-down-round />
        </el-icon>
      </button>
    </div>

    <div
      class="lemon-countdown-tray-collapse"
      :class="{ 'lemon-countdown-tray-collapse--expanded': expanded }"
      :inert="!expanded || undefined"
      @pointerdown.stop
    >
      <div
        class="lemon-countdown-tray-collapse__inner"
        :class="{ 'lemon-countdown-tray-collapse__inner--scrollable': scrollableList && expanded }"
      >
        <div class="lemon-countdown-tray-list">
          <countdown-tray-row
            v-for="(item, idx) in visibleItems"
            :key="item.id"
            :item="item"
            :index="idx"
            :disabled="!expanded || closing || visibleItems.length <= 1"
            @expand="emit('expandItem', $event)"
          />
        </div>
      </div>
    </div>
  </div>
</template>
