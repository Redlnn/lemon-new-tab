<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import RestoreRound from '~icons/ic/round-restore'

import FeatureUnavailableTrigger from '@platform/FeatureUnavailableTrigger.vue'

import { platformCapabilities } from '@/shared/platform/capabilities'
import { blockedTopSitesStorage } from '@/shared/topSites/storage'

import SyncAvailabilityIcon from './SyncAvailabilityIcon.vue'

defineProps<{ showSync?: boolean }>()
const { t } = useTranslation('settings')

async function restoreDefaultTopSites() {
  if (!platformCapabilities.topSites) return
  await blockedTopSitesStorage.setValue([])
  location.reload()
}
</script>

<template>
  <div class="settings__item settings__item--horizontal">
    <div class="settings__label">
      {{ t('quickLinks.restoreDefault') }}
      <SyncAvailabilityIcon v-if="showSync" catalog-key="blockedTopSites" />
    </div>
    <FeatureUnavailableTrigger
      v-if="!platformCapabilities.topSites"
      feature="topSites"
      :aria-label="t('quickLinks.restoreDefault')"
    >
      <el-button :icon="RestoreRound" circle disabled />
    </FeatureUnavailableTrigger>
    <el-popconfirm
      v-else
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
</template>
