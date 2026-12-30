<script setup lang="ts">
import { onLongPress } from '@vueuse/core'

import { useTranslation } from 'i18next-vue'

import type { QuickLink, QuickLinkGroup } from '@/shared/quickLinks'
import { useSettingsStore } from '@/shared/settings'

import { useDragClickGuard } from '@newtab/composables/useDragClickGuard'
import { useDismissOnOutsideContextMenu } from '@newtab/composables/useVirtualContextMenu'
import { isTouchEvent } from '@newtab/shared/touch'

import FolderLink from './FolderLink.vue'
import FolderPanelHeader from './FolderPanelHeader.vue'
import FolderPreview from './FolderPreview.vue'

defineProps<{
  group: QuickLinkGroup
  popperClass: string
}>()
const emit = defineEmits<{
  folderMenu: [event: MouseEvent | PointerEvent]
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
const { handleClickCapture, suppressUntilPointerUp, isSuppressed } = useDragClickGuard()

useDismissOnOutsideContextMenu(
  visible,
  () => {
    visible.value = false
  },
  '.dock-folder-popper, .el-dropdown__popper',
)

onLongPress(triggerRef, (event) => {
  if (!isTouchEvent(event)) return
  suppressUntilPointerUp()
  emit('folderMenu', event)
})

function handleFolderContextMenu(event: MouseEvent) {
  if (isSuppressed()) return
  emit('folderMenu', event)
}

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
        @click.capture="handleClickCapture"
        @contextmenu.stop.prevent="handleFolderContextMenu"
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
        max-height="min(calc(var(--dock-folder-row-height) * 3 + var(--dock-folder-grid-gap) * 2), calc(100dvh - 150px))"
        wrap-class="dock-folder-panel__scroll"
        view-class="dock-folder-panel__grid"
      >
        <folder-link
          v-for="(item, index) in group.items"
          :key="item.id ?? item.url"
          :item="item"
          :open-in-new-tab="settings.dock.openInNewTab"
          touch-menu
          @open="visible = false"
          @menu="(event, target) => emit('itemMenu', event, target, index)"
        />
      </el-scrollbar>
      <p v-else class="dock-folder-panel__empty">{{ t('quickLinks.folders.empty') }}</p>
    </div>
  </el-popover>
</template>

<style>
.dock-folder-popper.el-popper {
  max-width: calc(100vw - 24px);
}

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
