<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

import { ClockWeight } from '@/shared/enums'
import { isChinese } from '@/shared/i18n'
import { useSettingsStore } from '@/shared/settings'

import SettingsNumberSlider from './SettingsNumberSlider.vue'
import SettingsSection from './SettingsSection.vue'
import SettingsSwitch from './SettingsSwitch.vue'

const { t } = useTranslation('settings')

const settings = useSettingsStore()

const weightOptions = [
  {
    value: ClockWeight.Normal,
    label: 'clock.weight.normal',
    weight: 400,
  },
  {
    value: ClockWeight.Medium,
    label: 'clock.weight.medium',
    weight: 500,
  },
  {
    value: ClockWeight.Bold,
    label: 'clock.weight.bold',
    weight: 600,
  },
  {
    value: ClockWeight.ExtraBold,
    label: 'clock.weight.extraBold',
    weight: 700,
  },
  {
    value: ClockWeight.Heavy,
    label: 'clock.weight.heavy',
    weight: 800,
  },
  {
    value: ClockWeight.Black,
    label: 'clock.weight.black',
    weight: 900,
  },
]

function handleNewStyleChange(val: string | number | boolean) {
  if (val as boolean) {
    settings.clock.meridiem.show = true
    settings.clock.meridiem.followSize = false
    settings.clock.showSeconds = true
    settings.clock.hour12 = true
  }
}

function formatTransparency(value: number) {
  return `${value}%`
}
</script>
<template>
  <div class="settings-page-grid">
    <SettingsSection section="display" grid mobile-open>
      <SettingsSwitch
        class="settings-control-wide"
        v-model="settings.clock.enabled"
        :label="t('newtab:common.enable')"
      />
      <template v-if="settings.clock.enabled">
        <SettingsSwitch
          class="settings__item--with-note settings-control-wide"
          v-model="settings.clock.newStyle"
          @change="handleNewStyleChange"
          :label="t('clock.newStyle')"
          :note="t('clock.newStyleDesc')"
        />
        <SettingsSwitch v-model="settings.clock.hour12" :label="t('clock.hour12')" />
        <SettingsSwitch v-model="settings.clock.showDate" :label="t('clock.showDate')" />
        <SettingsSwitch
          v-if="settings.clock.showDate && isChinese"
          v-model="settings.clock.showLunar"
          :label="t('clock.showLunar')"
        />
        <SettingsSwitch
          class="settings__item--with-note"
          v-model="settings.clock.showSeconds"
          :disabled="settings.clock.newStyle"
          :label="t('clock.showSeconds')"
          :note="t('clock.secondsTip')"
        />
        <SettingsSwitch
          v-model="settings.clock.meridiem.show"
          :disabled="settings.clock.newStyle"
          :label="t('clock.meridiem.show')"
        />
        <SettingsSwitch
          v-model="settings.clock.meridiem.followSize"
          :disabled="!settings.clock.meridiem.show || settings.clock.newStyle"
          :label="t('clock.meridiem.followSize')"
        />
      </template>
    </SettingsSection>

    <SettingsSection v-if="settings.clock.enabled" section="appearance" grid>
      <SettingsNumberSlider
        v-model="settings.clock.size"
        :min="30"
        :max="200"
        :label="t('clock.size.title')"
      />
      <SettingsNumberSlider
        v-model="settings.clock.dateSize"
        :min="10"
        :max="50"
        :label="t('clock.dateSize')"
      />
      <div class="settings__item settings__item--horizontal">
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
      <div class="settings__item settings__item--horizontal">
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
      <SettingsSwitch v-model="settings.clock.colorfulNum" :label="t('clock.colorful')" />
      <SettingsSwitch
        v-if="settings.clock.colorfulNum"
        class="settings__item--nested"
        v-model="settings.clock.gradient"
        :label="t('clock.gradient')"
      />
      <SettingsSwitch v-model="settings.clock.style.shadow" :label="t('clock.shadow')" />
      <div class="settings__item settings__item--vertical">
        <div class="settings__label">{{ t('clock.transparency') }}</div>
        <el-slider
          v-model="settings.clock.style.transparency"
          :max="95"
          :step="1"
          :format-tooltip="formatTransparency"
        />
      </div>
      <SettingsSwitch
        class="settings__item--with-note"
        v-model="settings.clock.style.blink"
        :label="t('clock.blink')"
        :note="t('clock.blinkingTip')"
      />
    </SettingsSection>
  </div>
</template>
