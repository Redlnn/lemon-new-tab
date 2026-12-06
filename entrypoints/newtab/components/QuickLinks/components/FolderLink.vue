<script setup lang="ts">
import { resolveBuiltInAppId } from '@/shared/builtinApps'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import { isValidUrl } from '@newtab/shared/utils'

import type { QuickLinkDisplayItem } from '../composables/quickLinkDisplayItems'

import BatchRemoveButton from './BatchRemoveButton.vue'
import FolderLinkContent from './FolderLinkContent.vue'
const props = defineProps<{ item: QuickLinkDisplayItem; openInNewTab: boolean; editing: boolean }>()
const emit = defineEmits<{
  edit: [event: MouseEvent, id: string]
  remove: [id: string]
  menu: [event: MouseEvent, item: QuickLinkDisplayItem]
}>()
const dialogs = useAppDialogs()
const editable = computed(
  () => props.editing && props.item.isPinned && props.item.id && !props.item.appId,
)
function open(event: MouseEvent) {
  if (editable.value && props.item.id) {
    event.preventDefault()
    emit('edit', event, props.item.id)
    return
  }
  const app = resolveBuiltInAppId(props.item)
  if (app) {
    event.preventDefault()
    dialogs.open(app)
  }
}
</script>
<template>
  <div class="folder-link-cell" :class="{ 'quick-batch-item': editable }">
    <batch-remove-button
      v-if="editable && item.id"
      :title="item.title"
      @remove="emit('remove', item.id)"
    />
    <a
      class="dock-folder-panel__link"
      :title="item.title"
      :href="isValidUrl(item.url) ? item.url : '#'"
      :target="openInNewTab ? '_blank' : '_self'"
      :rel="openInNewTab ? 'noopener noreferrer' : undefined"
      draggable="false"
      @click="open"
      @contextmenu.stop.prevent="emit('menu', $event, item)"
    >
      <folder-link-content :item="item" />
    </a>
  </div>
</template>
<style>
.folder-link-cell {
  width: 100%;
  min-width: 0;
}
</style>
