<script setup lang="ts">
import { useSortable } from '@dnd-kit/vue/sortable'
import { useTranslation } from 'i18next-vue'

import { useDragClickGuard } from '@newtab/composables/useDragClickGuard'

import { formatCountdownCompactDays, type CountdownViewItem } from './composables/useWidgetsState'

const props = defineProps<{
  item: CountdownViewItem
  index: number
  disabled: boolean
}>()

const emit = defineEmits<{
  expand: [id: string]
}>()

const { t } = useTranslation()
const rowRef = ref<HTMLElement | null>(null)

const { isDragging, isDropTarget } = useSortable({
  id: computed(() => `tray-countdown:${props.item.id}`),
  index: computed(() => props.index),
  group: 'tray-countdown',
  element: rowRef,
  handle: rowRef,
  disabled: computed(() => props.disabled),
  type: 'tray-countdown',
  accept: 'tray-countdown',
  data: computed(() => ({
    kind: 'tray-countdown' as const,
    id: props.item.id,
    index: props.index,
  })),
  transition: { duration: 150, easing: 'ease' },
})

const { handleClickCapture: suppressDragClick } = useDragClickGuard(isDragging)
</script>

<template>
  <button
    ref="rowRef"
    type="button"
    class="lemon-countdown-tray-row"
    :class="{
      'lemon-countdown-tray-row--dragging': isDragging,
      'lemon-countdown-tray-row--drop-target': isDropTarget,
    }"
    :style="{ '--cd-accent': item.color }"
    :title="`${item.title} · ${item.info.targetDateIso}`"
    @click.capture="suppressDragClick"
    @click="emit('expand', item.id)"
  >
    <span class="lemon-countdown-item__dot"></span>
    <span class="lemon-countdown-tray-row__title">{{ item.title }}</span>
    <span class="lemon-countdown-tray-row__days">
      {{ formatCountdownCompactDays(item.info, t) }}
    </span>
  </button>
</template>
