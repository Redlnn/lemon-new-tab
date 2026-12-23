<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue'

import { createAppDialogRegistry } from '../composables/appDialogRegistry'
import { useAppDialogs, type SimpleDialogName } from '../composables/appDialogs'
import { usePermission } from '../composables/usePermission'
import type { useRetiredCloudSync } from '../composables/useRetiredCloudSync'

defineProps<{ retirement: ReturnType<typeof useRetiredCloudSync> }>()
defineEmits<{ quickLinksSaved: [] }>()
const dialogs = useAppDialogs()
const registry = createAppDialogRegistry(
  (name) => dialogs.reset(name),
  () => dialogs.resetGroupSelect(),
)
dialogs.setPrefetcher(registry.prefetch)
onScopeDispose(() => dialogs.setPrefetcher(null))

const appDialogComponents = registry.simple
const AddQuickLinkDialog = registry.quickLink
const QuickLinkGroupSelectDialog = registry.groupSelect
const PermissionDialog = registry.permission
const SyncRetirementDialog = registry.syncRetirement
const names = Object.keys(appDialogComponents) as SimpleDialogName[]
const mountedDialogs = computed(() =>
  names.filter((name) => Boolean(dialogs.states[name] && appDialogComponents[name])),
)
const quickLinkVisible = computed({
  get: () => dialogs.states.quickLink?.visible ?? false,
  set: (visible) => {
    if (!visible) dialogs.close('quickLink')
  },
})
const permissionState = !__LEMON_IS_WEB__ && PermissionDialog ? usePermission() : null
const permissionLoaded = ref(false)
if (permissionState) {
  // 宿主首屏挂载；启动期间已有权限请求也不能丢失，界面资源按需加载。
  watch(
    permissionState.permissionDialogVisible,
    (visible) => {
      if (visible) permissionLoaded.value = true
    },
    { immediate: true, flush: 'sync' },
  )
}
</script>

<template>
  <component
    :is="appDialogComponents[name]"
    v-for="name in mountedDialogs"
    :key="name"
    :model-value="dialogs.states[name]?.visible ?? false"
    @update:model-value="!$event && dialogs.close(name)"
  />
  <AddQuickLinkDialog
    v-if="dialogs.states.quickLink"
    v-model="quickLinkVisible"
    :request="dialogs.quickLink.request"
    @saved="$emit('quickLinksSaved')"
  />
  <QuickLinkGroupSelectDialog
    v-if="dialogs.groupSelectMounted.value"
    :request="dialogs.groupSelect.request"
    @resolve="dialogs.finishGroupSelect"
  />
  <PermissionDialog
    v-if="PermissionDialog && permissionState && permissionLoaded"
    v-model="permissionState.permissionDialogVisible.value"
    :hostname="permissionState.currentHostname.value"
    :only-all="permissionState.currentOnlyAll.value"
    :context="permissionState.currentContext.value"
    @result="permissionState.onPermissionDialogResult"
  />
  <SyncRetirementDialog
    v-if="SyncRetirementDialog && retirement.dialogLoaded.value"
    :model-value="retirement.dialogVisible.value"
    @update:model-value="!$event && retirement.closeDialog()"
    @download="retirement.downloadCloudData"
    @delete="retirement.deleteCloudData"
  />
</template>
