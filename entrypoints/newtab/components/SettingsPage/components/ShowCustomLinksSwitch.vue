<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

import { useSettingsStore } from '@/shared/settings'

import SettingsSwitch from '../Settings/SettingsSwitch.vue'

const props = defineProps<{
  disabled?: boolean
  disabledTip?: string
}>()

const model = defineModel<boolean>({ required: true })

const { t } = useTranslation('settings')
const settings = useSettingsStore()
</script>

<template>
  <SettingsSwitch
    v-model="model"
    :disabled="settings.quickLinks.grouping || props.disabled"
    :disabled-tip="
      settings.quickLinks.grouping ? t('quickLinks.showCustomLinksDisabledTip') : props.disabledTip
    "
    :aria-label="t('quickLinks.showCustomLinks')"
    :label="t('quickLinks.showCustomLinks')"
  />
</template>
