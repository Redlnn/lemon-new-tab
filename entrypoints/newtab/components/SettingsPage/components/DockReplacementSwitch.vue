<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

import { useSettingsStore } from '@/shared/settings'

const { t } = useTranslation('settings')
const settings = useSettingsStore()
</script>

<template>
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
</template>
