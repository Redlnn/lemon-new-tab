<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

import { QuickLinksHoverAnim } from '@/shared/enums'
import { IS_CHROMIUM } from '@/shared/env'
import { CAP_REMOTE_FAVICONS, CAP_TOP_SITES } from '@/shared/platform/capabilities'
import { useEffectiveSettings, useSettingsStore } from '@/shared/settings'

import { prefersReducedMotion } from '@newtab/shared/motion'

import DockReplacementSwitch from '../components/DockReplacementSwitch.vue'
import QuickLinksGroupingSettings from '../components/QuickLinksGroupingSettings.vue'
import RestoreTopSitesSetting from '../components/RestoreTopSitesSetting.vue'
import ShowCustomLinksSwitch from '../components/ShowCustomLinksSwitch.vue'
import SyncAvailabilityIcon from '../components/SyncAvailabilityIcon.vue'

import SettingsNumberSlider from './SettingsNumberSlider.vue'
import SettingsSection, { useMobileSections } from './SettingsSection.vue'
import SettingsSwitch from './SettingsSwitch.vue'

const { t } = useTranslation('settings')
const isNarrowScreen = useMobileSections()

const settings = useSettingsStore()
const effective = useEffectiveSettings()

function handleUseScrollChange(enabled: boolean | string | number) {
  settings.quickLinks.useScroll = Boolean(enabled)
  settings.quickLinks.paging = !enabled
}

const alertType = computed(() =>
  settings.theme.monetColor || settings.theme.colorfulMode ? 'primary' : 'info',
)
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
        data-setting-id="quickLinks.enabled"
        class="settings-control-wide"
        v-model="settings.quickLinks.enabled"
        :disabled="settings.dock.replaceQuickLinks"
        :disabled-tip="t('common.disableOptionFirstTip', { option: t('dock.replaceQuickLinks') })"
        :label="t('newtab:common.enable')"
      />
      <DockReplacementSwitch data-setting-id="quickLinks.replaceByDock" />
      <template v-if="settings.quickLinks.enabled">
        <SettingsSwitch
          data-setting-id="quickLinks.showOnSearchFocus"
          v-model="settings.quickLinks.showOnSearchFocus"
          :label="t('quickLinks.showOnSearchFocus')"
        />
        <ShowCustomLinksSwitch
          v-if="CAP_TOP_SITES"
          data-setting-id="quickLinks.showCustomLinks"
          :model-value="effective.quickLinksShowCustomLinks.value"
          :disabled="
            effective.quickLinksShowCustomLinks.value && !effective.quickLinksTopSites.value
          "
          :disabled-tip="t('quickLinks.atLeastOneSourceTip')"
          @update:model-value="(value) => (settings.quickLinks.showCustomLinks = value)"
        />
        <SettingsSwitch
          v-if="CAP_TOP_SITES"
          data-setting-id="quickLinks.topSites"
          v-model="settings.quickLinks.topSites"
          :disabled="effective.quickLinksTopSites.value && !hasCustomLinks"
          :disabled-tip="t('quickLinks.atLeastOneSourceTip')"
          :label="t('quickLinks.topSites')"
        />
        <RestoreTopSitesSetting data-setting-id="quickLinks.restoreTopSites" show-sync />
        <QuickLinksGroupingSettings data-setting-id="quickLinks.grouping" />
      </template>
      <el-alert v-if="settings.quickLinks.enabled" :type="alertType" show-icon :closable="false">
        <p style="margin: 0.5em 0">
          {{ CAP_REMOTE_FAVICONS ? '1. ' : '' }}{{ t('quickLinks.tip') }}
        </p>
        <p v-if="CAP_REMOTE_FAVICONS" style="margin: 0.5em 0">
          2. {{ t('quickLinks.iconCacheTip') }}
          <SyncAvailabilityIcon catalog-key="userIcons" />
        </p>
      </el-alert>
    </SettingsSection>

    <SettingsSection v-if="settings.quickLinks.enabled" section="behavior" grid>
      <div
        data-setting-id="quickLinks.navigationMode"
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
        v-if="CAP_TOP_SITES"
        data-setting-id="quickLinks.pinnedIcon"
        v-model="settings.quickLinks.pinnedIcon"
        :disabled="!effective.quickLinksTopSites.value"
        :disabled-tip="t('common.enableOptionFirstTip', { option: t('quickLinks.topSites') })"
        :label="t('quickLinks.pinnedIcon')"
      />
      <SettingsSwitch
        data-setting-id="quickLinks.openInNewTab"
        v-model="settings.quickLinks.openInNewTab"
        :label="t('common.openInNewTab')"
      />
      <SettingsSwitch
        data-setting-id="quickLinks.hideAddButton"
        v-model="settings.quickLinks.hideAddButton"
        :label="t('quickLinks.hideAddButton')"
      />
      <SettingsSwitch
        v-if="!settings.quickLinks.useScroll"
        data-setting-id="quickLinks.pagingLoop"
        v-model="settings.quickLinks.pagingLoop"
        :label="t('quickLinks.pagingLoop')"
      />
    </SettingsSection>

    <SettingsSection v-if="settings.quickLinks.enabled" section="appearance" grid>
      <SettingsSwitch
        data-setting-id="quickLinks.shadow"
        v-model="settings.quickLinks.style.shadow"
        :label="t('quickLinks.shadow')"
      />
      <SettingsSwitch
        data-setting-id="quickLinks.showTitle"
        v-model="settings.quickLinks.title.show"
        :label="t('quickLinks.showTitle')"
      />
      <div
        data-setting-id="quickLinks.hoverAnim"
        class="settings__item settings__item--horizontal settings-control-wide settings-control-stackable"
        :class="{ 'settings__item--with-note': prefersReducedMotion }"
      >
        <div class="settings__label">{{ t('quickLinks.hoverAnim.label') }}</div>
        <el-segmented
          v-model="settings.quickLinks.hoverAnim"
          size="default"
          class="quick-links-segmented"
          :disabled="prefersReducedMotion"
          :aria-label="t('quickLinks.hoverAnim.label')"
          :options="hoverAnimOptions"
        />
        <p v-if="prefersReducedMotion" class="settings__item-note">
          {{ t('perf.reducedMotionDisabledTip') }}
        </p>
      </div>
    </SettingsSection>

    <SettingsSection v-if="settings.quickLinks.enabled" section="layout" grid>
      <div data-setting-id="quickLinks.maxRows" class="settings__item settings__item--vertical">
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
      <div data-setting-id="quickLinks.maxColumns" class="settings__item settings__item--vertical">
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
        v-if="IS_CHROMIUM && CAP_TOP_SITES"
        :title="t('quickLinks.maxItemsTipForChrome')"
        :type="alertType"
        show-icon
        :closable="false"
      />
      <details class="settings-advanced settings-control-wide">
        <summary class="settings-advanced__summary">
          <span>{{ t('common.advancedSettings') }}</span>
          <i class="settings-advanced__chevron" aria-hidden="true"></i>
        </summary>
        <div class="settings-advanced__content settings-control-grid">
          <SettingsNumberSlider
            data-setting-id="quickLinks.iconSize"
            v-model="settings.quickLinks.iconSize"
            :min="30"
            :max="200"
            :label="t('quickLinks.iconSize')"
          />
          <SettingsNumberSlider
            data-setting-id="quickLinks.iconRatio"
            v-model="settings.quickLinks.iconRatio"
            :min="0.1"
            :max="1"
            :step="0.1"
            :label="t('quickLinks.iconRatio')"
          />
          <SettingsNumberSlider
            data-setting-id="quickLinks.iconTitleGap"
            v-model="settings.quickLinks.spacing.iconTitleGap"
            :max="50"
            :disabled="!settings.quickLinks.title.show"
            :label="t('quickLinks.spacing.iconTitleGap')"
          />
          <SettingsNumberSlider
            data-setting-id="quickLinks.titleExtraWidth"
            v-model="settings.quickLinks.title.extraWidth"
            :max="100"
            :step="0.5"
            :disabled="!settings.quickLinks.title.show"
            :label="t('quickLinks.titleExtraWidth')"
          />
          <SettingsNumberSlider
            data-setting-id="quickLinks.itemGapX"
            v-model="settings.quickLinks.spacing.itemGapX"
            :max="50"
            :label="t('quickLinks.spacing.itemGapX')"
          />
          <SettingsNumberSlider
            data-setting-id="quickLinks.itemGapY"
            v-model="settings.quickLinks.spacing.itemGapY"
            :max="30"
            :label="t('quickLinks.spacing.itemGapY')"
          />
          <SettingsNumberSlider
            data-setting-id="quickLinks.marginTop"
            v-model="settings.quickLinks.marginTop"
            :min="10"
            :max="150"
            :label="t('quickLinks.marginTop')"
          />
        </div>
      </details>
    </SettingsSection>
  </div>
</template>
