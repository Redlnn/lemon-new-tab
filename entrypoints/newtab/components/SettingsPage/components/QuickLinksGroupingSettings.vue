<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

import FeatureUnavailableTrigger from '@platform/FeatureUnavailableTrigger.vue'

import { platformCapabilities } from '@/shared/platform/capabilities'
import { useSettingsStore } from '@/shared/settings'

import { useQuickLinksGroupingChange } from '../composables/useQuickLinksGroupingChange'

const { t } = useTranslation('settings')
const settings = useSettingsStore()
const { handleGroupingChange } = useQuickLinksGroupingChange()
</script>
<template>
  <div class="grouping-settings">
    <div class="settings__item settings__item--horizontal">
      <strong>{{ t('quickLinks.grouping') }}</strong>
      <el-switch
        :aria-label="t('quickLinks.grouping')"
        :model-value="settings.quickLinks.grouping"
        @change="handleGroupingChange"
      />
    </div>
    <div v-if="settings.quickLinks.grouping" class="grouping-settings__options">
      <div class="settings__item settings__item--horizontal">
        <span>{{ t('quickLinks.groupDisplay') }}</span>
        <el-segmented
          v-model="settings.quickLinks.folderView"
          size="default"
          class="quick-links-segmented"
          :aria-label="t('quickLinks.groupDisplay')"
          :options="[
            { label: t('quickLinks.tabs'), value: false },
            { label: t('quickLinks.folders'), value: true },
          ]"
        />
      </div>
      <div v-if="settings.quickLinks.folderView" class="settings__item settings__item--horizontal">
        <span>{{ t('quickLinks.topSitesFolder') }}</span>
        <FeatureUnavailableTrigger
          feature="topSites"
          :aria-label="t('quickLinks.topSitesFolder')"
        >
          <el-switch
            v-model="settings.quickLinks.topSitesFolder"
            :disabled="!platformCapabilities.topSites"
            :aria-label="t('quickLinks.topSitesFolder')"
          />
        </FeatureUnavailableTrigger>
      </div>
    </div>
  </div>
</template>
<style>
.grouping-settings {
  display: grid;
  grid-column: 1 / -1;
  gap: 10px;
}

.grouping-settings__options {
  display: grid;
  padding-inline-start: 16px;
  border-inline-start: 2px solid var(--el-border-color);
}
</style>
