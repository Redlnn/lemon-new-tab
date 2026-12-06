<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import RestoreRound from '~icons/ic/round-restore'

import { DEFAULT_QUICK_LINK_GROUP_ID, useQuickLinksStore } from '@/shared/quickLinks'
import { useSettingsStore } from '@/shared/settings'
import { blockedTopSitesStorage } from '@/shared/topSites/storage'

import { useDockLayout } from '@newtab/components/QuickLinks/composables/useQuickLinksLayout'

import QuickLinksGroupingSettings from '../components/QuickLinksGroupingSettings.vue'
import { useQuickLinksGroupingChange } from '../composables/useQuickLinksGroupingChange'

import SettingsSection from './SettingsSection.vue'

const { t } = useTranslation('settings')

const isChrome = import.meta.env.CHROME
const settings = useSettingsStore()
const quickLinksStore = useQuickLinksStore()
const { handleGroupingChange } = useQuickLinksGroupingChange()
const { maxFitCols } = useDockLayout()
const launchpadRequired = computed(() => !settings.dock.showCustomLinks && !settings.dock.topSites)
function explainLaunchpadRequired() {
  void ElMessageBox.alert(t('dock.launchpad.requiredTip'), t('dock.launchpad.title'), {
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

async function restoreDefaultTopSites() {
  await blockedTopSitesStorage.setValue([])
  location.reload()
}
</script>

<template>
  <div class="settings__items-container settings-page-grid">
    <SettingsSection
      :title="t('common.sections.general')"
      :summary="t('common.sections.summary.general')"
      content-class="settings-control-grid"
      mobile-open
    >
      <el-alert :title="t('quickLinks.iconCacheTip')" type="info" show-icon :closable="false" />
      <div
        class="settings__item settings__item--horizontal settings__item--with-note settings-control-wide"
      >
        <div class="settings__label">{{ t('newtab:common.enable') }}</div>
        <el-switch
          v-model="settings.dock.enabled"
          @change="!$event && settings.setDockReplaceQuickLinks(false)"
        />
        <p v-if="!settings.dock.replaceQuickLinks" class="settings__item-note">
          {{ t('dock.actionBtnNote') }}
        </p>
      </div>
      <div
        class="settings__item settings__item--horizontal settings__item--with-note settings-control-wide"
      >
        <div class="settings__label">{{ t('dock.replaceQuickLinks') }}</div>
        <el-switch
          :model-value="settings.dock.replaceQuickLinks"
          @change="settings.setDockReplaceQuickLinks(Boolean($event))"
        />
        <p v-if="settings.dock.replaceQuickLinks" class="settings__item-note">
          <template v-if="!settings.search.expandAlways">
            {{ t('dock.replaceQuickLinksTip', { option: t('search.alwaysExpandSearchBar') }) }}
          </template>
          {{ t('dock.replaceQuickLinksLayoutTip') }}
        </p>
      </div>
      <template v-if="settings.dock.enabled">
        <div class="settings__item settings__item--horizontal">
          <div class="settings__label">{{ t('common.openInNewTab') }}</div>
          <el-switch v-model="settings.dock.openInNewTab" />
        </div>
        <div class="settings__item settings__item--horizontal">
          <div class="settings__label">{{ t('quickLinks.showOnSearchFocus') }}</div>
          <el-switch v-model="settings.dock.showOnSearchFocus" />
        </div>
        <div class="settings__item settings__item--horizontal">
          <div class="settings__label">{{ t('quickLinks.showCustomLinks') }}</div>
          <el-switch
            v-model="settings.dock.showCustomLinks"
            :disabled="settings.quickLinks.grouping"
            :aria-label="t('quickLinks.showCustomLinks')"
          />
        </div>
        <div class="settings__item settings__item--horizontal">
          <div class="settings__label">{{ t('quickLinks.topSites') }}</div>
          <el-switch v-model="settings.dock.topSites" />
        </div>
        <div
          class="settings__item settings__item--horizontal settings__item--with-note settings-control-wide"
        >
          <div class="settings__label">{{ t('quickLinks.fallbackToTitleInitial') }}</div>
          <el-switch v-model="settings.quickLinks.fallbackToTitleInitial" />
          <p v-if="isChrome" class="settings__item-note">
            {{ t('quickLinks.fallbackToTitleInitialChromeTip') }}
          </p>
        </div>
        <div class="settings__item settings__item--horizontal settings-control-wide">
          <div class="settings__label">{{ t('quickLinks.grouping') }}</div>
          <el-switch
            :aria-label="t('quickLinks.grouping')"
            :model-value="settings.quickLinks.grouping"
            @change="handleGroupingChange"
          />
        </div>
        <template v-if="settings.quickLinks.grouping">
          <div class="settings__item settings__item--horizontal settings-control-wide">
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
          <div class="settings__item settings__item--horizontal">
            <div class="settings__label">{{ t('dock.showOtherGroups') }}</div>
            <el-switch
              :disabled="dockGroupId === ''"
              :model-value="dockGroupId === '' || settings.dock.showOtherGroups"
              @update:model-value="settings.dock.showOtherGroups = Boolean($event)"
            />
          </div>
          <div
            v-if="settings.dock.showOtherGroups || dockGroupId === ''"
            class="settings__item settings__item--vertical"
          >
            <div class="settings__label">{{ t('dock.folderCount') }}</div>
            <el-slider
              v-model="folderCount"
              :aria-label="t('dock.folderCount')"
              :min="1"
              :max="maxFitCols"
              show-input
              :show-input-controls="false"
              :show-tooltip="false"
            />
          </div>
        </template>
      </template>
    </SettingsSection>

    <SettingsSection
      v-if="settings.dock.enabled"
      :title="t('common.sections.layout')"
      :summary="t('common.sections.summary.layout')"
      content-class="settings-control-grid"
    >
      <div class="settings__item settings__item--horizontal">
        <div class="settings__label">{{ t('dock.limitCount') }}</div>
        <el-switch v-model="settings.dock.limitCount" />
      </div>
      <div v-if="settings.dock.limitCount" class="settings__item settings__item--vertical">
        <div class="settings__label">{{ t('dock.maxCount') }}</div>
        <el-slider
          v-model="settings.dock.maxCount"
          :min="3"
          :max="20"
          show-input
          :show-input-controls="false"
          :show-tooltip="false"
        />
      </div>
      <div class="settings__item settings__item--vertical">
        <div class="settings__label">{{ t('quickLinks.iconSize') }}</div>
        <el-slider
          v-model="settings.dock.iconSize"
          :min="30"
          :max="64"
          show-input
          :show-input-controls="false"
          :show-tooltip="false"
        />
      </div>
      <div class="settings__item settings__item--vertical">
        <div class="settings__label">{{ t('quickLinks.iconRatio') }}</div>
        <el-slider
          v-model="settings.dock.iconRatio"
          :min="0.1"
          :max="1"
          :step="0.05"
          show-input
          :show-input-controls="false"
          :show-tooltip="false"
        />
      </div>
      <div class="settings__item settings__item--vertical">
        <div class="settings__label">{{ t('quickLinks.spacing.itemGapX') }}</div>
        <el-slider
          v-model="settings.dock.gap"
          :min="3"
          :max="10"
          show-input
          :show-input-controls="false"
          :show-tooltip="false"
        />
      </div>
      <div v-if="settings.dock.replaceQuickLinks" class="settings__item settings__item--vertical">
        <div class="settings__label">{{ t('quickLinks.marginTop') }}</div>
        <el-slider
          v-model="settings.quickLinks.marginTop"
          :min="10"
          :max="150"
          show-input
          :show-input-controls="false"
          :show-tooltip="false"
        />
      </div>
    </SettingsSection>

    <SettingsSection
      v-if="settings.dock.enabled"
      :title="t('dock.launchpad.title')"
      :summary="t('common.sections.summary.display')"
      content-class="settings-control-grid"
    >
      <div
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
          {{ t('dock.launchpad.requiredTip') }}
        </p>
      </div>
      <QuickLinksGroupingSettings />
      <template v-if="settings.dock.launchpad.enabled">
        <div class="settings__item settings__item--horizontal">
          <div class="settings__label">{{ t('quickLinks.topSites') }}</div>
          <el-switch v-model="settings.dock.launchpad.topSites" />
        </div>
        <div class="settings__item settings__item--vertical">
          <div class="settings__label">{{ t('quickLinks.iconSize') }}</div>
          <el-slider
            v-model="settings.dock.launchpad.iconSize"
            :min="40"
            :max="96"
            show-input
            :show-input-controls="false"
            :show-tooltip="false"
          />
        </div>
        <div
          class="settings__item settings__item--horizontal settings__item--with-note settings-control-wide"
        >
          <div class="settings__label">{{ t('quickLinks.fallbackToTitleInitial') }}</div>
          <el-switch v-model="settings.quickLinks.fallbackToTitleInitial" />
          <p v-if="isChrome" class="settings__item-note">
            {{ t('quickLinks.fallbackToTitleInitialChromeTip') }}
          </p>
        </div>
        <div class="settings__item settings__item--horizontal">
          <div class="settings__label">{{ t('common.openInNewTab') }}</div>
          <el-switch v-model="settings.dock.launchpad.openInNewTab" />
        </div>
        <div class="settings__item settings__item--horizontal settings__item--with-note">
          <div class="settings__label">{{ t('bookmark.rightClickToOpen') }}</div>
          <el-switch
            v-model="settings.dock.launchpad.rightClickToOpen"
            :disabled="settings.bookmark.rightClickToOpen"
          />
          <p v-if="settings.bookmark.rightClickToOpen" class="settings__item-note">
            {{ t('dock.launchpad.rightClickDisabledNote') }}
          </p>
        </div>
      </template>
    </SettingsSection>

    <SettingsSection
      v-if="settings.dock.enabled"
      :title="t('common.sections.data')"
      :summary="t('common.sections.summary.data')"
    >
      <div class="settings__item settings__item--horizontal">
        <div class="settings__label">{{ t('quickLinks.restoreDefault') }}</div>
        <el-popconfirm
          width="220"
          :confirm-button-text="t('newtab:common.confirm')"
          :cancel-button-text="t('newtab:common.no')"
          :icon="RestoreRound"
          icon-color="#626AEF"
          :title="t('quickLinks.restoreDefaultTitle')"
          @confirm="restoreDefaultTopSites()"
        >
          <template #reference>
            <el-button :icon="RestoreRound" circle />
          </template>
        </el-popconfirm>
      </div>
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
