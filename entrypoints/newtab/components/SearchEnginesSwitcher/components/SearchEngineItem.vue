<script setup lang="ts">
import { useSortable } from '@dnd-kit/vue/sortable'
import { useTranslation } from 'i18next-vue'
import CheckmarkCircle12Filled from '~icons/fluent/checkmark-circle-12-filled'
import MoreVertRound from '~icons/ic/round-more-vert'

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
  isMenuOpen?: boolean
}>()

const emit = defineEmits<{
  select: [id: string]
  openMenu: [event: MouseEvent | TouchEvent | PointerEvent]
}>()

const { t } = useTranslation()
const itemRef = ref<HTMLElement | null>(null)

const displayHost = computed(() => {
  try {
    const parsed = new URL(props.url)
    const host = parsed.hostname.replace(/^www\./i, '')
    if (props.group === 'built-in') return host
    const cleanPath = parsed.pathname
      .replace(/\/+$/, '')
      .split('/')
      .filter((segment) => segment && !segment.includes('%s'))
      .join('/')
    if (!cleanPath || cleanPath.toLowerCase() === 'search') return host
    return `${host}/${cleanPath}`
  } catch {
    return props.url
  }
})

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

function handleMoreClick(event: MouseEvent) {
  if (event.detail === 0) {
    const rect = (event.currentTarget as HTMLElement | null)?.getBoundingClientRect()
    if (rect) {
      emit('openMenu', { clientX: rect.left, clientY: rect.bottom } as MouseEvent)
      return
    }
  }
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
      'is-menu-open': isMenuOpen,
      'se-switcher-item--dragging': isDragging,
      'se-switcher-item--drop-target': isDropTarget,
    }"
    @click.capture="suppressDragClick"
    @click="emit('select', id)"
    @keydown.enter.prevent="emit('select', id)"
    @keydown.space.prevent="emit('select', id)"
    @contextmenu.stop.prevent="handleContextMenu"
    @[TOUCH_CONTEXT_MENU_EVENT].stop="openTouchMenu"
  >
    <div class="se-switcher-item__icon">
      <img v-if="iconUrl" class="se-switcher-item__img" :src="iconUrl" alt="" />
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
      <div class="se-switcher-item__url" :title="url">{{ displayHost }}</div>
    </div>
    <div class="se-switcher-item__trailing">
      <button
        type="button"
        class="se-switcher-item__more"
        :aria-label="`${name} - ${t('customSearchEngine.moreActions')}`"
        @pointerdown.stop
        @mousedown.stop
        @click.stop="handleMoreClick"
        @keydown.enter.stop
        @keydown.space.stop
      >
        <MoreVertRound class="se-switcher-item__more-icon" aria-hidden="true" />
      </button>
      <el-icon v-if="isActive" :size="18" class="se-switcher-item__checked" aria-hidden="true">
        <CheckmarkCircle12Filled />
      </el-icon>
    </div>
  </div>
</template>

<style>
.se-switcher-item--dragging {
  z-index: 1;
  opacity: 0.45;
  transform: scale(0.98);
}

.se-switcher-item--drop-target {
  border-color: var(--el-color-primary-light-3);
  border-style: dashed;
}
</style>
