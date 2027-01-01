<script setup lang="ts">
import { useLocale } from 'element-plus'
import i18next from 'i18next'
import ChevronLeftRound from '~icons/ic/round-chevron-left'
import ChevronRightRound from '~icons/ic/round-chevron-right'
import EventRound from '~icons/ic/round-event'
import KeyboardDoubleArrowLeftRound from '~icons/ic/round-keyboard-double-arrow-left'
import KeyboardDoubleArrowRightRound from '~icons/ic/round-keyboard-double-arrow-right'

import { formatLocalIsoDate } from '@/shared/widgets'

import { isOnlyTouchDevice } from '@newtab/shared/touch'

type PickerView = 'day' | 'month' | 'year'

interface LocaleWithWeekInfo extends Intl.Locale {
  getWeekInfo?: () => { firstDay?: number }
  weekInfo?: { firstDay?: number }
}

interface DayCell {
  iso: string
  day: number
  isOutside: boolean
  isToday: boolean
  isSelected: boolean
  disabled: boolean
}

const props = withDefaults(
  defineProps<{
    placeholder?: string
    ariaLabel?: string
    minYear?: number
    maxYear?: number
  }>(),
  {
    placeholder: '',
    ariaLabel: '',
    minYear: 1000,
    maxYear: 9999,
  },
)

const modelValue = defineModel<string>({ required: true })
const { t: tEl } = useLocale()

const visible = ref(false)
const viewMode = ref<PickerView>('day')
const todayIso = ref(formatLocalIsoDate(new Date()))
const locale = ref(i18next.resolvedLanguage || i18next.language || 'zh-CN')

const popperOptions = {
  modifiers: [{ name: 'preventOverflow', options: { padding: 8, altAxis: true } }],
}

const controlRef = useTemplateRef<HTMLElement>('controlRef')
const panelRef = useTemplateRef<HTMLElement>('panelRef')

function clampYear(year: number): number {
  return Math.min(props.maxYear, Math.max(props.minYear, year))
}

function parseIsoParts(iso: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  if (year < props.minYear || year > props.maxYear || month < 0 || month > 11 || day < 1) {
    return null
  }
  const dt = new Date(year, month, day)
  if (dt.getFullYear() !== year || dt.getMonth() !== month || dt.getDate() !== day) return null
  return { year, month, day }
}

function parseUserDateInput(raw: string): string | null {
  const match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(raw.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  if (year < props.minYear || year > props.maxYear || month < 0 || month > 11 || day < 1) {
    return null
  }
  const dt = new Date(year, month, day)
  if (dt.getFullYear() !== year || dt.getMonth() !== month || dt.getDate() !== day) return null
  return formatLocalIsoDate(dt)
}

function resolveInitialDate() {
  const parsed = parseIsoParts(modelValue.value)
  if (parsed) return parsed
  const now = new Date()
  return { year: clampYear(now.getFullYear()), month: now.getMonth(), day: now.getDate() }
}

const initial = resolveInitialDate()
const viewYear = ref(initial.year)
const viewMonth = ref(initial.month)
const yearPageStart = ref(
  Math.max(props.minYear, Math.min(props.maxYear - 11, Math.floor(initial.year / 10) * 10)),
)
const draftText = ref(modelValue.value)

function syncViewToValue(iso: string) {
  const parsed = parseIsoParts(iso)
  if (!parsed) return
  viewYear.value = parsed.year
  viewMonth.value = parsed.month
}

watch(modelValue, (next) => {
  draftText.value = next
  syncViewToValue(next)
})

function onLanguageChanged(lng: string) {
  locale.value = lng || i18next.resolvedLanguage || 'zh-CN'
}
i18next.on('languageChanged', onLanguageChanged)

function handleWindowKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.stopImmediatePropagation()
  const focusInsidePanel = Boolean(
    panelRef.value && document.activeElement && panelRef.value.contains(document.activeElement),
  )
  visible.value = false
  if (focusInsidePanel) {
    controlRef.value?.focus({ preventScroll: true })
  }
}

watch(visible, (open) => {
  if (open) {
    todayIso.value = formatLocalIsoDate(new Date())
    viewMode.value = 'day'
    syncViewToValue(modelValue.value || todayIso.value)
    window.addEventListener('keydown', handleWindowKeydown, true)
  } else {
    window.removeEventListener('keydown', handleWindowKeydown, true)
  }
})

onBeforeUnmount(() => {
  i18next.off('languageChanged', onLanguageChanged)
  window.removeEventListener('keydown', handleWindowKeydown, true)
})

const selectedParts = computed(() => parseIsoParts(modelValue.value))
const todayParts = computed(() => parseIsoParts(todayIso.value))

const weekStart = computed(() => {
  try {
    const loc = new Intl.Locale(locale.value) as LocaleWithWeekInfo
    const firstDay = loc.getWeekInfo?.()?.firstDay ?? loc.weekInfo?.firstDay
    if (typeof firstDay === 'number' && firstDay >= 1 && firstDay <= 7) {
      return firstDay % 7
    }
  } catch {
    // 非法语言标签时回退为周日
  }
  return 0
})

const weekdays = computed(() => {
  const style = locale.value.startsWith('zh') ? 'narrow' : 'short'
  const fmt = new Intl.DateTimeFormat(locale.value, { weekday: style })
  return Array.from({ length: 7 }, (_, idx) => {
    const dayOfWeek = (weekStart.value + idx) % 7
    return fmt.format(new Date(2024, 0, 7 + dayOfWeek))
  })
})

const monthLabels = computed(() => {
  const fmt = new Intl.DateTimeFormat(locale.value, { month: 'short' })
  return Array.from({ length: 12 }, (_, idx) => fmt.format(new Date(2024, idx, 1)))
})

const yearFirst = computed(() => {
  const parts = new Intl.DateTimeFormat(locale.value, {
    year: 'numeric',
    month: 'short',
  }).formatToParts(new Date(2024, 0, 15))
  const yearIdx = parts.findIndex((p) => p.type === 'year')
  const monthIdx = parts.findIndex((p) => p.type === 'month')
  return yearIdx !== -1 && (monthIdx === -1 || yearIdx < monthIdx)
})

const headerYearLabel = computed(() =>
  new Intl.DateTimeFormat(locale.value, { year: 'numeric' }).format(
    new Date(viewYear.value, 0, 15),
  ),
)

const headerMonthLabel = computed(() => monthLabels.value[viewMonth.value] ?? '')

const yearRangeLabel = computed(() => `${yearPageStart.value} – ${yearPageStart.value + 11}`)

const yearCells = computed(() =>
  Array.from({ length: 12 }, (_, idx) => {
    const year = yearPageStart.value + idx
    return {
      year,
      isCurrent: todayParts.value?.year === year,
      isSelected: selectedParts.value?.year === year,
      disabled: year < props.minYear || year > props.maxYear,
    }
  }),
)

const dayCells = computed<DayCell[]>(() => {
  const firstDayOfWeek = new Date(viewYear.value, viewMonth.value, 1).getDay()
  const leading = (firstDayOfWeek - weekStart.value + 7) % 7
  const cells: DayCell[] = []
  for (let i = 0; i < 42; i++) {
    const dt = new Date(viewYear.value, viewMonth.value, 1 - leading + i)
    const year = dt.getFullYear()
    const month = dt.getMonth()
    const iso = formatLocalIsoDate(dt)
    cells.push({
      iso,
      day: dt.getDate(),
      isOutside: year !== viewYear.value || month !== viewMonth.value,
      isToday: iso === todayIso.value,
      isSelected: iso === modelValue.value,
      disabled: year < props.minYear || year > props.maxYear,
    })
  }
  return cells
})

const canPrevYear = computed(() =>
  viewMode.value === 'year' ? yearPageStart.value > props.minYear : viewYear.value > props.minYear,
)
const canNextYear = computed(() =>
  viewMode.value === 'year'
    ? yearPageStart.value + 11 < props.maxYear
    : viewYear.value < props.maxYear,
)
const canPrevMonth = computed(() => viewYear.value > props.minYear || viewMonth.value > 0)
const canNextMonth = computed(() => viewYear.value < props.maxYear || viewMonth.value < 11)

function shiftMonth(delta: number) {
  const next = new Date(viewYear.value, viewMonth.value + delta, 1)
  const y = next.getFullYear()
  if (y < props.minYear || y > props.maxYear) return
  viewYear.value = y
  viewMonth.value = next.getMonth()
}

function shiftYear(delta: number) {
  if (viewMode.value === 'year') {
    yearPageStart.value = Math.max(
      props.minYear,
      Math.min(props.maxYear - 11, yearPageStart.value + delta * 12),
    )
    return
  }
  viewYear.value = clampYear(viewYear.value + delta)
}

function openYearView() {
  yearPageStart.value = Math.max(
    props.minYear,
    Math.min(props.maxYear - 11, Math.floor(viewYear.value / 10) * 10),
  )
  viewMode.value = 'year'
}

function openMonthView() {
  viewMode.value = 'month'
}

function selectYear(year: number) {
  viewYear.value = clampYear(year)
  viewMode.value = 'month'
}

function selectMonth(monthIndex: number) {
  viewMonth.value = monthIndex
  viewMode.value = 'day'
}

function selectDay(cell: DayCell) {
  if (cell.disabled) return
  modelValue.value = cell.iso
  draftText.value = cell.iso
  visible.value = false
}

function selectToday() {
  const iso = formatLocalIsoDate(new Date())
  todayIso.value = iso
  modelValue.value = iso
  draftText.value = iso
  syncViewToValue(iso)
  visible.value = false
}

function handleDraftInput() {
  const parsed = parseUserDateInput(draftText.value)
  if (parsed) {
    syncViewToValue(parsed)
  }
}

function commitDraft() {
  const parsed = parseUserDateInput(draftText.value)
  if (parsed) {
    modelValue.value = parsed
    draftText.value = parsed
    syncViewToValue(parsed)
  } else {
    draftText.value = modelValue.value
  }
}

function handleInputClick(event: MouseEvent) {
  if (visible.value) {
    event.stopPropagation()
  }
}

function handleInputEnter(event: KeyboardEvent) {
  commitDraft()
  if (visible.value) {
    event.preventDefault()
    visible.value = false
  }
}

// 移动端左右滑切换月份/年份页
let touchStartX = 0
let touchStartY = 0
let touchTracking = false

function handleTouchStart(event: TouchEvent) {
  if (event.touches.length !== 1) {
    touchTracking = false
    return
  }
  const touch = event.touches[0]
  if (!touch) return
  touchStartX = touch.clientX
  touchStartY = touch.clientY
  touchTracking = true
}

function handleTouchEnd(event: TouchEvent) {
  if (!touchTracking) return
  touchTracking = false
  const touch = event.changedTouches[0]
  if (!touch) return
  const dx = touch.clientX - touchStartX
  const dy = touch.clientY - touchStartY
  if (Math.abs(dx) < 44 || Math.abs(dx) <= Math.abs(dy) * 1.4) return
  const step = dx < 0 ? 1 : -1
  if (viewMode.value === 'day') {
    shiftMonth(step)
  } else {
    shiftYear(step)
  }
}
</script>

<template>
  <el-popover
    v-model:visible="visible"
    trigger="click"
    :placement="isOnlyTouchDevice ? 'bottom' : 'bottom-start'"
    :fallback-placements="
      isOnlyTouchDevice
        ? ['top', 'bottom-start', 'top-start']
        : ['top-start', 'bottom-end', 'top-end', 'bottom', 'top']
    "
    :popper-options="popperOptions"
    :show-arrow="false"
    :offset="6"
    :persistent="false"
    width="auto"
    popper-class="lemon-date-picker__popper"
  >
    <template #reference>
      <div
        class="lemon-date-picker__trigger"
        :class="{ 'lemon-date-picker__trigger--open': visible }"
      >
        <el-icon class="lemon-date-picker__icon"><event-round /></el-icon>
        <button
          v-if="isOnlyTouchDevice"
          ref="controlRef"
          type="button"
          class="lemon-date-picker__value-btn"
          :class="{ 'lemon-date-picker__value-btn--placeholder': !modelValue }"
          :aria-label="ariaLabel || placeholder || tEl('el.datepicker.selectDate')"
          aria-haspopup="dialog"
          :aria-expanded="visible"
        >
          {{ modelValue || placeholder }}
        </button>
        <input
          v-else
          ref="controlRef"
          v-model="draftText"
          type="text"
          class="lemon-date-picker__input"
          :placeholder="placeholder || 'YYYY-MM-DD'"
          :aria-label="ariaLabel || placeholder || tEl('el.datepicker.selectDate')"
          aria-haspopup="dialog"
          :aria-expanded="visible"
          maxlength="10"
          autocomplete="off"
          spellcheck="false"
          @click="handleInputClick"
          @input="handleDraftInput"
          @blur="commitDraft"
          @keydown.enter="handleInputEnter"
        />
      </div>
    </template>

    <div
      ref="panelRef"
      class="lemon-date-picker__panel noselect"
      role="dialog"
      :aria-label="ariaLabel || tEl('el.datepicker.selectDate')"
    >
      <div class="lemon-date-picker__header">
        <div class="lemon-date-picker__nav-group">
          <button
            type="button"
            class="lemon-date-picker__nav-btn"
            :disabled="!canPrevYear"
            :aria-label="tEl('el.datepicker.prevYear')"
            @click="shiftYear(-1)"
          >
            <el-icon><keyboard-double-arrow-left-round /></el-icon>
          </button>
          <button
            v-if="viewMode === 'day'"
            type="button"
            class="lemon-date-picker__nav-btn"
            :disabled="!canPrevMonth"
            :aria-label="tEl('el.datepicker.prevMonth')"
            @click="shiftMonth(-1)"
          >
            <el-icon><chevron-left-round /></el-icon>
          </button>
        </div>

        <div class="lemon-date-picker__title-group">
          <template v-if="viewMode === 'day'">
            <template v-if="yearFirst">
              <button type="button" class="lemon-date-picker__title-btn" @click="openYearView">
                {{ headerYearLabel }}
              </button>
              <button type="button" class="lemon-date-picker__title-btn" @click="openMonthView">
                {{ headerMonthLabel }}
              </button>
            </template>
            <template v-else>
              <button type="button" class="lemon-date-picker__title-btn" @click="openMonthView">
                {{ headerMonthLabel }}
              </button>
              <button type="button" class="lemon-date-picker__title-btn" @click="openYearView">
                {{ headerYearLabel }}
              </button>
            </template>
          </template>
          <button
            v-else-if="viewMode === 'month'"
            type="button"
            class="lemon-date-picker__title-btn"
            @click="openYearView"
          >
            {{ headerYearLabel }}
          </button>
          <button
            v-else
            type="button"
            class="lemon-date-picker__title-btn"
            @click="viewMode = 'day'"
          >
            {{ yearRangeLabel }}
          </button>
        </div>

        <div class="lemon-date-picker__nav-group">
          <button
            v-if="viewMode === 'day'"
            type="button"
            class="lemon-date-picker__nav-btn"
            :disabled="!canNextMonth"
            :aria-label="tEl('el.datepicker.nextMonth')"
            @click="shiftMonth(1)"
          >
            <el-icon><chevron-right-round /></el-icon>
          </button>
          <button
            type="button"
            class="lemon-date-picker__nav-btn"
            :disabled="!canNextYear"
            :aria-label="tEl('el.datepicker.nextYear')"
            @click="shiftYear(1)"
          >
            <el-icon><keyboard-double-arrow-right-round /></el-icon>
          </button>
        </div>
      </div>

      <div
        class="lemon-date-picker__body"
        @touchstart.passive="handleTouchStart"
        @touchend.passive="handleTouchEnd"
      >
        <template v-if="viewMode === 'day'">
          <div class="lemon-date-picker__weekdays" aria-hidden="true">
            <span v-for="(label, idx) in weekdays" :key="idx" class="lemon-date-picker__weekday">
              {{ label }}
            </span>
          </div>
          <div class="lemon-date-picker__days">
            <button
              v-for="cell in dayCells"
              :key="cell.iso"
              type="button"
              class="lemon-date-picker__day"
              :class="{
                'lemon-date-picker__day--outside': cell.isOutside,
                'lemon-date-picker__day--today': cell.isToday,
                'lemon-date-picker__day--selected': cell.isSelected,
              }"
              :disabled="cell.disabled"
              :aria-pressed="cell.isSelected"
              :aria-label="cell.iso"
              @click="selectDay(cell)"
            >
              {{ cell.day }}
            </button>
          </div>
        </template>

        <div v-else-if="viewMode === 'month'" class="lemon-date-picker__grid">
          <button
            v-for="(label, idx) in monthLabels"
            :key="idx"
            type="button"
            class="lemon-date-picker__cell"
            :class="{
              'lemon-date-picker__cell--current':
                todayParts?.year === viewYear && todayParts?.month === idx,
              'lemon-date-picker__cell--selected':
                selectedParts?.year === viewYear && selectedParts?.month === idx,
            }"
            @click="selectMonth(idx)"
          >
            {{ label }}
          </button>
        </div>

        <div v-else class="lemon-date-picker__grid">
          <button
            v-for="cell in yearCells"
            :key="cell.year"
            type="button"
            class="lemon-date-picker__cell"
            :class="{
              'lemon-date-picker__cell--current': cell.isCurrent,
              'lemon-date-picker__cell--selected': cell.isSelected,
            }"
            :disabled="cell.disabled"
            @click="selectYear(cell.year)"
          >
            {{ cell.year }}
          </button>
        </div>
      </div>

      <div class="lemon-date-picker__footer">
        <span class="lemon-date-picker__preview">{{ modelValue }}</span>
        <button type="button" class="lemon-date-picker__today-btn" @click="selectToday">
          {{ tEl('el.datepicker.today') }}
        </button>
      </div>
    </div>
  </el-popover>
</template>
