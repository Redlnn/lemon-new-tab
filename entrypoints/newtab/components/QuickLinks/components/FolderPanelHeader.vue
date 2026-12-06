<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import AddRound from '~icons/ic/round-add'

defineProps<{ name?: string; add?: boolean }>()
const emit = defineEmits<{ add: [] }>()
const { t } = useTranslation()
</script>

<template>
  <div class="dock-folder-panel__header">
    <slot name="title"><span class="dock-folder-panel__title">{{ name }}</span></slot>
    <div class="folder-panel-actions">
      <slot />
      <el-button
        v-if="add"
        :icon="AddRound"
        :aria-label="t('quickLinks.addLink')"
        circle
        text
        @click="emit('add')"
      />
    </div>
  </div>
</template>

<style>
.folder-panel-actions {
  display: flex;
  flex: none;
}

.folder-panel-actions .el-button + .el-button {
  margin-left: 0;
}
</style>
