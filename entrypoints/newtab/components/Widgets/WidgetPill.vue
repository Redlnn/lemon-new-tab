<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import ChecklistRound from '~icons/ic/round-checklist'
import EventRound from '~icons/ic/round-event'
import PauseRound from '~icons/ic/round-pause'
import PlayArrowRound from '~icons/ic/round-play-arrow'
import ScheduleRound from '~icons/ic/round-schedule'
import StickyNote2Round from '~icons/ic/round-sticky-note-2'
import TimerRound from '~icons/ic/round-timer'

import type { BuiltInAppId } from '@/shared/builtinAppIds'

import { formatCountdownCompactDays, useWidgetsStore } from './composables/useWidgetsState'

const props = withDefaults(
  defineProps<{
    widgetId: BuiltInAppId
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

const progressWidth = computed(() => {
  if (props.widgetId === 'pomodoro') return `${store.progressPercent}%`
  if (props.widgetId === 'timer' && store.timer.mode === 'countdown') {
    return `${store.timerProgressPercent}%`
  }
  return ''
})

const hasToggleBtn = computed(
  () => props.widgetId === 'pomodoro' || props.widgetId === 'timer',
)

const isRunning = computed(() =>
  props.widgetId === 'pomodoro' ? store.isPomodoroRunning : store.isTimerActiveRunning,
)

const toggleAriaLabel = computed(() =>
  props.widgetId === 'pomodoro' ? t(store.pomodoroActionKey) : t(store.timerActionKey),
)

const countdownDaysCompact = computed(() =>
  store.heroCountdown ? formatCountdownCompactDays(store.heroCountdown.info, t) : '',
)

function handlePointerDown(event: PointerEvent) {
  if (!props.draggable) return
  emit('dragStart', event)
}

function handleBodyClick() {
  if (props.draggable) return
  emit('expand')
}

function handleToggleRun() {
  if (props.widgetId === 'pomodoro') {
    void store.togglePomodoro()
  } else if (props.widgetId === 'timer') {
    void store.toggleActiveTimer()
  }
}
</script>

<template>
  <div class="lemon-widget-pill noselect" :class="{ 'lemon-widget-pill--tray': inTray }">
    <div
      v-if="progressWidth"
      class="lemon-widget-pill-progress"
      :style="{ width: progressWidth }"
    ></div>

    <button
      type="button"
      class="lemon-widget-pill-main"
      :aria-label="t(`builtinApps.${widgetId}`)"
      @pointerdown="handlePointerDown"
      @click="handleBodyClick"
    >
      <el-icon class="lemon-widget-pill-icon">
        <sticky-note2-round v-if="widgetId === 'note'" />
        <checklist-round v-else-if="widgetId === 'todo'" />
        <timer-round v-else-if="widgetId === 'pomodoro'" />
        <schedule-round v-else-if="widgetId === 'timer'" />
        <event-round v-else />
      </el-icon>
      <span class="lemon-widget-pill-text">
        <template v-if="widgetId === 'note'">
          <span class="lemon-widget-pill-title">{{ t('builtinApps.note') }}</span>
        </template>
        <template v-else-if="widgetId === 'todo'">
          <span class="lemon-widget-pill-title">
            {{ t('widgets.todo.pillCount', { count: store.activeTodoCount }) }}
          </span>
          <span v-if="inTray && firstActiveTodo" class="lemon-widget-pill-sub">
            {{ firstActiveTodo.title }}
          </span>
        </template>
        <template v-else-if="widgetId === 'pomodoro'">
          <span class="lemon-widget-pill-title lemon-widget-pill-title--time">
            {{ store.formattedRemaining }}
          </span>
          <span v-if="inTray" class="lemon-widget-pill-sub">
            {{ t(store.pomodoroStatusKey) }}
          </span>
        </template>
        <template v-else-if="widgetId === 'timer'">
          <span class="lemon-widget-pill-title lemon-widget-pill-title--time">
            {{ store.timerDisplayText }}
          </span>
          <span v-if="inTray" class="lemon-widget-pill-sub">
            {{
              store.timer.mode === 'countdown' && store.timer.label
                ? store.timer.label
                : t(store.timerStatusKey)
            }}
          </span>
        </template>
        <template v-else>
          <span class="lemon-widget-pill-title">
            {{ store.heroCountdown ? store.heroCountdown.title : t('builtinApps.countdown') }}
          </span>
          <span v-if="inTray && store.heroCountdown" class="lemon-widget-pill-sub">
            {{ store.heroCountdown.info.targetDateIso }}
          </span>
        </template>
      </span>
    </button>

    <span
      v-if="widgetId === 'countdown' && countdownDaysCompact"
      class="lemon-widget-pill-days"
      :style="{ '--cd-accent': store.heroCountdown?.color }"
    >
      {{ countdownDaysCompact }}
    </span>

    <button
      v-else-if="hasToggleBtn"
      type="button"
      class="lemon-widget-pill-action"
      :aria-label="toggleAriaLabel"
      @pointerdown.stop
      @click.stop="handleToggleRun"
    >
      <el-icon :size="15">
        <pause-round v-if="isRunning" />
        <play-arrow-round v-else />
      </el-icon>
    </button>
  </div>
</template>
