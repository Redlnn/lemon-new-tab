<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import FormatListBulletedRound from '~icons/ic/round-format-list-bulleted'

import { CAP_TOP_SITES } from '@/shared/platform/capabilities'
import { blockedTopSitesStorage } from '@/shared/topSites/storage'

import BlockedTopSitesDialog from './BlockedTopSitesDialog.vue'
import SyncAvailabilityIcon from './SyncAvailabilityIcon.vue'

defineOptions({ inheritAttrs: false })
defineProps<{ showSync?: boolean }>()
const { t } = useTranslation('settings')

const blockedSites = shallowRef<string[]>([])
const dialogVisible = ref(false)

let unwatchBlocked: (() => void) | null = null

onMounted(async () => {
  if (!CAP_TOP_SITES) return
  blockedSites.value = await blockedTopSitesStorage.getValue()
  unwatchBlocked = blockedTopSitesStorage.watch((next) => {
    blockedSites.value = next ?? []
  })
})

onUnmounted(() => {
  unwatchBlocked?.()
  unwatchBlocked = null
})
</script>

<template>
  <div
    v-if="CAP_TOP_SITES && blockedSites.length > 0"
    v-bind="$attrs"
    class="settings__item settings__item--horizontal settings-control-wide"
  >
    <div class="settings__label">
      {{ t('quickLinks.restoreDefault') }}
      <span class="restore-top-sites__count">({{ blockedSites.length }})</span>
      <SyncAvailabilityIcon v-if="showSync" catalog-key="blockedTopSites" />
    </div>
    <el-button size="small" :icon="FormatListBulletedRound" @click="dialogVisible = true">
      {{ t('background.library.manage') }}
    </el-button>
  </div>
  <BlockedTopSitesDialog v-if="CAP_TOP_SITES" v-model="dialogVisible" :sites="blockedSites" />
</template>

<style>
.restore-top-sites__count {
  margin-inline-start: 4px;
  font-size: var(--el-font-size-extra-small);
  color: var(--el-text-color-secondary);
}
</style>
