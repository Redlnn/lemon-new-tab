<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import ArrowBackRound from '~icons/ic/round-arrow-back'
import CloseRound from '~icons/ic/round-close'
import OpenInFullRound from '~icons/ic/round-open-in-full'
import RemoveRound from '~icons/ic/round-remove'

export type WidgetCardMode = 'desktop' | 'popover' | 'tray'

const props = withDefaults(
  defineProps<{
    mode?: WidgetCardMode
    title: string
  }>(),
  { mode: 'desktop' },
)

const emit = defineEmits<{
  dragStart: [event: PointerEvent]
  collapse: []
  close: []
  back: []
  openFull: []
}>()

const { t } = useTranslation()

function handleHeaderPointerDown(event: PointerEvent) {
  if (props.mode !== 'desktop') return
  const target = event.target as HTMLElement | null
  if (target?.closest('button, input')) return
  emit('dragStart', event)
}
</script>

<template>
  <div class="lemon-widget-inner noselect">
    <div
      class="lemon-widget-header"
      :class="{ 'lemon-widget-header--draggable': mode === 'desktop' }"
      @pointerdown="handleHeaderPointerDown"
    >
      <div class="lemon-widget-title-group">
        <button
          v-if="mode === 'tray'"
          type="button"
          class="lemon-widget-icon-btn"
          :title="t('widgets.common.backToList')"
          :aria-label="t('widgets.common.backToList')"
          @click="emit('back')"
        >
          <el-icon><arrow-back-round /></el-icon>
        </button>
        <el-icon class="lemon-widget-title-icon"><slot name="icon" /></el-icon>
        <span>{{ title }}</span>
        <slot name="meta" />
      </div>
      <div class="lemon-widget-actions">
        <slot name="header-actions" />
        <button
          type="button"
          class="lemon-widget-icon-btn"
          :title="t('widgets.common.openFull')"
          :aria-label="t('widgets.common.openFull')"
          @click="emit('openFull')"
        >
          <el-icon><open-in-full-round /></el-icon>
        </button>
        <button
          v-if="mode === 'desktop'"
          type="button"
          class="lemon-widget-icon-btn"
          :title="t('widgets.common.collapse')"
          :aria-label="t('widgets.common.collapse')"
          @click="emit('collapse')"
        >
          <el-icon><remove-round /></el-icon>
        </button>
        <button
          v-else
          type="button"
          class="lemon-widget-icon-btn"
          :title="t('widgets.common.close')"
          :aria-label="t('widgets.common.close')"
          @click="emit('close')"
        >
          <el-icon><close-round /></el-icon>
        </button>
      </div>
    </div>
    <slot />
  </div>
</template>
