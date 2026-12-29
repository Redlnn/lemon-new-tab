<script setup lang="ts">
import '@newtab/styles/widgets.scss'
import '@newtab/styles/widgetDialogs.scss'
import { useTranslation } from 'i18next-vue'
import AddRound from '~icons/ic/round-add'
import CheckRound from '~icons/ic/round-check'
import CloseRound from '~icons/ic/round-close'
import DeleteOutlineRound from '~icons/ic/round-delete-outline'
import EditRound from '~icons/ic/round-edit'
import EventRound from '~icons/ic/round-event'
import PushPinRound from '~icons/ic/round-push-pin'

import {
  COUNTDOWN_COLORS,
  COUNTDOWN_TRAY_MAX_OPTIONS,
  formatLocalIsoDate,
  isValidLocalIsoDate,
  type CountdownTrayMaxCount,
} from '@/shared/widgets'

import { isOnlyTouchDevice } from '@newtab/shared/touch'

import BaseDialog from '../BaseDialog.vue'

import {
  formatCountdownPrefixKey,
  useWidgetsStore,
  type CountdownViewItem,
} from './composables/useWidgetsState'
import WidgetPinButton from './WidgetPinButton.vue'

const opened = defineModel<boolean>({ required: true })
const { t } = useTranslation()
const store = useWidgetsStore()

const defaultTargetDate = () => {
  const now = new Date()
  return formatLocalIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7))
}

const filterMode = ref<'all' | 'upcoming' | 'past'>('all')
const editingId = ref<string | null>(null)
const formTitle = ref('')
const formDate = ref(defaultTargetDate())
const formRepeatYearly = ref(false)
const formColor = ref<string>(COUNTDOWN_COLORS[0])

function isDisabledDate(date: Date): boolean {
  const year = date.getFullYear()
  return year < 1000 || year > 9999
}

onMounted(() => {
  void store.init(true)
})

const filterOptions = computed(() => [
  { label: `${t('widgets.todo.filterAll')} (${store.orderedCountdowns.length})`, value: 'all' },
  { label: t('widgets.countdown.filterUpcoming'), value: 'upcoming' },
  { label: t('widgets.countdown.filterPast'), value: 'past' },
])

const trayMaxCountOptions = computed(() =>
  COUNTDOWN_TRAY_MAX_OPTIONS.map((value) => ({
    label: value === 0 ? t('widgets.todo.filterAll') : String(value),
    value,
  })),
)

const filteredItems = computed(() =>
  store.orderedCountdowns.filter((item) => {
    if (filterMode.value === 'upcoming') return item.info.kind !== 'past'
    if (filterMode.value === 'past') return item.info.kind === 'past'
    return true
  }),
)

function resetForm() {
  editingId.value = null
  formTitle.value = ''
  formDate.value = defaultTargetDate()
  formRepeatYearly.value = false
  formColor.value = COUNTDOWN_COLORS[0]
}

function startEdit(item: CountdownViewItem) {
  editingId.value = item.id
  formTitle.value = item.title
  formDate.value = item.date
  formRepeatYearly.value = Boolean(item.repeatYearly)
  formColor.value = item.color
}

async function handleSubmit() {
  const title = formTitle.value.trim()
  if (!title || !formDate.value || !isValidLocalIsoDate(formDate.value)) return
  if (editingId.value) {
    const updated = await store.editCountdown(editingId.value, {
      title,
      date: formDate.value,
      repeatYearly: formRepeatYearly.value,
      color: formColor.value,
    })
    if (updated) resetForm()
    return
  }
  const created = await store.addCountdown({
    title,
    date: formDate.value,
    repeatYearly: formRepeatYearly.value,
    color: formColor.value,
  })
  if (created) {
    formTitle.value = ''
    formRepeatYearly.value = false
  }
}

async function handleDelete(id: string) {
  if (editingId.value === id) resetForm()
  await store.removeCountdown(id)
}
</script>

<template>
  <base-dialog v-model="opened" :title="t('builtinApps.countdown')" width="560px">
    <div class="lemon-widget-dialog-body">
      <div class="lemon-widget-dialog-bar">
        <el-segmented v-model="filterMode" :options="filterOptions" size="small" />
        <widget-pin-button widget-id="countdown" />
      </div>

      <form class="lemon-countdown-composer" @submit.prevent="handleSubmit">
        <div class="lemon-countdown-composer__row">
          <input
            v-model="formTitle"
            type="text"
            class="lemon-todo-composer__input"
            :placeholder="t('widgets.countdown.titlePlaceholder')"
            :aria-label="t('widgets.countdown.titlePlaceholder')"
          />
          <el-button
            v-if="editingId"
            round
            class="lemon-todo-composer__submit"
            :aria-label="t('common.cancel')"
            @click="resetForm"
          >
            <el-icon><close-round /></el-icon>
          </el-button>
          <el-button type="primary" round native-type="submit" class="lemon-todo-composer__submit">
            <el-icon>
              <check-round v-if="editingId" />
              <add-round v-else />
            </el-icon>
            <span>{{ editingId ? t('common.save') : t('builtinApps.add') }}</span>
          </el-button>
        </div>
        <div class="lemon-countdown-composer__meta">
          <el-date-picker
            v-model="formDate"
            type="date"
            size="small"
            format="YYYY-MM-DD"
            value-format="YYYY-MM-DD"
            placement="bottom-start"
            :clearable="false"
            :editable="!isOnlyTouchDevice"
            :disabled-date="isDisabledDate"
            :placeholder="t('widgets.countdown.dateLabel')"
            :aria-label="t('widgets.countdown.dateLabel')"
            class="lemon-countdown-date-picker"
            popper-class="lemon-countdown-date-popper"
          />
          <span class="lemon-countdown-repeat-toggle">
            <el-checkbox v-model="formRepeatYearly" size="small">
              {{ t('widgets.countdown.repeatYearly') }}
            </el-checkbox>
          </span>
          <div
            class="lemon-countdown-colors"
            role="radiogroup"
            :aria-label="t('widgets.countdown.colorLabel')"
          >
            <button
              v-for="(color, idx) in COUNTDOWN_COLORS"
              :key="color"
              type="button"
              role="radio"
              class="lemon-countdown-color-dot"
              :class="{ 'lemon-countdown-color-dot--active': formColor === color }"
              :style="{ '--cd-dot-color': color }"
              :aria-label="`${t('widgets.countdown.colorLabel')} ${idx + 1}`"
              :aria-checked="formColor === color"
              @click="formColor = color"
            ></button>
          </div>
        </div>
      </form>

      <div v-if="filteredItems.length === 0" class="lemon-todo-empty-card">
        <el-icon :size="36" class="lemon-todo-empty-card__icon"><event-round /></el-icon>
        <div class="lemon-todo-empty-card__title">{{ t('widgets.countdown.empty') }}</div>
        <div class="lemon-todo-empty-card__hint">{{ t('widgets.countdown.emptyHint') }}</div>
      </div>

      <div v-else class="lemon-settings-group-card">
        <div
          v-for="item in filteredItems"
          :key="item.id"
          class="lemon-countdown-dialog-row"
          :style="{ '--cd-accent': item.color }"
        >
          <span class="lemon-countdown-item__dot lemon-countdown-item__dot--large"></span>
          <div class="lemon-todo-content">
            <div class="lemon-countdown-dialog-title">
              <span>{{ item.title }}</span>
              <span v-if="item.repeatYearly" class="lemon-countdown-repeat-badge">
                {{ t('widgets.countdown.yearlyBadge') }}
              </span>
            </div>
            <div class="lemon-todo-meta">{{ item.info.targetDateIso }}</div>
          </div>

          <div class="lemon-countdown-dialog-metric">
            <template v-if="item.info.kind === 'today'">
              <span class="lemon-countdown-dialog-days">{{ t('widgets.countdown.today') }}</span>
            </template>
            <template v-else>
              <span class="lemon-countdown-dialog-prefix">
                {{ t(formatCountdownPrefixKey(item.info.kind)) }}
              </span>
              <span class="lemon-countdown-dialog-days">{{ item.info.days }}</span>
              <span class="lemon-countdown-dialog-prefix">{{
                t('widgets.countdown.dayUnit')
              }}</span>
            </template>
          </div>

          <div class="lemon-widget-actions">
            <button
              type="button"
              class="lemon-widget-icon-btn"
              :class="{ 'lemon-widget-icon-btn--active': editingId === item.id }"
              :title="t('common.edit')"
              :aria-label="t('common.edit')"
              @click="startEdit(item)"
            >
              <el-icon><edit-round /></el-icon>
            </button>
            <button
              type="button"
              class="lemon-widget-icon-btn"
              :class="{ 'lemon-widget-icon-btn--active': item.pinned }"
              :title="
                item.pinned ? t('widgets.countdown.unpinCover') : t('widgets.countdown.pinCover')
              "
              :aria-label="
                item.pinned ? t('widgets.countdown.unpinCover') : t('widgets.countdown.pinCover')
              "
              :aria-pressed="Boolean(item.pinned)"
              @click="store.setHeroCountdown(item.id)"
            >
              <el-icon><push-pin-round /></el-icon>
            </button>
            <button
              type="button"
              class="lemon-widget-icon-btn"
              :title="t('common.delete')"
              :aria-label="t('common.delete')"
              @click="handleDelete(item.id)"
            >
              <el-icon><delete-outline-round /></el-icon>
            </button>
          </div>
        </div>
      </div>

      <div class="lemon-settings-group-card">
        <div class="lemon-settings-group-row">
          <span class="lemon-settings-group-row__label">
            {{ t('widgets.countdown.settingTrayMultiple') }}
          </span>
          <el-switch
            :model-value="store.countdownTray.showMultiple"
            :aria-label="t('widgets.countdown.settingTrayMultiple')"
            @update:model-value="store.patchCountdownTraySettings({ showMultiple: Boolean($event) })"
          />
        </div>
        <div v-if="store.countdownTray.showMultiple" class="lemon-settings-group-row">
          <span class="lemon-settings-group-row__label">
            {{ t('widgets.countdown.settingTrayMaxCount') }}
          </span>
          <el-segmented
            :model-value="store.countdownTray.maxCount"
            :options="trayMaxCountOptions"
            size="small"
            @update:model-value="
              store.patchCountdownTraySettings({ maxCount: $event as CountdownTrayMaxCount })
            "
          />
        </div>
        <div
          v-if="store.countdownTray.showMultiple && store.hasCustomCountdownTrayOrder"
          class="lemon-settings-group-row"
        >
          <span class="lemon-settings-group-row__label">
            {{ t('widgets.countdown.settingTrayOrder') }}
          </span>
          <button
            type="button"
            class="lemon-widget-text-btn"
            @click="store.resetTrayCountdownOrder()"
          >
            {{ t('widgets.countdown.resetTrayOrder') }}
          </button>
        </div>
      </div>
    </div>
  </base-dialog>
</template>
