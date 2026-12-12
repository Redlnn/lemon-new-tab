<script setup lang="ts">
import Pin12Regular from '~icons/fluent/pin-12-regular'

import { useAppDialogs } from '@newtab/composables/appDialogs'

import type { QuickLinkViewItem } from '../composables/quickLinksViewModel'
import { tryOpenBuiltInApp } from '../utils/quickLink'

import BatchRemoveButton from './BatchRemoveButton.vue'
import FaviconImage from './FaviconImage.vue'

const props = defineProps<{
  item: QuickLinkViewItem
  openInNewTab: boolean
  showPin?: boolean
  editing?: boolean
}>()

const emit = defineEmits<{
  edit: [event: MouseEvent, id: string]
  remove: [id: string]
  menu: [event: MouseEvent, item: QuickLinkViewItem]
}>()

const dialogs = useAppDialogs()
const editable = computed(
  () => Boolean(props.editing) && props.item.isPinned && Boolean(props.item.id) && !props.item.appId,
)

function open(event: MouseEvent) {
  if (editable.value && props.item.id) {
    event.preventDefault()
    emit('edit', event, props.item.id)
    return
  }
  tryOpenBuiltInApp(event, props.item, dialogs.open)
}
</script>

<template>
  <div class="launchpad-item-cell" :class="{ 'quick-batch-item': editable }">
    <batch-remove-button
      v-if="editable && item.id"
      :title="item.title"
      @remove="emit('remove', item.id)"
    />
    <a
      class="launchpad-item"
      :title="item.title"
      :href="item.url"
      :target="openInNewTab ? '_blank' : '_self'"
      :rel="openInNewTab ? 'noopener noreferrer' : undefined"
      @contextmenu.prevent="emit('menu', $event, item)"
      @click="open"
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
    </a>
  </div>
</template>
