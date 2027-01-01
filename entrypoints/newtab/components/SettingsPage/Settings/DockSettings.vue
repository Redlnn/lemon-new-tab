<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

import { CAP_BOOKMARKS, CAP_REMOTE_FAVICONS, CAP_TOP_SITES } from '@/shared/platform/capabilities'
import { DEFAULT_QUICK_LINK_GROUP_ID, useQuickLinksStore } from '@/shared/quickLinks'
import {
  resolveEffectiveDockShowCustomLinks,
  useEffectiveSettings,
  useSettingsStore,
} from '@/shared/settings'

import { useDockLayout } from '@newtab/components/QuickLinks/composables/useQuickLinksLayout'
import { isOnlyTouchDevice } from '@newtab/shared/touch'

import DockReplacementSwitch from '../components/DockReplacementSwitch.vue'
import QuickLinksGroupingSettings from '../components/QuickLinksGroupingSettings.vue'
import RestoreTopSitesSetting from '../components/RestoreTopSitesSetting.vue'
import ShowCustomLinksSwitch from '../components/ShowCustomLinksSwitch.vue'
import { useQuickLinksGroupingChange } from '../composables/useQuickLinksGroupingChange'

import SettingsNumberSlider from './SettingsNumberSlider.vue'
import SettingsSection from './SettingsSection.vue'
import SettingsSwitch from './SettingsSwitch.vue'

const { t } = useTranslation('settings')

const settings = useSettingsStore()
const effective = useEffectiveSettings()
const quickLinksStore = useQuickLinksStore()
const { handleGroupingChange } = useQuickLinksGroupingChange()
const { maxFitCols } = useDockLayout()
const launchpadRequired = computed(
  () => !resolveEffectiveDockShowCustomLinks(settings.dock, false) && !effective.dockTopSites.value,
)
function handleDockShowCustomLinksChange(value: boolean) {
  settings.dock.showCustomLinks = value
  if (!value && !effective.dockTopSites.value && !settings.dock.launchpad.enabled) {
    settings.dock.launchpad.enabled = true
  }
}
function handleLaunchpadRightClickChange(value: string | number | boolean) {
  if (Boolean(value) && !CAP_BOOKMARKS && settings.bookmark.rightClickToOpen) {
    settings.bookmark.rightClickToOpen = false
  }
}
const launchpadRequiredTip = computed(() =>
  t(CAP_TOP_SITES ? 'dock.launchpad.requiredTip' : 'web:settings.dock.launchpad.requiredTip'),
)
function explainLaunchpadRequired() {
  void ElMessageBox.alert(launchpadRequiredTip.value, t('dock.launchpad.title'), {
    confirmButtonText: t('newtab:common.confirm'),
  }).catch(() => {})
}
const folderCount = computed({
  get: () => Math.min(settings.dock.folderCount, maxFitCols.value),
  set: (value: number) => {
    settings.dock.folderCount = value
  },
})
const dockGroupId = computed({
  get: () =>
    settings.dock.groupId === '' || quickLinksStore.getGroup(settings.dock.groupId)
      ? settings.dock.groupId
      : DEFAULT_QUICK_LINK_GROUP_ID,
  set: (value: string) => {
    settings.dock.groupId = value
  },
})
</script>

<template>
  <div class="settings-page-grid">
    <SettingsSection section="general" grid mobile-open>
      <el-alert
        v-if="CAP_REMOTE_FAVICONS"
        :title="t('quickLinks.iconCacheTip')"
        type="info"
        show-icon
        :closable="false"
      />
      <SettingsSwitch
        data-setting-id="dock.enabled"
        class="settings__item--with-note settings-control-wide"
        v-model="settings.dock.enabled"
        @change="!$event && settings.setDockReplaceQuickLinks(false)"
        :label="t('newtab:common.enable')"
        :note="!settings.dock.replaceQuickLinks ? t('dock.actionBtnNote') : undefined"
      />
      <DockReplacementSwitch data-setting-id="dock.replaceQuickLinks" />
      <template v-if="settings.dock.enabled">
        <SettingsSwitch
          data-setting-id="dock.openInNewTab"
          v-model="settings.dock.openInNewTab"
          :label="t('common.openInNewTab')"
        />
        <SettingsSwitch
          data-setting-id="dock.showOnSearchFocus"
          v-model="settings.dock.showOnSearchFocus"
          :label="t('quickLinks.showOnSearchFocus')"
        />
        <ShowCustomLinksSwitch
          data-setting-id="dock.showCustomLinks"
          :model-value="effective.dockShowCustomLinks.value"
          @update:model-value="handleDockShowCustomLinksChange"
        />
        <SettingsSwitch
          v-if="CAP_TOP_SITES"
          data-setting-id="dock.topSites"
          v-model="settings.dock.topSites"
          :label="t('quickLinks.topSites')"
        />
        <RestoreTopSitesSetting data-setting-id="dock.restoreTopSites" />
        <div
          data-setting-id="dock.grouping"
          class="settings__item settings__item--horizontal settings-control-wide"
        >
          <div class="settings__label">{{ t('quickLinks.grouping') }}</div>
          <el-switch
            :aria-label="t('quickLinks.grouping')"
            :model-value="settings.quickLinks.grouping"
            @change="handleGroupingChange"
          />
        </div>
        <template v-if="settings.quickLinks.grouping">
          <div
            data-setting-id="dock.displayGroup"
            class="settings__item settings__item--horizontal settings-control-wide"
          >
            <div class="settings__label">{{ t('dock.displayGroup') }}</div>
            <el-select
              v-model="dockGroupId"
              :aria-label="t('dock.displayGroup')"
              :empty-values="[null, undefined]"
              style="width: 100px"
            >
              <el-option :label="t('dock.noExpandedGroup')" value="" />
              <el-option
                v-for="group in quickLinksStore.groups"
                :key="group.id"
                :label="group.name"
                :value="group.id"
              />
            </el-select>
          </div>
          <div
            data-setting-id="dock.showOtherGroups"
            class="settings__item settings__item--horizontal"
          >
            <div class="settings__label">{{ t('dock.showOtherGroups') }}</div>
            <el-tooltip
              :content="t('dock.showOtherGroupsDisabledTip')"
              :disabled="dockGroupId !== ''"
              placement="top"
              :trigger="isOnlyTouchDevice ? 'click' : 'hover'"
              popper-class="settings-tip-popper"
            >
              <span class="settings__switch-tooltip-trigger">
                <el-switch
                  :disabled="dockGroupId === ''"
                  :model-value="dockGroupId === '' || settings.dock.showOtherGroups"
                  @update:model-value="settings.dock.showOtherGroups = Boolean($event)"
                />
              </span>
            </el-tooltip>
          </div>
          <SettingsNumberSlider
            v-if="settings.dock.showOtherGroups || dockGroupId === ''"
            data-setting-id="dock.folderCount"
            v-model="folderCount"
            :aria-label="t('dock.folderCount')"
            :min="1"
            :max="maxFitCols"
            :label="t('dock.folderCount')"
          />
          <SettingsSwitch
            v-if="settings.dock.showOtherGroups || dockGroupId === ''"
            data-setting-id="dock.folderScroll"
            class="settings__item--with-note settings-control-wide"
            v-model="settings.dock.folderScroll"
            :label="t('dock.folderScroll')"
            :note="t('dock.folderScrollNote')"
          />
        </template>
      </template>
    </SettingsSection>

    <SettingsSection v-if="settings.dock.enabled" section="layout" grid>
      <SettingsSwitch
        data-setting-id="dock.limitCount"
        v-model="settings.dock.limitCount"
        :label="t('dock.limitCount')"
      />
      <SettingsNumberSlider
        v-if="settings.dock.limitCount"
        data-setting-id="dock.maxCount"
        v-model="settings.dock.maxCount"
        :min="3"
        :max="20"
        :label="t('dock.maxCount')"
      />
      <details class="settings-advanced settings-control-wide">
        <summary class="settings-advanced__summary">
          <span>{{ t('common.advancedSettings') }}</span>
          <i class="settings-advanced__chevron" aria-hidden="true"></i>
        </summary>
        <div class="settings-advanced__content settings-control-grid">
          <SettingsNumberSlider
            data-setting-id="dock.iconSize"
            v-model="settings.dock.iconSize"
            :min="30"
            :max="64"
            :label="t('quickLinks.iconSize')"
          />
          <SettingsNumberSlider
            data-setting-id="dock.iconRatio"
            v-model="settings.dock.iconRatio"
            :min="0.1"
            :max="1"
            :step="0.05"
            :label="t('quickLinks.iconRatio')"
          />
          <SettingsNumberSlider
            data-setting-id="dock.gap"
            v-model="settings.dock.gap"
            :min="3"
            :max="10"
            :label="t('quickLinks.spacing.itemGapX')"
          />
          <SettingsNumberSlider
            v-if="settings.dock.replaceQuickLinks"
            data-setting-id="dock.marginTop"
            v-model="settings.quickLinks.marginTop"
            :min="10"
            :max="150"
            :label="t('quickLinks.marginTop')"
          />
        </div>
      </details>
    </SettingsSection>

    <SettingsSection
      v-if="settings.dock.enabled"
      :title="t('dock.launchpad.title')"
      :summary="t('common.sections.summary.display')"
      grid
    >
      <div
        data-setting-id="dock.launchpadShow"
        class="settings__item settings__item--horizontal settings__item--with-note settings-control-wide"
      >
        <div class="settings__label">{{ t('dock.launchpad.show') }}</div>
        <button
          v-if="launchpadRequired"
          type="button"
          class="launchpad-required-switch"
          :aria-label="t('dock.launchpad.show')"
          aria-disabled="true"
          @click="explainLaunchpadRequired"
        >
          <el-switch :model-value="true" disabled tabindex="-1" aria-hidden="true" />
        </button>
        <el-switch v-else v-model="settings.dock.launchpad.enabled" />
        <p v-if="launchpadRequired" class="settings__item-note">
          {{ launchpadRequiredTip }}
        </p>
      </div>
      <QuickLinksGroupingSettings data-setting-id="dock.launchpadGrouping" />
      <template v-if="settings.dock.launchpad.enabled">
        <SettingsSwitch
          v-if="CAP_TOP_SITES"
          data-setting-id="dock.launchpadTopSites"
          v-model="settings.dock.launchpad.topSites"
          :label="t('quickLinks.topSites')"
        />
        <SettingsNumberSlider
          data-setting-id="dock.launchpadIconSize"
          v-model="settings.dock.launchpad.iconSize"
          :min="40"
          :max="96"
          :label="t('quickLinks.iconSize')"
        />
        <SettingsSwitch
          data-setting-id="dock.launchpadOpenInNewTab"
          v-model="settings.dock.launchpad.openInNewTab"
          :label="t('common.openInNewTab')"
        />
        <SettingsSwitch
          data-setting-id="dock.launchpadRightClickToOpen"
          v-model="settings.dock.launchpad.rightClickToOpen"
          :disabled="CAP_BOOKMARKS && effective.bookmarkRightClickToOpen.value"
          :disabled-tip="CAP_BOOKMARKS ? t('dock.launchpad.rightClickDisabledNote') : undefined"
          :label="t('common.rightClickToOpen')"
          @change="handleLaunchpadRightClickChange"
        />
      </template>
    </SettingsSection>
  </div>
</template>

<style>
.launchpad-required-switch {
  padding: 0;
  cursor: pointer;
  background: transparent;
  border: 0;
}

.launchpad-required-switch .el-switch {
  pointer-events: none;
}
</style>
