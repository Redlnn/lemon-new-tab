<script setup lang="ts">
import type { Component } from 'vue'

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

const WIDGET_PILL_ICONS: Record<BuiltInAppId, Component> = {
  note: StickyNote2Round,
  todo: ChecklistRound,
  pomodoro: TimerRound,
  timer: ScheduleRound,
  countdown: EventRound,
}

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

const pillDisplay = computed(() => {
  switch (props.widgetId) {
    case 'note':
      return {
        title: t('builtinApps.note'),
        sub: '',
        isTime: false,
        progressWidth: '',
        toggle: null,
        countdownDays: '',
      }
    case 'todo':
      return {
        title: t('widgets.todo.pillCount', { count: store.activeTodoCount }),
        sub: props.inTray ? (firstActiveTodo.value?.title ?? '') : '',
        isTime: false,
        progressWidth: '',
        toggle: null,
        countdownDays: '',
      }
    case 'pomodoro':
      return {
        title: store.formattedRemaining,
        sub: props.inTray ? t(store.pomodoroStatusKey) : '',
        isTime: true,
        progressWidth: `${store.progressPercent}%`,
        toggle: {
          running: store.isPomodoroRunning,
          ariaLabel: t(store.pomodoroActionKey),
          run: () => void store.togglePomodoro(),
        },
        countdownDays: '',
      }
    case 'timer':
      return {
        title: store.timerDisplayText,
        sub: props.inTray
          ? store.timer.mode === 'countdown' && store.timer.label
            ? store.timer.label
            : t(store.timerStatusKey)
          : '',
        isTime: true,
        progressWidth: store.timer.mode === 'countdown' ? `${store.timerProgressPercent}%` : '',
        toggle: {
          running: store.isTimerActiveRunning,
          ariaLabel: t(store.timerActionKey),
          run: () => void store.toggleActiveTimer(),
        },
        countdownDays: '',
      }
    case 'countdown':
      return {
        title: store.heroCountdown ? store.heroCountdown.title : t('builtinApps.countdown'),
        sub: props.inTray && store.heroCountdown ? store.heroCountdown.info.targetDateIso : '',
        isTime: false,
        progressWidth: '',
        toggle: null,
        countdownDays: store.heroCountdown
          ? formatCountdownCompactDays(store.heroCountdown.info, t)
          : '',
      }
  }
})

function handlePointerDown(event: PointerEvent) {
  if (!props.draggable) return
  emit('dragStart', event)
}

function handleBodyClick(event: MouseEvent) {
  // 鼠标拖拽模式由 pointerup 判定点击展开；键盘 Enter/Space 触发的 click (detail === 0) 直接展开
  if (props.draggable && event.detail !== 0) return
  emit('expand')
}
</script>

<template>
  <div class="lemon-widget-pill noselect" :class="{ 'lemon-widget-pill--tray': inTray }">
    <div
      v-if="pillDisplay.progressWidth"
      class="lemon-widget-pill-progress"
      :style="{ width: pillDisplay.progressWidth }"
    ></div>

    <button
      type="button"
      class="lemon-widget-pill-main"
      :aria-label="t(`builtinApps.${widgetId}`)"
      @pointerdown="handlePointerDown"
      @click="handleBodyClick"
    >
      <el-icon class="lemon-widget-pill-icon">
        <component :is="WIDGET_PILL_ICONS[widgetId]" />
      </el-icon>
      <span class="lemon-widget-pill-text">
        <span
          class="lemon-widget-pill-title"
          :class="{ 'lemon-widget-pill-title--time': pillDisplay.isTime }"
        >
          {{ pillDisplay.title }}
        </span>
        <span v-if="pillDisplay.sub" class="lemon-widget-pill-sub">
          {{ pillDisplay.sub }}
        </span>
      </span>
    </button>

    <span
      v-if="pillDisplay.countdownDays"
      class="lemon-widget-pill-days"
      :style="{ '--cd-accent': store.heroCountdown?.color }"
    >
      {{ pillDisplay.countdownDays }}
    </span>

    <button
      v-else-if="pillDisplay.toggle"
      type="button"
      class="lemon-widget-pill-action"
      :aria-label="pillDisplay.toggle.ariaLabel"
      @pointerdown.stop
      @click.stop="pillDisplay.toggle.run()"
    >
      <el-icon :size="15">
        <pause-round v-if="pillDisplay.toggle.running" />
        <play-arrow-round v-else />
      </el-icon>
    </button>
  </div>
</template>
