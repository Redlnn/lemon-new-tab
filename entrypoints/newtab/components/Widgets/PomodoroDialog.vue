<script setup lang="ts">
import '@newtab/styles/widgets.scss'
import { useTranslation } from 'i18next-vue'
import Pin12Regular from '~icons/fluent/pin-12-regular'
import CloseRound from '~icons/ic/round-close'
import PauseRound from '~icons/ic/round-pause'
import PlayArrowRound from '~icons/ic/round-play-arrow'
import ReplayRound from '~icons/ic/round-replay'
import SkipNextRound from '~icons/ic/round-skip-next'

import type { PomodoroPhase } from '@/shared/widgets'

import BaseDialog from '../BaseDialog.vue'

import { useWidgetsStore } from './composables/useWidgetsState'

const opened = defineModel<boolean>({ required: true })
const { t } = useTranslation()
const store = useWidgetsStore()

onMounted(() => {
  void store.init()
})

const phaseOptions = computed(() => [
  { label: t('widgets.pomodoro.phase.focus'), value: 'focus' as PomodoroPhase },
  { label: t('widgets.pomodoro.phase.shortBreak'), value: 'shortBreak' as PomodoroPhase },
  { label: t('widgets.pomodoro.phase.longBreak'), value: 'longBreak' as PomodoroPhase },
])

const activePhase = computed<PomodoroPhase>({
  get: () => store.pomodoro.phase,
  set: (phase) => {
    void store.changePhase(phase)
  },
})

const isPinnedToPage = computed(() => store.layout.pomodoro.pinned)
const activeTodos = computed(() => store.todos.filter((item) => !item.completed))

function updateMinutes(
  key: 'focusMinutes' | 'shortBreakMinutes' | 'longBreakMinutes' | 'longBreakInterval',
  value: number | undefined,
) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return
  void store.patchPomodoroSettings({ [key]: value })
}
</script>

<template>
  <base-dialog v-model="opened" :title="t('builtinApps.pomodoro')" width="500px">
    <div class="lemon-widget-dialog-body">
      <div class="lemon-widget-dialog-bar">
        <el-segmented v-model="activePhase" :options="phaseOptions" size="small" />
        <el-button
          :type="isPinnedToPage ? 'primary' : 'default'"
          :plain="!isPinnedToPage"
          size="small"
          round
          @click="store.setWidgetPinned('pomodoro', !isPinnedToPage)"
        >
          <el-icon><pin12-regular /></el-icon>
          <span>
            {{ isPinnedToPage ? t('widgets.common.pinnedOnPage') : t('widgets.common.pinToPage') }}
          </span>
        </el-button>
      </div>

      <div class="lemon-pomo-hero-card">
        <el-progress
          type="circle"
          :percentage="store.progressPercent"
          :width="184"
          :stroke-width="9"
          color="var(--el-color-primary)"
          stroke-linecap="round"
          class="lemon-pomo-progress"
        >
          <div class="lemon-pomo-ring-center">
            <span class="lemon-pomo-time lemon-pomo-time--large">
              {{ store.formattedRemaining }}
            </span>
            <span class="lemon-pomo-status">{{ t(store.pomodoroStatusKey) }}</span>
          </div>
        </el-progress>

        <div v-if="store.activeTodo" class="lemon-pomo-task-chip lemon-pomo-task-chip--dialog">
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
        <el-select
          v-else-if="activeTodos.length > 0"
          :model-value="''"
          size="small"
          class="lemon-pomo-task-select"
          :placeholder="t('widgets.pomodoro.selectTaskPlaceholder')"
          @update:model-value="(id: string) => id && store.focusOnTodo(id)"
        >
          <el-option
            v-for="item in activeTodos"
            :key="item.id"
            :label="item.title"
            :value="item.id"
          />
        </el-select>

        <div class="lemon-pomo-controls lemon-pomo-controls--dialog">
          <button
            type="button"
            class="lemon-pomo-secondary-btn lemon-pomo-secondary-btn--large"
            :title="t('widgets.pomodoro.reset')"
            :aria-label="t('widgets.pomodoro.reset')"
            @click="store.resetCurrentPomodoro()"
          >
            <el-icon><replay-round /></el-icon>
          </button>
          <button
            type="button"
            class="lemon-pomo-primary-btn lemon-pomo-primary-btn--large"
            @click="store.togglePomodoro()"
          >
            <el-icon :size="18">
              <pause-round v-if="store.isPomodoroRunning" />
              <play-arrow-round v-else />
            </el-icon>
            <span>{{ t(store.pomodoroActionKey) }}</span>
          </button>
          <button
            type="button"
            class="lemon-pomo-secondary-btn lemon-pomo-secondary-btn--large"
            :title="t('widgets.pomodoro.skip')"
            :aria-label="t('widgets.pomodoro.skip')"
            @click="store.skipCurrentPhase()"
          >
            <el-icon><skip-next-round /></el-icon>
          </button>
        </div>

        <div class="lemon-pomo-inline-stats">
          <div class="lemon-pomo-inline-stat">
            <span class="lemon-pomo-inline-stat__val">{{ store.pomodoro.todayCompleted }}</span>
            <span class="lemon-pomo-inline-stat__lbl">{{ t('widgets.pomodoro.statTodayCount') }}</span>
          </div>
          <span class="lemon-pomo-inline-divider"></span>
          <div class="lemon-pomo-inline-stat">
            <span class="lemon-pomo-inline-stat__val">{{ store.pomodoro.todayFocusMinutes }}</span>
            <span class="lemon-pomo-inline-stat__lbl">{{ t('widgets.pomodoro.statTodayMinutes') }}</span>
          </div>
          <span class="lemon-pomo-inline-divider"></span>
          <div class="lemon-pomo-inline-stat">
            <span class="lemon-pomo-inline-stat__val">{{ store.pomodoro.completedRounds }}</span>
            <span class="lemon-pomo-inline-stat__lbl">{{ t('widgets.pomodoro.statTotalRounds') }}</span>
          </div>
        </div>
      </div>

      <div class="lemon-settings-group-card">
        <div class="lemon-settings-group-row">
          <span class="lemon-settings-group-row__label">
            {{ t('widgets.pomodoro.settingFocusMinutes') }}
          </span>
          <div class="lemon-settings-group-row__control">
            <el-input-number
              :model-value="store.pomodoro.settings.focusMinutes"
              :min="1"
              :max="90"
              size="small"
              controls-position="right"
              class="lemon-compact-number"
              @update:model-value="updateMinutes('focusMinutes', $event)"
            />
            <span class="lemon-settings-group-row__unit">{{ t('widgets.pomodoro.unitMinute') }}</span>
          </div>
        </div>
        <div class="lemon-settings-group-row">
          <span class="lemon-settings-group-row__label">
            {{ t('widgets.pomodoro.settingShortBreak') }}
          </span>
          <div class="lemon-settings-group-row__control">
            <el-input-number
              :model-value="store.pomodoro.settings.shortBreakMinutes"
              :min="1"
              :max="30"
              size="small"
              controls-position="right"
              class="lemon-compact-number"
              @update:model-value="updateMinutes('shortBreakMinutes', $event)"
            />
            <span class="lemon-settings-group-row__unit">{{ t('widgets.pomodoro.unitMinute') }}</span>
          </div>
        </div>
        <div class="lemon-settings-group-row">
          <span class="lemon-settings-group-row__label">
            {{ t('widgets.pomodoro.settingLongBreak') }}
          </span>
          <div class="lemon-settings-group-row__control">
            <el-input-number
              :model-value="store.pomodoro.settings.longBreakMinutes"
              :min="5"
              :max="60"
              size="small"
              controls-position="right"
              class="lemon-compact-number"
              @update:model-value="updateMinutes('longBreakMinutes', $event)"
            />
            <span class="lemon-settings-group-row__unit">{{ t('widgets.pomodoro.unitMinute') }}</span>
          </div>
        </div>
        <div class="lemon-settings-group-row">
          <span class="lemon-settings-group-row__label">
            {{ t('widgets.pomodoro.settingInterval') }}
          </span>
          <div class="lemon-settings-group-row__control">
            <el-input-number
              :model-value="store.pomodoro.settings.longBreakInterval"
              :min="2"
              :max="8"
              size="small"
              controls-position="right"
              class="lemon-compact-number"
              @update:model-value="updateMinutes('longBreakInterval', $event)"
            />
            <span class="lemon-settings-group-row__unit">{{ t('widgets.pomodoro.unitRound') }}</span>
          </div>
        </div>
        <div class="lemon-settings-group-row">
          <span class="lemon-settings-group-row__label">
            {{ t('widgets.pomodoro.settingSound') }}
          </span>
          <el-switch
            :model-value="store.pomodoro.settings.soundEnabled"
            @update:model-value="store.patchPomodoroSettings({ soundEnabled: Boolean($event) })"
          />
        </div>
        <div class="lemon-settings-group-row">
          <span class="lemon-settings-group-row__label">
            {{ t('widgets.pomodoro.settingKeepInMinimal') }}
          </span>
          <el-switch
            :model-value="store.pomodoro.settings.keepInMinimal"
            @update:model-value="store.patchPomodoroSettings({ keepInMinimal: Boolean($event) })"
          />
        </div>
      </div>
    </div>
  </base-dialog>
</template>
