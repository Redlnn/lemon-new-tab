<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import DeleteRound from '~icons/ic/round-delete'
import DownloadRound from '~icons/ic/round-download'

import {
  clearRetiredCloudStorage,
  downloadRetiredCloudSnapshot,
  getRetiredCloudSnapshot,
  hasRetiredCloudData,
} from '@/shared/settings/retiredCloudSync'

const { t } = useTranslation('ext')
const loading = ref(false)
const hasData = ref(false)

async function refresh() {
  hasData.value = hasRetiredCloudData(await getRetiredCloudSnapshot())
}

async function download() {
  loading.value = true
  try {
    if (await downloadRetiredCloudSnapshot()) ElMessage.success(t('syncRetirement.downloadStarted'))
    else ElMessage.info(t('syncRetirement.noCloudData'))
  } catch {
    ElMessage.error(t('syncRetirement.downloadFailed'))
  } finally {
    loading.value = false
  }
}

async function clear() {
  try {
    await ElMessageBox.confirm(t('webdav:legacy.clearConfirm'), t('webdav:legacy.title'), {
      type: 'warning',
    })
  } catch {
    return
  }
  loading.value = true
  try {
    await clearRetiredCloudStorage()
    await refresh()
    ElMessage.success(t('syncRetirement.clearSuccess'))
  } catch {
    ElMessage.error(t('syncRetirement.clearFailedTitle'))
  } finally {
    loading.value = false
  }
}

onMounted(() => void refresh())
</script>

<template>
  <el-collapse class="plain-collapse sync-compact-collapse settings-section--wide">
    <el-collapse-item name="legacy">
      <template #title>
        <span class="sync-compact-title">
          <strong>{{ t('webdav:legacy.title') }}</strong>
          <el-tag v-if="hasData" size="small" type="warning">
            {{ t('webdav:legacy.found') }}
          </el-tag>
        </span>
      </template>
      <p>{{ t('webdav:legacy.description') }}</p>
      <div>
        <el-button :icon="DownloadRound" :loading="loading" :disabled="!hasData" @click="download">
          {{ t('syncRetirement.downloadCloudData') }}
        </el-button>
        <el-button :icon="DeleteRound" :loading="loading" :disabled="!hasData" @click="clear">
          {{ t('syncRetirement.clearCloudData') }}
        </el-button>
      </div>
    </el-collapse-item>
  </el-collapse>
</template>
