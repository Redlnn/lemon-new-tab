<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import ArrowBackRound from '~icons/ic/round-arrow-back'
import CloseRound from '~icons/ic/round-close'
import OpenInFullRound from '~icons/ic/round-open-in-full'
import PauseRound from '~icons/ic/round-pause'
import PlayArrowRound from '~icons/ic/round-play-arrow'
import RemoveRound from '~icons/ic/round-remove'
import ReplayRound from '~icons/ic/round-replay'
import SkipNextRound from '~icons/ic/round-skip-next'
import TimerRound from '~icons/ic/round-timer'

import type { PomodoroPhase } from '@/shared/widgets'

import { useWidgetsStore } from './composables/useWidgetsState'

const props = withDefaults(
  defineProps<{
    mode?: 'desktop' | 'popover' | 'tray'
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
const store = useWidgetsStore()

const phases: PomodoroPhase[] = ['focus', 'shortBreak', 'longBreak']

function handleHeaderPointerDown(event: PointerEvent) {
  if (props.mode !== 'desktop') return
  const target = event.target as HTMLElement | null
  if (target?.closest('button')) return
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
        <el-icon class="lemon-widget-title-icon"><timer-round /></el-icon>
        <span>{{ t('builtinApps.pomodoro') }}</span>
        <span class="lemon-widget-sub">
          {{ t('widgets.pomodoro.todayCount', { count: store.pomodoro.todayCompleted }) }}
        </span>
      </div>
      <div class="lemon-widget-actions">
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

    <div class="lemon-pomo-tabs" role="tablist">
      <button
        v-for="phase in phases"
        :key="phase"
        type="button"
        role="tab"
        :aria-selected="store.pomodoro.phase === phase"
        class="lemon-pomo-tab"
        :class="{ 'lemon-pomo-tab--active': store.pomodoro.phase === phase }"
        @click="store.changePhase(phase)"
      >
        {{ t(`widgets.pomodoro.phase.${phase}`) }}
      </button>
    </div>

    <div class="lemon-pomo-body">
      <el-progress
        type="circle"
        :percentage="store.progressPercent"
        :width="116"
        :stroke-width="7"
        color="var(--el-color-primary)"
        stroke-linecap="round"
        class="lemon-pomo-progress"
      >
        <div class="lemon-pomo-ring-center">
          <span class="lemon-pomo-time">{{ store.formattedRemaining }}</span>
          <span class="lemon-pomo-status">{{ t(store.pomodoroStatusKey) }}</span>
        </div>
      </el-progress>

      <div v-if="store.activeTodo" class="lemon-pomo-task-chip" :title="store.activeTodo.title">
        <span class="lemon-pomo-task-text">{{ store.activeTodo.title }}</span>
        <button
          type="button"
          class="lemon-widget-icon-btn"
          :aria-label="t('widgets.pomodoro.clearTask')"
          @click="store.clearFocusTodo()"
        >
          <el-icon :size="12"><close-round /></el-icon>
        </button>
      </div>
    </div>

    <div class="lemon-pomo-controls">
      <button
        type="button"
        class="lemon-pomo-secondary-btn"
        :title="t('widgets.pomodoro.reset')"
        :aria-label="t('widgets.pomodoro.reset')"
        @click="store.resetCurrentPomodoro()"
      >
        <el-icon><replay-round /></el-icon>
      </button>
      <button type="button" class="lemon-pomo-primary-btn" @click="store.togglePomodoro()">
        <el-icon :size="15">
          <pause-round v-if="store.isPomodoroRunning" />
          <play-arrow-round v-else />
        </el-icon>
        <span>{{ t(store.pomodoroActionKey) }}</span>
      </button>
      <button
        type="button"
        class="lemon-pomo-secondary-btn"
        :title="t('widgets.pomodoro.skip')"
        :aria-label="t('widgets.pomodoro.skip')"
        @click="store.skipCurrentPhase()"
      >
        <el-icon><skip-next-round /></el-icon>
      </button>
    </div>
  </div>
</template>
