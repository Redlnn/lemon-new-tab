<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import DownloadRound from '~icons/ic/round-download'

import CompactDialog from '@newtab/components/CompactDialog.vue'

const model = defineModel<boolean>({ required: true })
const emit = defineEmits<{
  download: []
  delete: []
}>()

const { t } = useTranslation('settings')
</script>

<template>
  <CompactDialog
    v-model="model"
    :title="t('other.syncRetirement.title')"
    width="min(430px, 92vw)"
    dialog-class="sync-retirement-dialog"
    :show-close="false"
    :close-on-click-modal="false"
    :close-on-press-escape="false"
  >
    <div class="sync-retirement-dialog__message">
      {{ t('other.syncRetirement.message') }}
    </div>
    <div class="sync-retirement-dialog__backup-note">
      {{ t('other.syncRetirement.downloadNote') }}
    </div>
    <template #footer>
      <el-space wrap>
        <el-button :icon="DownloadRound" @click="emit('download')">
          {{ t('other.syncRetirement.downloadCloudData') }}
        </el-button>
        <el-button type="danger" @click="emit('delete')">
          {{ t('other.syncRetirement.clearCloudData') }}
        </el-button>
      </el-space>
    </template>
  </CompactDialog>
</template>

<style lang="scss">
.sync-retirement-dialog__message,
.sync-retirement-dialog__backup-note {
  line-height: 1.5;
}

.sync-retirement-dialog__backup-note {
  margin-top: 12px;
  font-size: var(--el-font-size-small);
  color: var(--el-text-color-secondary);
}
</style>
