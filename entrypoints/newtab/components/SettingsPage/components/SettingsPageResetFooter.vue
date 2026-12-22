<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import RestoreRound from '~icons/ic/round-restore'

import {
  useSettingsPageReset,
  type ResettableSettingsPage,
} from '../composables/useSettingsPageReset'

const props = defineProps<{
  page: ResettableSettingsPage
}>()

const { t } = useTranslation('settings')
const pageRef = toRef(props, 'page')
const { hasChanges, resetCurrentPage } = useSettingsPageReset(pageRef)

async function handleConfirm() {
  if (!hasChanges.value) return
  await resetCurrentPage()
  ElMessage.success(t('common.resetPage.success'))
}
</script>

<template>
  <div class="settings-page-reset">
    <el-popconfirm
      width="230"
      placement="top"
      :disabled="!hasChanges"
      :confirm-button-text="t('newtab:common.confirm')"
      :cancel-button-text="t('newtab:common.no')"
      :icon="RestoreRound"
      icon-color="var(--el-color-warning)"
      :title="t('common.resetPage.confirmTitle')"
      @confirm="handleConfirm"
    >
      <template #reference>
        <button type="button" class="settings-page-reset__btn" :disabled="!hasChanges">
          <RestoreRound class="settings-page-reset__icon" aria-hidden="true" />
          <span>{{ t('common.resetPage.label') }}</span>
        </button>
      </template>
    </el-popconfirm>
  </div>
</template>
