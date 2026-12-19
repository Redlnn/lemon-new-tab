<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

import { IS_CHROME } from '@/shared/env'
import { useSettingsStore } from '@/shared/settings'

import SettingsSwitch from '../Settings/SettingsSwitch.vue'

const isChrome = IS_CHROME

const { t } = useTranslation('settings')
const settings = useSettingsStore()
</script>

<template>
  <SettingsSwitch
    class="settings__item--with-note settings-control-wide"
    v-model="settings.quickLinks.fallbackToTitleInitial"
    :label="t('quickLinks.fallbackToTitleInitial')"
    :note="isChrome ? t('quickLinks.fallbackToTitleInitialChromeTip') : undefined"
  />
</template>
