<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

import { CLOCK_WEIGHT_VALUES, ClockWeight } from '@/shared/enums'
import { isChinese } from '@/shared/i18n'
import { useSettingsStore } from '@/shared/settings'
import { CLOCK_DATE_GAP_RANGE, TRANSPARENCY_RANGE } from '@/shared/settings/constraints'

import SettingsNumberSlider from './SettingsNumberSlider.vue'
import SettingsSection from './SettingsSection.vue'
import SettingsSwitch from './SettingsSwitch.vue'

const { t } = useTranslation('settings')

const settings = useSettingsStore()

const weightOptions = (
  [
    [ClockWeight.Normal, 'clock.weight.normal'],
    [ClockWeight.Medium, 'clock.weight.medium'],
    [ClockWeight.Bold, 'clock.weight.bold'],
    [ClockWeight.ExtraBold, 'clock.weight.extraBold'],
    [ClockWeight.Heavy, 'clock.weight.heavy'],
    [ClockWeight.Black, 'clock.weight.black'],
  ] as const
).map(([value, label]) => ({ value, label, weight: CLOCK_WEIGHT_VALUES[value] }))

function handleNewStyleChange(val: string | number | boolean) {
  if (val as boolean) {
    settings.clock.meridiem.show = true
    settings.clock.meridiem.followSize = false
    settings.clock.showSeconds = true
    settings.clock.hour12 = true
  }
}
</script>

<template>
  <div class="settings-page-grid">
    <SettingsSection section="display" grid mobile-open>
      <SettingsSwitch
        data-setting-id="clock.enabled"
        class="settings-control-wide"
        v-model="settings.clock.enabled"
        :label="t('newtab:common.enable')"
      />
      <template v-if="settings.clock.enabled">
        <SettingsSwitch
          data-setting-id="clock.newStyle"
          class="settings__item--with-note settings-control-wide"
          v-model="settings.clock.newStyle"
          @change="handleNewStyleChange"
          :label="t('clock.newStyle')"
          :note="t('clock.newStyleDesc')"
        />
        <SettingsSwitch
          data-setting-id="clock.hour12"
          v-model="settings.clock.hour12"
          :label="t('clock.hour12')"
        />
        <SettingsSwitch
          data-setting-id="clock.showDate"
          v-model="settings.clock.showDate"
          :label="t('clock.showDate')"
        />
        <SettingsSwitch
          v-if="settings.clock.showDate && isChinese"
          data-setting-id="clock.showLunar"
          v-model="settings.clock.showLunar"
          :label="t('clock.showLunar')"
        />
        <SettingsSwitch
          data-setting-id="clock.showSeconds"
          v-model="settings.clock.showSeconds"
          :disabled="settings.clock.newStyle"
          :disabled-tip="t('clock.newStyleDisabledTip')"
          :label="t('clock.showSeconds')"
          :tip="t('clock.secondsTip')"
        />
        <SettingsSwitch
          data-setting-id="clock.meridiemShow"
          v-model="settings.clock.meridiem.show"
          :disabled="settings.clock.newStyle"
          :disabled-tip="t('clock.newStyleDisabledTip')"
          :label="t('clock.meridiem.show')"
        />
        <SettingsSwitch
          data-setting-id="clock.meridiemFollowSize"
          v-model="settings.clock.meridiem.followSize"
          :disabled="!settings.clock.meridiem.show || settings.clock.newStyle"
          :disabled-tip="
            settings.clock.newStyle
              ? t('clock.newStyleDisabledTip')
              : t('common.enableOptionFirstTip', { option: t('clock.meridiem.show') })
          "
          :label="t('clock.meridiem.followSize')"
        />
      </template>
    </SettingsSection>

    <SettingsSection v-if="settings.clock.enabled" section="appearance" grid>
      <SettingsNumberSlider
        data-setting-id="clock.size"
        v-model="settings.clock.size"
        :min="30"
        :max="200"
        :label="t('clock.size.title')"
      />
      <SettingsNumberSlider
        data-setting-id="clock.dateSize"
        v-model="settings.clock.dateSize"
        :min="10"
        :max="50"
        :label="t('clock.dateSize')"
      />
      <SettingsNumberSlider
        data-setting-id="clock.dateGap"
        class="settings-control-wide"
        v-model="settings.clock.dateGap"
        :min="CLOCK_DATE_GAP_RANGE[0]"
        :max="CLOCK_DATE_GAP_RANGE[1]"
        :label="t('clock.dateGap')"
      />
      <SettingsNumberSlider
        data-setting-id="clock.transparency"
        class="settings-control-wide"
        v-model="settings.clock.style.transparency"
        :min="TRANSPARENCY_RANGE[0]"
        :max="TRANSPARENCY_RANGE[1]"
        :label="t('clock.transparency')"
      />
      <div data-setting-id="clock.weightTime" class="settings__item settings__item--horizontal">
        <div class="settings__label">{{ t('clock.weight.title') }}</div>
        <el-select
          v-model="settings.clock.weight.time"
          style="width: 120px"
          popper-class="settings-item-popper"
          :show-arrow="false"
        >
          <el-option
            v-for="item in weightOptions"
            :key="item.value"
            :label="t(item.label)"
            :value="item.value"
          >
            <span style="float: left">{{ t(item.label) }}</span>
            <span
              style="
                float: right;
                margin-left: 10px;
                font-size: 11px;
                color: var(--el-text-color-secondary);
              "
            >
              {{ item.weight }}
            </span>
          </el-option>
        </el-select>
      </div>
      <div data-setting-id="clock.weightDate" class="settings__item settings__item--horizontal">
        <div class="settings__label">{{ t('clock.weight.dateTitle') }}</div>
        <el-select
          v-model="settings.clock.weight.date"
          style="width: 120px"
          popper-class="settings-item-popper"
          :show-arrow="false"
        >
          <el-option
            v-for="item in weightOptions"
            :key="item.value"
            :label="t(item.label)"
            :value="item.value"
          />
        </el-select>
      </div>
      <SettingsSwitch
        data-setting-id="clock.colorfulNum"
        v-model="settings.clock.colorfulNum"
        :label="t('clock.colorful')"
      />
      <SettingsSwitch
        v-if="settings.clock.colorfulNum"
        data-setting-id="clock.gradient"
        class="settings__item--nested"
        v-model="settings.clock.gradient"
        :label="t('clock.gradient')"
      />
      <SettingsSwitch
        data-setting-id="clock.shadow"
        v-model="settings.clock.style.shadow"
        :label="t('clock.shadow')"
      />
      <SettingsSwitch
        data-setting-id="clock.blink"
        v-model="settings.clock.style.blink"
        :label="t('clock.blink')"
        :tip="t('clock.blinkingTip')"
      />
    </SettingsSection>
  </div>
</template>
