<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { onLongPress } from '@vueuse/core'

import { MAX_QUICK_LINK_GROUP_NAME_LENGTH } from '@/shared/quickLinks'

import { DND_ACTIVATION_DELAY, TOUCH_DRAG_MOVE_THRESHOLD } from '@newtab/shared/dnd'
import { isTouchEvent } from '@newtab/shared/touch'

const LazyElInput = defineAsyncComponent(() =>
  Promise.all([
    import('element-plus/es/components/input/index'),
    import('element-plus/es/components/input/style/index'),
  ]).then(([mod]) => mod.ElInput),
)

const props = defineProps<{
  name: string
  editable?: boolean
  active?: boolean
  plain?: boolean
  onContextMenu?: (event: MouseEvent | PointerEvent) => void
}>()

const emit = defineEmits<{
  rename: [name: string]
  select: []
}>()

const editing = ref(false)
const draft = ref('')
const isComposing = ref(false)
const inputRef = useTemplateRef<{ focus: () => void }>('inputRef')
const buttonRef = useTemplateRef<HTMLButtonElement>('buttonRef')
let longPressed = false

onLongPress(
  buttonRef,
  (event) => {
    if (!props.onContextMenu || !isTouchEvent(event)) return
    longPressed = true
    props.onContextMenu(event)
  },
  {
    delay: DND_ACTIVATION_DELAY,
    distanceThreshold: TOUCH_DRAG_MOVE_THRESHOLD,
  },
)

function handleContextMenu(event: MouseEvent) {
  if (!props.onContextMenu) return
  event.preventDefault()
  event.stopPropagation()
  props.onContextMenu(event)
}

function handleSelect() {
  if (longPressed) {
    longPressed = false
    return
  }
  emit('select')
}

function handleTouchEnd(event: TouchEvent) {
  if (longPressed) event.preventDefault()
}

function beginEdit() {
  if (!props.editable) return
  draft.value = props.name
  editing.value = true
  nextTick(() => inputRef.value?.focus())
}

watch(inputRef, (el) => {
  if (editing.value && el) el.focus()
})

function finishEdit() {
  if (!editing.value) return
  editing.value = false
  emit('rename', draft.value)
}

function handleCompositionStart() {
  isComposing.value = true
}

function handleCompositionEnd() {
  isComposing.value = false
}

function cancelEdit(event?: Event | KeyboardEvent) {
  if (isComposing.value || (event instanceof KeyboardEvent && event.isComposing)) {
    return
  }
  editing.value = false
  draft.value = props.name
}

defineExpose({ beginEdit })
</script>

<template>
  <LazyElInput
    v-if="editing"
    ref="inputRef"
    v-model="draft"
    class="quick-links__category-input"
    :maxlength="MAX_QUICK_LINK_GROUP_NAME_LENGTH"
    size="small"
    @compositionstart="handleCompositionStart"
    @compositionend="handleCompositionEnd"
    @blur="finishEdit"
    @keyup.enter="finishEdit"
    @keydown.esc="cancelEdit"
    @click.stop
  />
  <button
    v-else
    ref="buttonRef"
    type="button"
    class="quick-links__category-item"
    :class="{
      'quick-links__category-item--active': active,
      'quick-links__category-item--plain': plain,
    }"
    :aria-current="active ? 'page' : undefined"
    @pointerdown="longPressed = false"
    @touchend="handleTouchEnd"
    @click="handleSelect"
    @contextmenu="handleContextMenu"
    @dblclick.stop="beginEdit"
  >
    {{ name }}
  </button>
</template>

<style>
.quick-links__category-item.quick-links__category-item--plain {
  display: inline-flex;
  padding: 0;
  font-size: inherit;
  font-weight: inherit;
  color: var(--quick-links-group-title-color, inherit);
  background: transparent;
  border-radius: 0;

  &:hover,
  &:focus-visible {
    background: transparent;
  }
}
</style>
