<script setup lang="ts">
import '@newtab/styles/widgets.scss'
import '@newtab/styles/widgetDialogs.scss'
import { useTranslation } from 'i18next-vue'
import ContentCopyRound from '~icons/ic/round-content-copy'
import FlagRound from '~icons/ic/round-flag'
import PauseRound from '~icons/ic/round-pause'
import PlayArrowRound from '~icons/ic/round-play-arrow'
import ReplayRound from '~icons/ic/round-replay'

import type { TimerMode } from '@/shared/widgets'

import { showMessage } from '@newtab/shared/feedback'

import BaseDialog from '../BaseDialog.vue'

import { formatStopwatch, useWidgetsStore } from './composables/useWidgetsState'
import WidgetPinButton from './WidgetPinButton.vue'

const opened = defineModel<boolean>({ required: true })
const { t } = useTranslation()
const store = useWidgetsStore()

const quickPresets = [1, 3, 5, 10, 15, 30]
const labelDraft = ref(store.timer.label)

onMounted(() => {
  void store.init(true)
})

watch(
  () => store.timer.label,
  (val) => {
    labelDraft.value = val
  },
)

const modeOptions = computed(() => [
  { label: t('widgets.timer.modeCountdown'), value: 'countdown' as TimerMode },
  { label: t('widgets.timer.modeStopwatch'), value: 'stopwatch' as TimerMode },
])

const activeMode = computed<TimerMode>({
  get: () => store.timer.mode,
  set: (mode) => {
    void store.switchTimerMode(mode)
  },
})

const isCountdown = computed(() => store.timer.mode === 'countdown')

const customMinutes = computed({
  get: () => Math.max(1, Math.round(store.timer.durationMs / 60_000)),
  set: (val: number | undefined) => {
    if (typeof val !== 'number' || !Number.isFinite(val)) return
    void store.applyTimerPreset(Math.min(1440, Math.max(1, Math.round(val))) * 60_000)
  },
})

function commitLabel() {
  const next = labelDraft.value.trim()
  if (next === store.timer.label) {
    labelDraft.value = next
    return
  }
  void store.patchTimerMeta({ label: next })
}

async function copyLaps() {
  if (store.timer.laps.length === 0) return
  const text = store.timer.laps
    .map((lap, idx) => `#${store.timer.laps.length - idx}  ${formatStopwatch(lap)}`)
    .join('\n')
  try {
    await navigator.clipboard.writeText(text)
    void showMessage.success(t('common.copied'))
  } catch {
    // 忽略剪贴板受限错误
  }
}
</script>

<template>
  <base-dialog v-model="opened" :title="t('builtinApps.timer')" width="500px">
    <div class="lemon-widget-dialog-body">
      <div class="lemon-widget-dialog-bar">
        <el-segmented v-model="activeMode" :options="modeOptions" size="small" />
        <widget-pin-button widget-id="timer" />
      </div>

      <div class="lemon-pomo-hero-card">
        <el-progress
          type="circle"
          :percentage="store.timerProgressPercent"
          :width="184"
          :stroke-width="9"
          color="var(--el-color-primary)"
          stroke-linecap="round"
          class="lemon-pomo-progress"
        >
          <div class="lemon-pomo-ring-center">
            <span class="lemon-pomo-time lemon-pomo-time--large">{{ store.timerDisplayText }}</span>
            <span class="lemon-pomo-status">
              {{ isCountdown && store.timer.label ? store.timer.label : t(store.timerStatusKey) }}
            </span>
          </div>
        </el-progress>

        <div v-if="isCountdown" class="lemon-timer-presets lemon-timer-presets--dialog">
          <button
            v-for="mins in quickPresets"
            :key="mins"
            type="button"
            class="lemon-timer-preset-chip lemon-timer-preset-chip--dialog"
            @click="store.applyTimerPreset(mins * 60_000)"
          >
            {{ mins }} {{ t('widgets.pomodoro.unitMinute') }}
          </button>
        </div>

        <div class="lemon-pomo-controls lemon-pomo-controls--dialog">
          <button
            type="button"
            class="lemon-pomo-secondary-btn lemon-pomo-secondary-btn--large"
            :title="t('widgets.pomodoro.reset')"
            :aria-label="t('widgets.pomodoro.reset')"
            @click="store.resetActiveTimer()"
          >
            <el-icon><replay-round /></el-icon>
          </button>
          <button
            type="button"
            class="lemon-pomo-primary-btn lemon-pomo-primary-btn--large"
            @click="store.toggleActiveTimer()"
          >
            <el-icon :size="18">
              <pause-round v-if="store.isTimerActiveRunning" />
              <play-arrow-round v-else />
            </el-icon>
            <span>{{ t(store.timerActionKey) }}</span>
          </button>
          <button
            v-if="isCountdown"
            type="button"
            class="lemon-timer-extra-btn lemon-timer-extra-btn--large"
            :title="t('widgets.timer.addOneMin')"
            :aria-label="t('widgets.timer.addOneMin')"
            @click="store.addTimerMinute()"
          >
            +1m
          </button>
          <button
            v-else
            type="button"
            class="lemon-pomo-secondary-btn lemon-pomo-secondary-btn--large"
            :title="t('widgets.timer.recordLap')"
            :aria-label="t('widgets.timer.recordLap')"
            :disabled="store.stopwatchElapsedMs <= 0"
            @click="store.addStopwatchLap()"
          >
            <el-icon><flag-round /></el-icon>
          </button>
        </div>
      </div>

      <div v-if="!isCountdown" class="lemon-settings-group-card">
        <div class="lemon-settings-group-row">
          <span class="lemon-settings-group-row__label">
            {{ t('widgets.timer.lapRecords') }} ({{ store.timer.laps.length }})
          </span>
          <button
            v-if="store.timer.laps.length > 0"
            type="button"
            class="lemon-widget-text-btn"
            @click="copyLaps"
          >
            <el-icon :size="13"><content-copy-round /></el-icon>
            <span>{{ t('note.copy') }}</span>
          </button>
        </div>
        <div v-if="store.timer.laps.length === 0" class="lemon-todo-empty">
          {{ t('widgets.timer.lapEmpty') }}
        </div>
        <div
          v-for="(lap, idx) in store.timer.laps"
          :key="`${lap}-${idx}`"
          class="lemon-settings-group-row"
        >
          <span class="lemon-settings-group-row__label">
            {{ t('widgets.timer.lapIndex', { index: store.timer.laps.length - idx }) }}
          </span>
          <span class="lemon-timer-lap-value">{{ formatStopwatch(lap) }}</span>
        </div>
      </div>

      <div class="lemon-settings-group-card">
        <template v-if="isCountdown">
          <div class="lemon-settings-group-row">
            <span class="lemon-settings-group-row__label">{{ t('widgets.timer.labelTitle') }}</span>
            <el-input
              v-model="labelDraft"
              size="small"
              class="lemon-timer-label-input"
              :maxlength="40"
              :placeholder="t('widgets.timer.labelPlaceholder')"
              clearable
              @change="commitLabel"
              @blur="commitLabel"
              @clear="commitLabel"
            />
          </div>
          <div class="lemon-settings-group-row">
            <span class="lemon-settings-group-row__label">
              {{ t('widgets.timer.customMinutes') }}
            </span>
            <div class="lemon-settings-group-row__control">
              <el-input-number
                v-model="customMinutes"
                :min="1"
                :max="1440"
                size="small"
                controls-position="right"
                class="lemon-compact-number"
              />
              <span class="lemon-settings-group-row__unit">
                {{ t('widgets.pomodoro.unitMinute') }}
              </span>
            </div>
          </div>
          <div class="lemon-settings-group-row">
            <span class="lemon-settings-group-row__label">
              {{ t('widgets.pomodoro.settingSound') }}
            </span>
            <el-switch
              :model-value="store.timer.soundEnabled"
              :aria-label="t('widgets.pomodoro.settingSound')"
              @update:model-value="store.patchTimerMeta({ soundEnabled: Boolean($event) })"
            />
          </div>
        </template>
        <div class="lemon-settings-group-row">
          <span class="lemon-settings-group-row__label">
            {{ t('widgets.pomodoro.settingKeepInMinimal') }}
          </span>
          <el-switch
            :model-value="store.timer.keepInMinimal"
            :aria-label="t('widgets.pomodoro.settingKeepInMinimal')"
            @update:model-value="store.patchTimerMeta({ keepInMinimal: Boolean($event) })"
          />
        </div>
      </div>
    </div>
  </base-dialog>
</template>
