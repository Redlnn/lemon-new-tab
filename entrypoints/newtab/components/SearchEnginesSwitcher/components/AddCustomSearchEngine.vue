<script setup lang="ts">
import type { FormInstance } from 'element-plus'
import { useTranslation } from 'i18next-vue'

import { createRandomId } from '@/shared/id'
import { fetchFaviconWithCache } from '@/shared/media'
import { platformCapabilities } from '@/shared/platform/capabilities'

import FaviconUploader from '@newtab/components/FaviconUploader.vue'
import '@newtab/components/linkEditorDialog.scss'

import { useImeAwareDialog } from '@newtab/composables/useImeAwareDialog'
import { useCustomSearchEngineStore } from '@newtab/shared/customSearchEngine'

const { t } = useTranslation()
const { isComposing } = useImeAwareDialog()

const customSearchEngineStore = useCustomSearchEngineStore()
const modelForm = ref<FormInstance>()

const showDialog = ref(false)
const editingId = ref<string | null>(null)
const data = ref<{
  name: string
  url: string
  icon?: string
}>({
  name: '',
  url: '',
  icon: undefined,
})

const isEditing = computed(() => editingId.value !== null)
const dialogTitle = computed(() =>
  t(isEditing.value ? 'customSearchEngine.edit' : 'customSearchEngine.add'),
)
const confirmLabel = computed(() => t(isEditing.value ? 'common.save' : 'common.confirm'))

function resetFields() {
  modelForm.value?.resetFields()
  Object.assign(data.value, { name: '', url: '', icon: '' })
  editingId.value = null
}

function openAddDialog() {
  resetFields()
  showDialog.value = true
}

function openEditDialog(engineId: string): boolean {
  const target = customSearchEngineStore.items.find((item) => item.id === engineId)
  if (!target) return false
  modelForm.value?.resetFields()
  editingId.value = target.id
  Object.assign(data.value, {
    name: target.name,
    url: target.url,
    icon: target.icon ?? '',
  })
  showDialog.value = true
  return true
}

function validateUrl(url: string): boolean {
  try {
    new URL(url)
    return url.includes('%s')
  } catch {
    return false
  }
}

async function submit() {
  if (!data.value.name.trim()) {
    ElMessage.error(t('customSearchEngine.addDialog.nameRequiredError'))
    return
  }

  if (!validateUrl(data.value.url)) {
    ElMessage.error(t('customSearchEngine.addDialog.invalidUrlError'))
    return
  }

  const index = customSearchEngineStore.items.findIndex((item) => item.id === editingId.value)
  if (isEditing.value && index < 0) {
    ElMessage.warning(t('common.itemUnavailable'))
    return
  }
  const engine = {
    id: editingId.value ?? createRandomId(),
    name: data.value.name.trim(),
    url: data.value.url.trim(),
    icon: data.value.icon || undefined,
  }

  if (isEditing.value) {
    customSearchEngineStore.items.splice(index, 1, engine)
  } else {
    customSearchEngineStore.items.push(engine)
  }

  await customSearchEngineStore.save()
  showDialog.value = false
  resetFields()

  if (!__LEMON_IS_WEB__ && !engine.icon && platformCapabilities.remoteFavicons) {
    ElNotification({
      title: t('quickLinks.fetchingFavicon'),
      message: engine.url,
      type: 'info',
    })
    fetchFaviconWithCache(engine.url)
  }
}

async function cancel() {
  showDialog.value = false
  resetFields()
}

defineExpose({
  openAddDialog,
  openEditDialog,
})
</script>

<template>
  <el-dialog
    v-model="showDialog"
    :title="dialogTitle"
    class="link-editor-dialog noselect"
    width="450"
    append-to-body
    destroy-on-close
    :close-on-press-escape="!isComposing"
  >
    <el-form ref="modelForm" :model="data">
      <el-form-item :label="t('common.name')" label-position="top">
        <el-input v-model="data.name" size="large" />
      </el-form-item>
      <el-form-item :label="t('common.url')" label-position="top">
        <el-input
          v-model="data.url"
          size="large"
          placeholder="https://example.com/?q=%s"
          @keyup.enter="submit"
        />
      </el-form-item>
      <el-form-item :label="t('common.icon')" label-position="top">
        <favicon-uploader v-model="data.icon" />
      </el-form-item>
    </el-form>
    <el-alert
      type="info"
      show-icon
      :closable="false"
      :title="t('customSearchEngine.addDialog.urlHelp')"
    />
    <template #footer>
      <span class="dialog-footer">
        <el-button round size="large" @click="cancel">{{ t('common.no') }}</el-button>
        <el-button type="primary" round size="large" @click="submit">{{ confirmLabel }}</el-button>
      </span>
    </template>
  </el-dialog>
</template>
