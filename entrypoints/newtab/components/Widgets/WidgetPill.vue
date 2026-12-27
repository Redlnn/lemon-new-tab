<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import ChecklistRound from '~icons/ic/round-checklist'
import PauseRound from '~icons/ic/round-pause'
import PlayArrowRound from '~icons/ic/round-play-arrow'
import TimerRound from '~icons/ic/round-timer'

import type { WidgetId } from '@/shared/widgets'

import { useWidgetsStore } from './composables/useWidgetsState'

const props = withDefaults(
  defineProps<{
    widgetId: WidgetId
    draggable?: boolean
    inTray?: boolean
  }>(),
  { draggable: true, inTray: false },
)

const emit = defineEmits<{
  dragStart: [event: PointerEvent]
  expand: []
}>()

const { t } = useTranslation()
const store = useWidgetsStore()

const firstActiveTodo = computed(() => store.todos.find((item) => !item.completed) ?? null)

function handlePointerDown(event: PointerEvent) {
  if (!props.draggable) return
  emit('dragStart', event)
}

function handleBodyClick() {
  if (props.draggable) return
  emit('expand')
}
</script>

<template>
  <div class="lemon-widget-pill noselect" :class="{ 'lemon-widget-pill--tray': inTray }">
    <div
      v-if="widgetId === 'pomodoro'"
      class="lemon-widget-pill-progress"
      :style="{ width: `${store.progressPercent}%` }"
    ></div>

    <button
      type="button"
      class="lemon-widget-pill-main"
      :aria-label="
        widgetId === 'todo' ? t('builtinApps.todo') : t('builtinApps.pomodoro')
      "
      @pointerdown="handlePointerDown"
      @click="handleBodyClick"
    >
      <el-icon class="lemon-widget-pill-icon">
        <checklist-round v-if="widgetId === 'todo'" />
        <timer-round v-else />
      </el-icon>
      <span class="lemon-widget-pill-text">
        <template v-if="widgetId === 'todo'">
          <span class="lemon-widget-pill-title">
            {{ t('widgets.todo.pillCount', { count: store.activeTodoCount }) }}
          </span>
          <span v-if="inTray && firstActiveTodo" class="lemon-widget-pill-sub">
            {{ firstActiveTodo.title }}
          </span>
        </template>
        <template v-else>
          <span class="lemon-widget-pill-title lemon-widget-pill-title--time">
            {{ store.formattedRemaining }}
          </span>
          <span v-if="inTray" class="lemon-widget-pill-sub">
            {{ t(store.pomodoroStatusKey) }}
          </span>
        </template>
      </span>
    </button>

    <button
      v-if="widgetId === 'pomodoro'"
      type="button"
      class="lemon-widget-pill-action"
      :aria-label="t(store.pomodoroActionKey)"
      @pointerdown.stop
      @click.stop="store.togglePomodoro()"
    >
      <el-icon :size="15">
        <pause-round v-if="store.isPomodoroRunning" />
        <play-arrow-round v-else />
      </el-icon>
    </button>
  </div>
</template>
