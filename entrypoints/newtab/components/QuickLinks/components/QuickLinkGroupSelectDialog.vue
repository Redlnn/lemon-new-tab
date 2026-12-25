<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

import { DEFAULT_QUICK_LINK_GROUP_ID, useQuickLinksStore } from '@/shared/quickLinks'
import { useSettingsStore } from '@/shared/settings'

import CompactDialog from '@newtab/components/CompactDialog.vue'
import type { QuickLinkGroupSelectRequest } from '@newtab/composables/appDialogs'

const props = defineProps<{
  request: QuickLinkGroupSelectRequest | null
}>()

const emit = defineEmits<{
  resolve: [groupId: string | null]
}>()

const { t } = useTranslation()
const settings = useSettingsStore()
const quickLinksStore = useQuickLinksStore()

const visible = ref(false)
const selectedGroupId = ref(DEFAULT_QUICK_LINK_GROUP_ID)
const title = ref('')
const hint = computed(() => props.request?.getHint?.(selectedGroupId.value) ?? '')
let pending = false

watch(
  () => props.request,
  (request) => {
    if (!request) return
    quickLinksStore.ensureDefaultGroup()
    title.value =
      request.title ||
      t(
        settings.quickLinks.folderView
          ? 'quickLinks.folders.selectTitle'
          : 'quickLinks.groups.selectTitle',
      )
    const currentGroupId = request.currentGroupId
    selectedGroupId.value = quickLinksStore.groups.some((group) => group.id === currentGroupId)
      ? currentGroupId!
      : (quickLinksStore.groups[0]?.id ?? DEFAULT_QUICK_LINK_GROUP_ID)
    pending = true
    visible.value = true
  },
  { immediate: true },
)

function settle(groupId: string | null) {
  if (!pending) return
  pending = false
  visible.value = false
  emit('resolve', groupId)
}

onBeforeUnmount(() => settle(null))
</script>

<template>
  <CompactDialog
    v-model="visible"
    :title="title"
    width="min(360px, 92vw)"
    dialog-class="quick-link-group-select-dialog"
    destroy-on-close
    @closed="settle(null)"
  >
    <el-select v-model="selectedGroupId" style="width: 100%">
      <el-option
        v-for="group in quickLinksStore.groups"
        :key="group.id"
        :label="group.name"
        :value="group.id"
      />
    </el-select>
    <div v-if="hint" class="quick-link-group-select-dialog__hint">
      {{ hint }}
    </div>
    <template #footer>
      <el-button round @click="settle(null)">{{ t('common.cancel') }}</el-button>
      <el-button type="primary" round @click="settle(selectedGroupId)">{{
        t('common.confirm')
      }}</el-button>
    </template>
  </CompactDialog>
</template>

<style lang="scss">
.quick-link-group-select-dialog__hint {
  margin-top: 8px;
  font-size: var(--el-font-size-extra-small);
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}
</style>
