<script lang="ts" setup>
import '@newtab/styles/clock.scss'
import dayjs from 'dayjs/esm'
import { useTranslation } from 'i18next-vue'

import { CLOCK_WEIGHT_VALUES } from '@/shared/enums'
import { isChinese } from '@/shared/i18n'
import { useSettingsStore } from '@/shared/settings'

import { useSharedDocumentVisibility } from '@newtab/composables/useSharedDocumentVisibility'
import { dayjsLanguage, formatLunarDate } from '@newtab/shared/dayjs'
import { getTimePeriod } from '@newtab/shared/timePeriod'

const { t } = useTranslation('newtab')
const settings = useSettingsStore()
const showLunar = computed(
  () => settings.clock.showDate && settings.clock.showLunar && isChinese.value,
)

function customMeridiem(hours: number) {
  return t(`time.${getTimePeriod(hours)}`)
}

const timeNow = ref(new Date())
const documentVisibility = useSharedDocumentVisibility()
let clockTimer: ReturnType<typeof setTimeout> | undefined

function updateClock() {
  if (clockTimer) clearTimeout(clockTimer)
  if (documentVisibility.value !== 'visible') return

  const now = Date.now()
  timeNow.value = new Date(now)
  const interval = settings.clock.showSeconds || settings.clock.newStyle ? 1000 : 60 * 1000
  // Align with the next wall clock boundary, including after reopening the tab.
  const delay = interval - (now % interval) + 10
  clockTimer = setTimeout(updateClock, delay)
}

watch(
  [() => settings.clock.showSeconds, () => settings.clock.newStyle, documentVisibility],
  updateClock,
  { immediate: true },
)

onUnmounted(() => {
  if (clockTimer) clearTimeout(clockTimer)
})

const currentMinute = computed(() => Math.floor(timeNow.value.getTime() / 60_000) * 60_000)
const minuteTime = computed(() => {
  void dayjsLanguage.value
  return dayjs(currentMinute.value)
})
const formattedTime = computed(() => {
  const now = minuteTime.value
  return {
    hour: now.format(settings.clock.hour12 ? 'h' : 'HH'),
    minute: now.format('mm'),
  }
})
const formattedSecond = computed(() => {
  void dayjsLanguage.value
  return dayjs(timeNow.value).format('ss')
})
const currentHour = computed(() => minuteTime.value.hour())
const meridiemZH = computed(() => customMeridiem(currentHour.value))
const meridiem = computed(() => minuteTime.value.format('A'))
const currentDate = computed(() => minuteTime.value.startOf('day').valueOf())
const formattedDate = computed(() => {
  void dayjsLanguage.value
  const now = dayjs(currentDate.value)
  return {
    weekday: now.format('dddd'),
    date: now.format('LL'),
    lunar: showLunar.value ? formatLunarDate(currentDate.value) : '',
  }
})

const clockClass = computed(() => [settings.clock.newStyle ? 'clock__new' : undefined])
const clockRootStyle = computed(() => ({
  '--clock-opacity': (100 - settings.clock.style.transparency) / 100,
}))
const clockStyle = computed(() => {
  return {
    fontWeight: CLOCK_WEIGHT_VALUES[settings.clock.weight.time],
    fontSize: `min(${settings.clock.size}px, 24vw)`,
    '--clock-time-margin-bottom': settings.clock.showDate
      ? `${5 + settings.clock.dateGap}px`
      : undefined,
  }
})
const dateStyle = computed(() => {
  return {
    fontSize: settings.clock.dateSize + 'px',
    fontWeight: CLOCK_WEIGHT_VALUES[settings.clock.weight.date],
  }
})
</script>

<template>
  <div
    class="clock noselect"
    :class="[
      settings.clock.style.shadow ? 'clock--shadow' : undefined,
      settings.clock.colorfulNum && settings.clock.gradient ? 'clock--gradient' : undefined,
      settings.clock.style.invertColor.light ? ['clock--invert', 'clock--light'] : undefined,
      settings.clock.style.invertColor.night ? ['clock--invert', 'clock--night'] : undefined,
    ]"
    :style="clockRootStyle"
  >
    <div class="clock__time-container" :class="clockClass" :style="clockStyle">
      <div
        :style="[settings.clock.newStyle ? { display: 'flex', alignItems: 'center' } : undefined]"
      >
        <span
          v-if="settings.clock.meridiem.show && !settings.clock.newStyle"
          class="clock__meridiem"
          :class="[settings.clock.meridiem.followSize ? undefined : 'clock__meridiem-small']"
        >
          {{ isChinese ? meridiemZH : meridiem }}
        </span>
        <span class="clock__time">
          <span class="clock__hour">
            {{ formattedTime.hour }}
          </span>
          <span
            class="clock__colon"
            :class="{ 'clock__colon--blinking': settings.clock.style.blink }"
            >:</span
          >
          <span
            class="clock__minute"
            :class="[
              settings.clock.colorfulNum && (!settings.clock.showSeconds || settings.clock.newStyle)
                ? 'colorful'
                : undefined,
            ]"
          >
            {{ formattedTime.minute }}
          </span>
          <template v-if="settings.clock.showSeconds && !settings.clock.newStyle">
            <span
              class="clock__colon"
              :class="{ 'clock__colon--blinking': settings.clock.style.blink }"
              >:</span
            >
            <span
              class="clock__second"
              :class="[settings.clock.colorfulNum ? 'colorful' : undefined]"
            >
              {{ formattedSecond }}
            </span>
          </template>
        </span>
      </div>
      <div class="clock__new-container" v-if="settings.clock.newStyle">
        <span class="clock__second">{{ formattedSecond }}</span>
        <span style="grid-area: meridiem">
          {{ isChinese ? meridiemZH : meridiem }}
        </span>
      </div>
    </div>
    <div v-if="settings.clock.showDate" class="clock__date" :style="dateStyle">
      <span>
        {{ formattedDate.date }}
        {{ formattedDate.weekday }}
      </span>
      <span v-if="showLunar">{{ ` ${formattedDate.lunar}` }}</span>
    </div>
  </div>
</template>
