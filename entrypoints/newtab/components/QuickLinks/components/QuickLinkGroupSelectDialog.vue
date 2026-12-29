<script setup lang="ts">
import type { InputInstance } from 'element-plus'
import { useTranslation } from 'i18next-vue'
import AddRound from '~icons/ic/round-add'
import CheckRound from '~icons/ic/round-check'

import {
  DEFAULT_QUICK_LINK_GROUP_ID,
  MAX_QUICK_LINK_GROUP_NAME_LENGTH,
  useQuickLinksStore,
} from '@/shared/quickLinks'
import { useSettingsStore } from '@/shared/settings'

import CompactDialog from '@newtab/components/CompactDialog.vue'
import type { QuickLinkGroupSelectRequest } from '@newtab/composables/appDialogs'
import { isOnlyTouchDevice } from '@newtab/shared/touch'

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
const creating = ref(false)
const renamingGroupId = ref<string | null>(null)
const renameDraft = ref('')
const renameInputFocused = ref(false)
const isComposing = ref(false)
const renameInputRef = useTemplateRef<InputInstance>('renameInputRef')

const addGroupLabel = computed(() =>
  t(
    settings.quickLinks.folderView ? 'quickLinks.groups.addFolder' : 'a11y.addQuickLinksGroup',
  ),
)
const isRenaming = computed(
  () => renamingGroupId.value !== null && renamingGroupId.value === selectedGroupId.value,
)
const hint = computed(() => props.request?.getHint?.(selectedGroupId.value) ?? '')
let pending = false

watch(
  () => props.request,
  (request) => {
    if (!request) return
    quickLinksStore.ensureDefaultGroup()
    creating.value = false
    renamingGroupId.value = null
    renameDraft.value = ''
    renameInputFocused.value = false
    isComposing.value = false
    title.value =
      request.title ||
      t(
        settings.quickLinks.folderView
          ? 'quickLinks.folders.selectTitle'
          : 'quickLinks.groups.selectTitle',
      )
    const { currentGroupId } = request
    selectedGroupId.value = quickLinksStore.groups.some((group) => group.id === currentGroupId)
      ? currentGroupId!
      : (quickLinksStore.groups[0]?.id ?? DEFAULT_QUICK_LINK_GROUP_ID)
    pending = true
    visible.value = true
  },
  { immediate: true },
)

watch(selectedGroupId, (nextId, prevId) => {
  if (renamingGroupId.value && renamingGroupId.value === prevId && nextId !== prevId) {
    void commitRename(true)
  }
})

async function commitRename(closeAfter = true) {
  const groupId = renamingGroupId.value
  if (!groupId) return
  const draft = renameDraft.value
  if (closeAfter) {
    renamingGroupId.value = null
  }
  await quickLinksStore.renameGroup(groupId, draft)
  const updated = quickLinksStore.getGroup(groupId)
  if (updated && renamingGroupId.value === groupId) {
    renameDraft.value = updated.name
  }
}

async function handleCreateGroup() {
  if (creating.value) return
  creating.value = true
  try {
    await commitRename(true)
    const created = await quickLinksStore.createGroup('')
    selectedGroupId.value = created.id
    renamingGroupId.value = created.id
    renameDraft.value = created.name
    await nextTick()
    renameInputRef.value?.focus()
    renameInputRef.value?.select()
  } finally {
    creating.value = false
  }
}

function handleRenameBlur() {
  renameInputFocused.value = false
  void commitRename(false)
}

function handleRenameEnter(event: Event | KeyboardEvent) {
  if (isComposing.value || (event instanceof KeyboardEvent && event.isComposing)) return
  void commitRename(true)
}

function cancelRename(event?: Event | KeyboardEvent) {
  if (isComposing.value || (event instanceof KeyboardEvent && event.isComposing)) return
  const group = renamingGroupId.value ? quickLinksStore.getGroup(renamingGroupId.value) : null
  renameDraft.value = group?.name ?? ''
  renameInputFocused.value = false
  renamingGroupId.value = null
}

async function handleConfirm() {
  if (!pending || creating.value) return
  await commitRename(true)
  settle(selectedGroupId.value)
}

function settle(groupId: string | null) {
  if (!pending) return
  pending = false
  renamingGroupId.value = null
  renameDraft.value = ''
  renameInputFocused.value = false
  isComposing.value = false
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
    :close-on-press-escape="!renameInputFocused"
    destroy-on-close
    @closed="settle(null)"
  >
    <div class="quick-link-group-select-dialog__row">
      <el-select v-model="selectedGroupId" class="quick-link-group-select-dialog__select">
        <el-option
          v-for="group in quickLinksStore.groups"
          :key="group.id"
          :label="group.name"
          :value="group.id"
        />
      </el-select>
      <el-tooltip :content="addGroupLabel" placement="top" :disabled="isOnlyTouchDevice">
        <el-button
          class="quick-link-group-select-dialog__add"
          :icon="AddRound"
          :loading="creating"
          :aria-label="addGroupLabel"
          @click="handleCreateGroup"
        />
      </el-tooltip>
    </div>
    <div v-if="isRenaming" class="quick-link-group-select-dialog__rename">
      <el-input
        ref="renameInputRef"
        v-model="renameDraft"
        :maxlength="MAX_QUICK_LINK_GROUP_NAME_LENGTH"
        :placeholder="t('quickLinks.groups.rename')"
        @compositionstart="isComposing = true"
        @compositionend="isComposing = false"
        @focus="renameInputFocused = true"
        @blur="handleRenameBlur"
        @keydown.enter.prevent="handleRenameEnter"
        @keydown.esc.stop.prevent="cancelRename"
      />
      <el-button
        class="quick-link-group-select-dialog__rename-confirm"
        :icon="CheckRound"
        :aria-label="t('common.confirm')"
        @click="void commitRename(true)"
      />
    </div>
    <div v-if="hint" class="quick-link-group-select-dialog__hint">
      {{ hint }}
    </div>
    <template #footer>
      <el-button round @click="settle(null)">{{ t('common.cancel') }}</el-button>
      <el-button type="primary" round :disabled="creating" @click="handleConfirm">
        {{ t('common.confirm') }}
      </el-button>
    </template>
  </CompactDialog>
</template>

<style>
.quick-link-group-select-dialog__row,
.quick-link-group-select-dialog__rename {
  display: flex;
  gap: 8px;
  align-items: center;
}

.quick-link-group-select-dialog__select {
  flex: 1;
  min-width: 0;
}

.quick-link-group-select-dialog__add,
.quick-link-group-select-dialog__rename-confirm {
  flex-shrink: 0;
  width: 32px;
  padding: 0;
}

.quick-link-group-select-dialog__rename {
  margin-top: 10px;
}

.quick-link-group-select-dialog__hint {
  margin-top: 8px;
  font-size: var(--el-font-size-extra-small);
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}
</style>
