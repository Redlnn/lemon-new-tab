<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

import { useSettingsStore } from '@/shared/settings'

import SettingsSwitch from '../Settings/SettingsSwitch.vue'

const model = defineModel<boolean>({ required: true })

const { t } = useTranslation('settings')
const settings = useSettingsStore()
</script>

<template>
  <SettingsSwitch
    v-model="model"
    :disabled="settings.quickLinks.grouping"
    :disabled-tip="t('quickLinks.showCustomLinksDisabledTip')"
    :aria-label="t('quickLinks.showCustomLinks')"
    :label="t('quickLinks.showCustomLinks')"
  />
</template>
