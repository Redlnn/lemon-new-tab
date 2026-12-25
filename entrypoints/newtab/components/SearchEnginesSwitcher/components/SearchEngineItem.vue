<script setup lang="ts">
import { useSortable } from '@dnd-kit/vue/sortable'
import CheckmarkCircle12Filled from '~icons/fluent/checkmark-circle-12-filled'

import { autoTextIconCssVars, type AutoTextIconPresentation } from '@/shared/media'

import { useDragClickGuard } from '@newtab/composables/useDragClickGuard'
import { TOUCH_CONTEXT_MENU_EVENT } from '@newtab/shared/dnd'

const props = defineProps<{
  id: string
  index: number
  group: 'built-in' | 'custom'
  name: string
  url: string
  iconUrl?: string | null
  autoTextIcon?: AutoTextIconPresentation | null
  isActive?: boolean
}>()

const emit = defineEmits<{
  select: [id: string]
  openMenu: [event: MouseEvent | TouchEvent | PointerEvent]
}>()

const itemRef = ref<HTMLElement | null>(null)

const { isDragging, isDropTarget } = useSortable({
  id: computed(() => `search-engine:${props.group}:${props.id}`),
  index: computed(() => props.index),
  group: computed(() => props.group),
  element: itemRef,
  handle: itemRef,
  type: computed(() => `search-engine:${props.group}`),
  accept: computed(() => `search-engine:${props.group}`),
  data: computed(() => ({
    kind: 'search-engine',
    id: props.id,
    index: props.index,
    group: props.group,
  })),
  transition: { duration: 150, easing: 'ease' },
})

const {
  handleClickCapture: suppressDragClick,
  suppressUntilPointerUp,
  isSuppressed,
} = useDragClickGuard(isDragging)

function openTouchMenu(event: Event) {
  const pointerEvent = (event as CustomEvent<{ event?: PointerEvent }>).detail?.event
  if (!pointerEvent) return
  suppressUntilPointerUp()
  emit('openMenu', pointerEvent)
}

function handleContextMenu(event: MouseEvent) {
  if (isSuppressed()) return
  emit('openMenu', event)
}
</script>

<template>
  <div
    ref="itemRef"
    role="button"
    tabindex="0"
    class="se-switcher-item"
    :aria-label="name"
    :aria-pressed="isActive"
    :class="{
      'is-active': isActive,
      'se-switcher-item--dragging': isDragging,
      'se-switcher-item--drop-target': isDropTarget,
    }"
    @click.capture="suppressDragClick"
    @click="emit('select', id)"
    @keydown.enter.prevent="emit('select', id)"
    @contextmenu.stop.prevent="handleContextMenu"
    @[TOUCH_CONTEXT_MENU_EVENT].stop="openTouchMenu"
  >
    <div class="se-switcher-item__icon">
      <img v-if="iconUrl" :src="iconUrl" alt="" />
      <span
        v-else-if="autoTextIcon"
        class="se-switcher-item__auto-text"
        :style="autoTextIconCssVars(autoTextIcon)"
        aria-hidden="true"
      >
        {{ autoTextIcon.text }}
      </span>
    </div>
    <div class="se-switcher-item__content">
      <div class="se-switcher-item__label">{{ name }}</div>
      <el-text truncated class="se-switcher-item__url">{{ url }}</el-text>
    </div>
    <el-icon size="16" class="se-switcher-item__checked">
      <CheckmarkCircle12Filled />
    </el-icon>
  </div>
</template>

<style>
.se-switcher-item--dragging {
  z-index: 1;
  opacity: 0.45;
}

.se-switcher-item--drop-target {
  outline: 1px solid var(--el-color-primary-light-5);
}
</style>
