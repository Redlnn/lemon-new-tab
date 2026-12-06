<script setup lang="ts">
import { OnLongPress } from '@vueuse/components'

import { useTranslation } from 'i18next-vue'

import type { QuickLink, QuickLinkGroup } from '@/shared/quickLinks'
import { useSettingsStore } from '@/shared/settings'

import { isTouchEvent } from '@newtab/shared/touch'

import FolderLinkContent from './FolderLinkContent.vue'
import FolderPanelHeader from './FolderPanelHeader.vue'
import FolderPreview from './FolderPreview.vue'

defineProps<{
  group: QuickLinkGroup
  popperClass: string
}>()
const emit = defineEmits<{
  folderMenu: [event: MouseEvent]
  openItem: [event: MouseEvent, item: QuickLink]
  itemMenu: [event: MouseEvent | PointerEvent, item: QuickLink, index: number]
  add: []
  show: []
  hide: []
}>()
const { t } = useTranslation()
const settings = useSettingsStore()
const visible = ref(false)
const triggerRef = useTemplateRef<HTMLElement>('trigger')
const panelRef = useTemplateRef<HTMLElement>('panel')
async function onShow() {
  await nextTick()
  panelRef.value?.focus({ preventScroll: true })
}

onBeforeUnmount(() => emit('hide'))

function close() {
  visible.value = false
  triggerRef.value?.focus({ preventScroll: true })
}

function addLink() {
  visible.value = false
  emit('add')
}

function openItem(event: MouseEvent, item: QuickLink) {
  visible.value = false
  emit('openItem', event, item)
}

function onLongPress(event: PointerEvent, item: QuickLink, index: number) {
  if (isTouchEvent(event)) emit('itemMenu', event, item, index)
}
</script>

<template>
  <el-popover
    v-model:visible="visible"
    trigger="click"
    transition="dock-folder-fade"
    :show-after="0"
    :hide-after="0"
    :persistent="false"
    placement="top"
    :width="360"
    :show-arrow="false"
    :offset="16"
    :popper-class="`${popperClass} dock-folder-popper`"
    @before-enter="emit('show')"
    @show="onShow"
    @after-leave="emit('hide')"
  >
    <template #reference>
      <div
        ref="trigger"
        class="dock-item dock-folder"
        role="button"
        tabindex="0"
        :title="group.name"
        :aria-label="group.name"
        aria-haspopup="dialog"
        :aria-expanded="visible"
        @contextmenu.stop.prevent="emit('folderMenu', $event)"
        @keydown.enter.prevent="visible = !visible"
        @keydown.space.prevent="visible = !visible"
        @keydown.esc.stop.prevent="close"
      >
        <folder-preview :items="group.items" class="dock-folder__preview" />
      </div>
    </template>
    <div
      ref="panel"
      class="dock-folder-panel noselect"
      role="dialog"
      tabindex="-1"
      :aria-label="group.name"
      @keydown.esc.stop.prevent="close"
      @contextmenu.stop.prevent
      @dragstart.prevent
    >
      <folder-panel-header :name="group.name" add @add="addLink" />
      <el-scrollbar
        v-if="group.items.length"
        max-height="min(calc(var(--dock-folder-row-height) * 3 + var(--dock-folder-grid-gap) * 2), 50dvh)"
        wrap-class="dock-folder-panel__scroll"
        view-class="dock-folder-panel__grid"
      >
        <OnLongPress
          v-for="(item, index) in group.items"
          :key="item.id ?? item.url"
          as="a"
          class="dock-folder-panel__link"
          draggable="false"
          :href="item.url"
          :target="settings.dock.openInNewTab ? '_blank' : '_self'"
          :rel="settings.dock.openInNewTab ? 'noopener noreferrer' : undefined"
          :title="item.title"
          @click="openItem($event, item)"
          @contextmenu.stop.prevent="emit('itemMenu', $event, item, index)"
          @trigger="onLongPress($event, item, index)"
        >
          <folder-link-content :item="item" />
        </OnLongPress>
      </el-scrollbar>
      <p v-else class="dock-folder-panel__empty">{{ t('quickLinks.folders.empty') }}</p>
    </div>
  </el-popover>
</template>

<style>
.dock-folder .dock-folder__preview {
  width: 76%;
  height: 76%;
}

.dock-folder-panel {
  --dock-folder-row-height: 90px;
  --dock-folder-grid-gap: 8px;

  outline: none;
}

.dock-folder-fade-enter-active {
  transition: opacity 0.1s ease-out;
}

.dock-folder-fade-leave-active {
  transition: opacity 0.1s ease-in;
}

.dock-folder-fade-enter-from,
.dock-folder-fade-leave-to {
  opacity: 0;
}
</style>
