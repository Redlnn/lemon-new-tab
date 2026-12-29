<script setup lang="ts">
import { OnLongPress } from '@vueuse/components'

import Pin12Regular from '~icons/fluent/pin-12-regular'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import { useDragClickGuard } from '@newtab/composables/useDragClickGuard'
import { isTouchEvent } from '@newtab/shared/touch'

import type { QuickLinkViewItem } from '../composables/quickLinksViewModel'
import {
  handleBatchEditableLinkClick,
  handleQuickLinkAuxClick,
  isQuickLinkBatchEditable,
} from '../utils/quickLink'

import BatchRemoveButton from './BatchRemoveButton.vue'
import FaviconImage from './FaviconImage.vue'

const props = defineProps<{
  item: QuickLinkViewItem
  openInNewTab: boolean
  showPin?: boolean
  editing?: boolean
  touchMenu?: boolean
}>()

const emit = defineEmits<{
  edit: [event: MouseEvent, id: string]
  remove: [id: string]
  menu: [event: MouseEvent | PointerEvent, item: QuickLinkViewItem]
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
  <div class="launchpad-item-cell" :class="{ 'quick-batch-item': editable }">
    <batch-remove-button
      v-if="editable && item.id"
      :title="item.title"
      @remove="emit('remove', item.id)"
    />
    <component
      :is="touchMenu ? OnLongPress : 'a'"
      v-bind="touchMenu ? longPressProps : undefined"
      class="launchpad-item"
      :title="item.title"
      :href="item.url"
      :target="openInNewTab ? '_blank' : '_self'"
      :rel="openInNewTab ? 'noopener noreferrer' : undefined"
      @click.capture="handleClickCapture"
      @contextmenu.prevent="handleContextMenu"
      @click="open"
      @auxclick="handleAuxClick"
    >
      <div class="launchpad-item__icon">
        <favicon-image
          :url="item.url"
          :favicon="item.favicon"
          :icon="item.icon"
          :title="item.title"
          :alt="item.title"
        />
      </div>
      <el-text :line-clamp="1" truncated class="launchpad-item__label">
        <el-icon v-if="showPin && item.isPinned"><pin12-regular /></el-icon>
        {{ item.title }}
      </el-text>
    </component>
  </div>
</template>
