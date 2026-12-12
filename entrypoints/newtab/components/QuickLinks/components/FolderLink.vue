<script setup lang="ts" generic="T extends QuickLink">
import { OnLongPress } from '@vueuse/components'

import type { QuickLink } from '@/shared/quickLinks'
import { isValidUrl } from '@/shared/url'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import { isTouchEvent } from '@newtab/shared/touch'

import { tryOpenBuiltInApp } from '../utils/quickLink'

import BatchRemoveButton from './BatchRemoveButton.vue'
import FaviconImage from './FaviconImage.vue'

const props = defineProps<{
  item: T
  openInNewTab: boolean
  editing?: boolean
  touchMenu?: boolean
}>()
const emit = defineEmits<{
  edit: [event: MouseEvent, id: string]
  remove: [id: string]
  menu: [event: MouseEvent | PointerEvent, item: T]
  open: [event: MouseEvent, item: T]
}>()
const dialogs = useAppDialogs()
const editable = computed(
  () =>
    Boolean(props.editing) &&
    (!('isPinned' in props.item) || Boolean(props.item.isPinned)) &&
    Boolean(props.item.id) &&
    !props.item.appId,
)
const longPressProps = {
  as: 'a',
  onTrigger(event: PointerEvent) {
    if (isTouchEvent(event)) emit('menu', event, props.item)
  },
}
function open(event: MouseEvent) {
  if (editable.value && props.item.id) {
    event.preventDefault()
    emit('edit', event, props.item.id)
    return
  }
  emit('open', event, props.item)
  tryOpenBuiltInApp(event, props.item, dialogs.open)
}
</script>
<template>
  <div class="folder-link-cell" :class="{ 'quick-batch-item': editable }">
    <batch-remove-button
      v-if="editable && item.id"
      :title="item.title"
      @remove="emit('remove', item.id)"
    />
    <component
      :is="touchMenu ? OnLongPress : 'a'"
      v-bind="touchMenu ? longPressProps : undefined"
      class="dock-folder-panel__link"
      :title="item.title"
      :href="isValidUrl(item.url) ? item.url : '#'"
      :target="openInNewTab ? '_blank' : '_self'"
      :rel="openInNewTab ? 'noopener noreferrer' : undefined"
      draggable="false"
      @click="open"
      @contextmenu.stop.prevent="emit('menu', $event, item)"
    >
      <span class="dock-folder-panel__favicon">
        <favicon-image
          :url="item.url"
          :favicon="item.favicon"
          :icon="item.icon"
          :title="item.title"
        />
      </span>
      <span class="dock-folder-panel__label">{{ item.title }}</span>
    </component>
  </div>
</template>
<style>
.folder-link-cell {
  width: 100%;
  min-width: 0;
}
</style>
