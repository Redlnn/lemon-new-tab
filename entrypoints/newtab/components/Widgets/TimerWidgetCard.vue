<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import FlagRound from '~icons/ic/round-flag'
import PauseRound from '~icons/ic/round-pause'
import PlayArrowRound from '~icons/ic/round-play-arrow'
import ReplayRound from '~icons/ic/round-replay'
import ScheduleRound from '~icons/ic/round-schedule'

import { formatStopwatch, useWidgetsStore } from './composables/useWidgetsState'
import WidgetCardShell, { type WidgetCardMode } from './WidgetCardShell.vue'

withDefaults(defineProps<{ mode?: WidgetCardMode }>(), { mode: 'desktop' })

const emit = defineEmits<{
  dragStart: [event: PointerEvent]
  collapse: []
  close: []
  back: []
  openFull: []
}>()

const { t } = useTranslation()
const store = useWidgetsStore()

const quickPresets = [1, 3, 5, 10, 15]
const isCountdown = computed(() => store.timer.mode === 'countdown')
</script>

<template>
  <widget-card-shell
    :mode="mode"
    :title="t('builtinApps.timer')"
    @drag-start="emit('dragStart', $event)"
    @collapse="emit('collapse')"
    @close="emit('close')"
    @back="emit('back')"
    @open-full="emit('openFull')"
  >
    <template #icon><schedule-round /></template>
    <template #meta>
      <span
        v-if="isCountdown && store.timer.label"
        class="lemon-widget-sub lemon-widget-sub--truncate"
      >
        {{ store.timer.label }}
      </span>
      <span v-else-if="!isCountdown && store.timer.laps.length > 0" class="lemon-widget-sub">
        {{ t('widgets.timer.lapCount', { count: store.timer.laps.length }) }}
      </span>
    </template>

    <div class="lemon-pomo-tabs" role="tablist">
      <button
        type="button"
        role="tab"
        :aria-selected="isCountdown"
        class="lemon-pomo-tab"
        :class="{ 'lemon-pomo-tab--active': isCountdown }"
        @click="store.switchTimerMode('countdown')"
      >
        {{ t('widgets.timer.modeCountdown') }}
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="!isCountdown"
        class="lemon-pomo-tab"
        :class="{ 'lemon-pomo-tab--active': !isCountdown }"
        @click="store.switchTimerMode('stopwatch')"
      >
        {{ t('widgets.timer.modeStopwatch') }}
      </button>
    </div>

    <div class="lemon-pomo-body">
      <el-progress
        type="circle"
        :percentage="store.timerProgressPercent"
        :width="110"
        :stroke-width="7"
        color="var(--el-color-primary)"
        stroke-linecap="round"
        class="lemon-pomo-progress"
      >
        <div class="lemon-pomo-ring-center">
          <span class="lemon-pomo-time lemon-pomo-time--timer">{{ store.timerDisplayText }}</span>
          <span class="lemon-pomo-status">{{ t(store.timerStatusKey) }}</span>
        </div>
      </el-progress>

      <div v-if="isCountdown" class="lemon-timer-presets">
        <button
          v-for="mins in quickPresets"
          :key="mins"
          type="button"
          class="lemon-timer-preset-chip"
          :aria-label="`${mins} ${t('widgets.pomodoro.unitMinute')}`"
          @click="store.applyTimerPreset(mins * 60_000)"
        >
          {{ mins }}m
        </button>
      </div>
      <div v-else class="lemon-timer-laps-mini">
        <template v-if="store.timer.laps.length > 0">
          <div
            v-for="(lap, idx) in store.timer.laps.slice(0, 2)"
            :key="`${lap}-${idx}`"
            class="lemon-timer-lap-row"
          >
            <span>#{{ store.timer.laps.length - idx }}</span>
            <span>{{ formatStopwatch(lap) }}</span>
          </div>
        </template>
        <div v-else class="lemon-timer-lap-hint">{{ t('widgets.timer.lapHint') }}</div>
      </div>
    </div>

    <div class="lemon-pomo-controls">
      <button
        type="button"
        class="lemon-pomo-secondary-btn"
        :title="t('widgets.pomodoro.reset')"
        :aria-label="t('widgets.pomodoro.reset')"
        @click="store.resetActiveTimer()"
      >
        <el-icon><replay-round /></el-icon>
      </button>
      <button type="button" class="lemon-pomo-primary-btn" @click="store.toggleActiveTimer()">
        <el-icon :size="15">
          <pause-round v-if="store.isTimerActiveRunning" />
          <play-arrow-round v-else />
        </el-icon>
        <span>{{ t(store.timerActionKey) }}</span>
      </button>
      <button
        v-if="isCountdown"
        type="button"
        class="lemon-timer-extra-btn"
        :title="t('widgets.timer.addOneMin')"
        :aria-label="t('widgets.timer.addOneMin')"
        @click="store.addTimerMinute()"
      >
        +1m
      </button>
      <button
        v-else
        type="button"
        class="lemon-pomo-secondary-btn"
        :title="t('widgets.timer.recordLap')"
        :aria-label="t('widgets.timer.recordLap')"
        :disabled="store.stopwatchElapsedMs <= 0"
        @click="store.addStopwatchLap()"
      >
        <el-icon><flag-round /></el-icon>
      </button>
    </div>
  </widget-card-shell>
</template>
