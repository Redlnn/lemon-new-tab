<script setup lang="ts" generic="T extends QuickLink">
import { OnLongPress } from '@vueuse/components'

import type { QuickLink } from '@/shared/quickLinks'
import { isValidUrl } from '@/shared/url'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import { useDragClickGuard } from '@newtab/composables/useDragClickGuard'
import { isTouchEvent } from '@newtab/shared/touch'

import {
  handleBatchEditableLinkClick,
  handleQuickLinkAuxClick,
  isQuickLinkBatchEditable,
} from '../utils/quickLink'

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
const editable = computed(() => isQuickLinkBatchEditable(props.item, props.editing))
const { handleClickCapture, suppressUntilPointerUp, isSuppressed } = useDragClickGuard()
const longPressProps = {
  as: 'a',
  onTrigger(event: PointerEvent) {
    if (isTouchEvent(event)) {
      suppressUntilPointerUp()
      emit('menu', event, props.item)
    }
  },
}
function handleContextMenu(event: MouseEvent) {
  if (isSuppressed()) return
  emit('menu', event, props.item)
}
function open(event: MouseEvent) {
  handleBatchEditableLinkClick(event, props.item, editable.value, {
    onEdit: (e, id) => emit('edit', e, id),
    onOpen: (e) => emit('open', e, props.item),
    openDialog: dialogs.open,
    openInNewTab: props.openInNewTab,
  })
}
function handleAuxClick(event: MouseEvent) {
  handleQuickLinkAuxClick(event, props.item, {
    disabled: editable.value || isSuppressed(),
    openInNewTab: props.openInNewTab,
  })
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
      @click.capture="handleClickCapture"
      @click="open"
      @auxclick="handleAuxClick"
      @contextmenu.stop.prevent="handleContextMenu"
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
