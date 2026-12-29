<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

import { isChinese } from '@/shared/i18n'
import { useSettingsStore } from '@/shared/settings'
import { YIYAN_BOTTOM_OFFSET_RANGE } from '@/shared/settings/constraints'

import { isProviderKey, yiyanProviders } from '@newtab/shared/yiyan'

import SettingsNumberSlider from './SettingsNumberSlider.vue'
import SettingsSection from './SettingsSection.vue'
import SettingsSwitch from './SettingsSwitch.vue'

const { t } = useTranslation('ext')

const settings = useSettingsStore()
const quickLinksScrollEnabled = computed(
  () => settings.quickLinks.enabled && settings.quickLinks.useScroll,
)

const currentProviderNote = computed(() => {
  if (isProviderKey(settings.yiyan.provider)) {
    return yiyanProviders[settings.yiyan.provider].note
  }
  return null
})
</script>

<template>
  <div class="settings-page-grid">
    <SettingsSection section="general" grid mobile-open>
      <SettingsSwitch
        data-setting-id="yiyan.enabled"
        class="settings-control-wide"
        v-model="settings.yiyan.enabled"
        :label="t('newtab:common.enable')"
      />
      <el-alert
        v-if="!isChinese"
        :title="t('yiyan.description')"
        type="info"
        show-icon
        :closable="false"
      />
      <template v-if="settings.yiyan.enabled">
        <SettingsSwitch
          data-setting-id="yiyan.alwaysShow"
          v-model="settings.yiyan.alwaysShow"
          :label="t('yiyan.alwaysShow')"
          :tip="t('yiyan.normalyShowTip')"
        />
        <SettingsSwitch
          data-setting-id="yiyan.shadow"
          v-model="settings.yiyan.style.shadow"
          :label="t('yiyan.shadow')"
        />
        <div class="settings-control-wide">
          <SettingsNumberSlider
            data-setting-id="yiyan.bottomOffset"
            v-model="settings.yiyan.bottomOffset"
            :min="YIYAN_BOTTOM_OFFSET_RANGE[0]"
            :max="YIYAN_BOTTOM_OFFSET_RANGE[1]"
            :disabled="quickLinksScrollEnabled"
            :label="`${t('yiyan.bottomOffset')} (px)`"
          />
          <p v-if="quickLinksScrollEnabled" class="settings__item-note">
            {{ t('yiyan.bottomOffsetScrollNote') }}
          </p>
        </div>
      </template>
    </SettingsSection>

    <SettingsSection v-if="settings.yiyan.enabled" section="source">
      <div
        data-setting-id="yiyan.provider"
        class="settings__item settings__item--horizontal settings__item--with-note"
      >
        <div class="settings__label">{{ t('yiyan.provider') }}</div>
        <el-select
          v-model="settings.yiyan.provider"
          style="width: 180px"
          fit-input-width
          :show-arrow="false"
        >
          <el-option
            v-for="(provider, key) in yiyanProviders"
            :key="key"
            :label="t(provider.nameKey)"
            :value="key"
          />
          <el-option :label="t('yiyan.providers.custom.name')" value="custom" />
        </el-select>
        <p v-if="currentProviderNote" class="settings__item-note">
          {{ t(currentProviderNote) }}
        </p>
      </div>
      <template v-if="settings.yiyan.provider === 'custom'">
        <div data-setting-id="yiyan.customLines" class="settings__item settings__item--vertical">
          <div class="settings__label">{{ t('yiyan.customLinesLabel') }}</div>
          <el-input
            class="yiyan-textarea"
            v-model="settings.yiyan.customLines"
            type="textarea"
            :rows="6"
            :placeholder="t('yiyan.customLinesPlaceholder')"
          />
          <p class="settings__item-note">{{ t('yiyan.customLinesNote') }}</p>
        </div>
      </template>
    </SettingsSection>
  </div>
</template>

<style lang="scss">
.yiyan-textarea {
  .el-textarea__inner {
    padding: 10px 15px;
    margin: 8px 0;
    white-space: nowrap;
  }
}
</style>
