<script setup lang="ts">
import type { ComponentPublicInstance, StyleValue } from 'vue'

import { useSortable } from '@dnd-kit/vue/sortable'

import type { BuiltInAppId } from '@/shared/builtinAppIds'

import { useDragClickGuard } from '@newtab/composables/useDragClickGuard'

const props = withDefaults(
  defineProps<{
    id: BuiltInAppId
    index: number
    disabled: boolean
    entering: boolean
    closing: boolean
    grouped?: boolean
    useExternalHandle?: boolean
    surfaceClasses: Record<string, boolean>
    animStyle: StyleValue
  }>(),
  { grouped: false, useExternalHandle: false },
)

const elementRef = ref<HTMLElement | null>(null)
const externalHandleRef = ref<HTMLElement | null>(null)

function setExternalHandle(el: Element | ComponentPublicInstance | null) {
  externalHandleRef.value = el instanceof HTMLElement ? el : null
}

const handleRef = computed(() =>
  props.useExternalHandle ? externalHandleRef.value : elementRef.value,
)

const { isDragging, isDropTarget } = useSortable({
  id: computed(() => `tray-app:${props.id}`),
  index: computed(() => props.index),
  group: 'tray-apps',
  element: elementRef,
  handle: handleRef,
  disabled: computed(() => props.disabled),
  type: 'tray-app',
  accept: 'tray-app',
  data: computed(() => ({
    kind: 'tray-app' as const,
    id: props.id,
    index: props.index,
  })),
  transition: { duration: 150, easing: 'ease' },
})

const { handleClickCapture: suppressDragClick } = useDragClickGuard(isDragging)
</script>

<template>
  <div
    ref="elementRef"
    class="lemon-widgets-tray-item"
    :class="{
      'lemon-widgets-tray-item--dragging': isDragging,
      'lemon-widgets-tray-item--drop-target': isDropTarget,
    }"
    @click.capture="suppressDragClick"
  >
    <div
      class="lemon-widget-surface"
      :class="[
        surfaceClasses,
        grouped ? 'lemon-widgets-tray-group' : 'lemon-widgets-tray-pill',
        closing ? 'lemon-widget-tray-exit' : entering ? 'lemon-widget-tray-enter' : '',
      ]"
      :style="animStyle"
    >
      <slot :set-handle="setExternalHandle" />
    </div>
  </div>
</template>
