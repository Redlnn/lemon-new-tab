<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'

import { useTranslation } from 'i18next-vue'

import { QuickLinksHoverAnim } from '@/shared/enums'
import { IS_CHROMIUM } from '@/shared/env'
import { platformCapabilities } from '@/shared/platform/capabilities'
import { useEffectiveSettings, useSettingsStore } from '@/shared/settings'

import DockReplacementSwitch from '../components/DockReplacementSwitch.vue'
import FallbackIconSwitch from '../components/FallbackIconSwitch.vue'
import QuickLinksGroupingSettings from '../components/QuickLinksGroupingSettings.vue'
import RestoreTopSitesSetting from '../components/RestoreTopSitesSetting.vue'
import ShowCustomLinksSwitch from '../components/ShowCustomLinksSwitch.vue'
import SyncAvailabilityIcon from '../components/SyncAvailabilityIcon.vue'

import SettingsNumberSlider from './SettingsNumberSlider.vue'
import SettingsSection from './SettingsSection.vue'
import SettingsSwitch from './SettingsSwitch.vue'

const { t } = useTranslation('settings')
const isNarrowScreen = useMediaQuery('(width < 599px)')

const settings = useSettingsStore()
const effective = useEffectiveSettings()

function handleUseScrollChange(enabled: boolean | string | number) {
  settings.quickLinks.useScroll = Boolean(enabled)
  settings.quickLinks.paging = !enabled
}

const alertType = computed(() => (settings.theme.colorfulMode ? 'primary' : 'info'))
const hasCustomLinks = computed(
  () => settings.quickLinks.grouping || effective.quickLinksShowCustomLinks.value,
)
const hoverAnimOptions = computed(() => [
  { label: t('quickLinks.hoverAnim.none'), value: QuickLinksHoverAnim.None },
  { label: t('quickLinks.hoverAnim.scale'), value: QuickLinksHoverAnim.Scale },
  { label: t('quickLinks.hoverAnim.float'), value: QuickLinksHoverAnim.Float },
])
</script>

<template>
  <div class="settings-page-grid">
    <SettingsSection section="general" grid mobile-open>
      <SettingsSwitch
        class="settings-control-wide"
        v-model="settings.quickLinks.enabled"
        :disabled="settings.dock.replaceQuickLinks"
        :disabled-tip="t('common.disableOptionFirstTip', { option: t('dock.replaceQuickLinks') })"
        :label="t('newtab:common.enable')"
      />
      <DockReplacementSwitch />
      <template v-if="settings.quickLinks.enabled">
        <SettingsSwitch
          v-model="settings.quickLinks.showOnSearchFocus"
          :label="t('quickLinks.showOnSearchFocus')"
        />
        <ShowCustomLinksSwitch
          v-if="platformCapabilities.topSites"
          :model-value="effective.quickLinksShowCustomLinks.value"
          :disabled="effective.quickLinksShowCustomLinks.value && !effective.quickLinksTopSites.value"
          :disabled-tip="t('quickLinks.atLeastOneSourceTip')"
          @update:model-value="(value) => (settings.quickLinks.showCustomLinks = value)"
        />
        <SettingsSwitch
          v-if="platformCapabilities.topSites"
          v-model="settings.quickLinks.topSites"
          :disabled="effective.quickLinksTopSites.value && !hasCustomLinks"
          :disabled-tip="t('quickLinks.atLeastOneSourceTip')"
          :label="t('quickLinks.topSites')"
        />
        <QuickLinksGroupingSettings />
      </template>
      <el-alert v-if="settings.quickLinks.enabled" :type="alertType" show-icon :closable="false">
        <p style="margin: 0.5em 0">
          {{ platformCapabilities.remoteFavicons ? '1. ' : '' }}{{ t('quickLinks.tip') }}
        </p>
        <p v-if="platformCapabilities.remoteFavicons" style="margin: 0.5em 0">
          2. {{ t('quickLinks.iconCacheTip') }}
          <SyncAvailabilityIcon catalog-key="userIcons" />
        </p>
      </el-alert>
    </SettingsSection>

    <SettingsSection v-if="settings.quickLinks.enabled" section="behavior" grid>
      <div
        class="settings__item settings__item--horizontal settings__item--with-note settings-control-wide"
      >
        <div class="settings__label">{{ t('quickLinks.navigationMode') }}</div>
        <el-switch
          :model-value="settings.quickLinks.useScroll"
          :active-text="t('quickLinks.scrollMode')"
          :inactive-text="t('quickLinks.pagingMode')"
          @change="handleUseScrollChange"
        />
        <p class="settings__item-note">
          {{ t(isNarrowScreen ? 'quickLinks.scrollModeTip' : 'quickLinks.pagingModeTip') }}
        </p>
      </div>
      <SettingsSwitch
        v-if="platformCapabilities.topSites"
        v-model="settings.quickLinks.pinnedIcon"
        :disabled="!effective.quickLinksTopSites.value"
        :disabled-tip="t('common.enableOptionFirstTip', { option: t('quickLinks.topSites') })"
        :label="t('quickLinks.pinnedIcon')"
      />
      <SettingsSwitch
        v-model="settings.quickLinks.openInNewTab"
        :label="t('common.openInNewTab')"
      />
      <SettingsSwitch
        v-model="settings.quickLinks.hideAddButton"
        :label="t('quickLinks.hideAddButton')"
      />
      <SettingsSwitch
        v-if="!settings.quickLinks.useScroll"
        v-model="settings.quickLinks.pagingLoop"
        :label="t('quickLinks.pagingLoop')"
      />
    </SettingsSection>

    <SettingsSection v-if="settings.quickLinks.enabled" section="appearance" grid>
      <SettingsSwitch v-model="settings.quickLinks.style.shadow" :label="t('quickLinks.shadow')" />
      <SettingsSwitch v-model="settings.quickLinks.style.border" :label="t('quickLinks.border')" />
      <SettingsSwitch v-model="settings.quickLinks.title.show" :label="t('quickLinks.showTitle')" />
      <FallbackIconSwitch />
      <div
        class="settings__item settings__item--horizontal settings-control-wide settings-control-stackable"
      >
        <div class="settings__label">{{ t('quickLinks.hoverAnim.label') }}</div>
        <el-segmented
          v-model="settings.quickLinks.hoverAnim"
          size="default"
          class="quick-links-segmented"
          :aria-label="t('quickLinks.hoverAnim.label')"
          :options="hoverAnimOptions"
        />
      </div>
    </SettingsSection>

    <SettingsSection v-if="settings.quickLinks.enabled" section="layout" grid>
      <div class="settings__item settings__item--vertical">
        <div class="settings__label">{{ t('quickLinks.maxRows') }}</div>
        <el-slider
          v-model="settings.quickLinks.layout.rows"
          :step="1"
          :min="1"
          :max="5"
          show-stops
          :show-tooltip="false"
          style="margin-bottom: 20px"
          :marks="{ 1: '1', 2: '2', 3: '3', 4: '4', 5: '5' }"
          :disabled="settings.quickLinks.useScroll"
        />
      </div>
      <div class="settings__item settings__item--vertical">
        <div class="settings__label">{{ t('quickLinks.maxColumns') }}</div>
        <el-slider
          v-model="settings.quickLinks.layout.columns"
          :step="1"
          :min="1"
          :max="10"
          show-stops
          :show-tooltip="false"
          style="margin-bottom: 20px"
          :marks="{ 1: '1', 10: '10' }"
        />
      </div>
      <el-alert
        v-if="IS_CHROMIUM && platformCapabilities.topSites"
        :title="t('quickLinks.maxItemsTipForChrome')"
        :type="alertType"
        show-icon
        :closable="false"
      />
      <SettingsNumberSlider
        v-model="settings.quickLinks.iconSize"
        :min="30"
        :max="200"
        :label="t('quickLinks.iconSize')"
      />
      <SettingsNumberSlider
        v-model="settings.quickLinks.iconRatio"
        :min="0.1"
        :max="1"
        :step="0.1"
        :label="t('quickLinks.iconRatio')"
      />
      <SettingsNumberSlider
        v-model="settings.quickLinks.spacing.iconTitleGap"
        :max="50"
        :label="t('quickLinks.spacing.iconTitleGap')"
      />
      <SettingsNumberSlider
        v-model="settings.quickLinks.title.extraWidth"
        :max="100"
        :step="0.5"
        :label="t('quickLinks.titleExtraWidth')"
      />
      <SettingsNumberSlider
        v-model="settings.quickLinks.spacing.itemGapX"
        :max="50"
        :label="t('quickLinks.spacing.itemGapX')"
      />
      <SettingsNumberSlider
        v-model="settings.quickLinks.spacing.itemGapY"
        :max="30"
        :label="t('quickLinks.spacing.itemGapY')"
      />
      <SettingsNumberSlider
        v-model="settings.quickLinks.marginTop"
        :min="10"
        :max="150"
        :label="t('quickLinks.marginTop')"
      />
    </SettingsSection>

    <SettingsSection
      v-if="settings.quickLinks.enabled && platformCapabilities.topSites"
      section="data"
    >
      <RestoreTopSitesSetting show-sync />
    </SettingsSection>
  </div>
</template>
