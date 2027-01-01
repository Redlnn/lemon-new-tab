<script setup lang="ts">
import type { QuickLinkGroup } from '@/shared/quickLinks'
import { folderKey } from '@/shared/quickLinks/folderViewOrder'

import {
  buildQuickLinkGroupItems,
  type QuickLinkItemPresentation,
} from '../composables/quickLinkDisplayItems'
import { TOP_SITES_DND_GROUP_ID } from '../composables/useQuickLinkDnd'
import type { VirtualQuickLinkDnd } from '../composables/useVirtualQuickLinkDnd'

import FolderIconTile from './FolderIconTile.vue'
import QuickLinkSortableItem from './QuickLinkSortableItem.vue'
const props = defineProps<{
  active?: string
  folders: QuickLinkGroup[]
  positions: Map<string, number>
  pageStart?: number
  pageEnd?: number
  position: (index: number) => { gridRow: number; gridColumn: number }
  presentation?: QuickLinkItemPresentation
  controller: VirtualQuickLinkDnd
}>()
const emit = defineEmits<{
  move: [key: string, slot: number]
  open: [id: string | undefined]

  menu: [event: MouseEvent, id: string]
}>()
const folderEntries = computed(() =>
  props.folders.map((folder, index) => {
    const key = folderKey(folder.id)
    const positionIndex = props.positions.get(key) ?? -1
    return { folder, index, key, positionIndex }
  }),
)
const buttons = useTemplateRef<HTMLButtonElement[]>('buttons')
watchEffect(
  (cleanup) => {
    const unregister: (() => void)[] = []
    const start = props.pageStart ?? 0
    const end = props.pageEnd ?? Infinity
    const groups = new Map(props.folders.map((group) => [group.id, group]))
    for (const button of buttons.value ?? []) {
      const id = button.dataset.groupId
      if (
        !id ||
        Number(button.dataset.virtualIndex) < start ||
        Number(button.dataset.virtualIndex) >= end ||
        id === props.active ||
        id === TOP_SITES_DND_GROUP_ID
      )
        continue
      const group = groups.get(id)
      if (!group) continue
      props.controller.grids.set(id, {
        groupId: id,
        items: () => buildQuickLinkGroupItems(group),
        columns: () => 1,
        enabled: () => true,
        hit: () => group.items.length,
        reveal: async () => {
          button.focus({ preventScroll: true })
        },
      })
      const entry = props.controller.grids.get(id)
      unregister.push(() => {
        if (props.controller.grids.get(id) === entry) props.controller.grids.delete(id)
      })
    }
    cleanup(() => {
      for (const remove of unregister) remove()
    })
  },
  { flush: 'post' },
)
</script>

<template>
  <quick-link-sortable-item
    v-for="{ folder, index, key, positionIndex } in folderEntries"
    :key="folder.id"
    v-show="positionIndex >= (pageStart ?? 0) && positionIndex < (pageEnd ?? Infinity)"
    :style="position(positionIndex)"
    :id="key"
    :index="index"
    manual
    type="quick-link-group"
    accept="quick-link-group"
    :data="{
      kind: 'quick-link-group',
      groupId: folder.id,
      source: presentation ? 'quick-links' : 'launchpad',
      sortableIndex: index,
      storeIndex: index,
    }"
    @touch-menu="folder.id !== TOP_SITES_DND_GROUP_ID && emit('menu', $event, folder.id)"
  >
    <button
      ref="buttons"
      :data-virtual-index="positionIndex"
      :data-group-id="folder.id"
      :id="(presentation ? 'quick-links' : 'launchpad') + '-folder-' + folder.id"
      aria-haspopup="dialog"
      :aria-expanded="active === folder.id"
      :class="[
        presentation ? 'quick-links__item' : 'launchpad-item',
        { 'quick-folders__item--target': controller.preview.value?.groupId === folder.id },
      ]"
      type="button"
      class="quick-folders__item"
      :title="folder.name"
      @keydown.alt.left.prevent="positionIndex > 0 && emit('move', key, positionIndex - 1)"
      @keydown.alt.right.prevent="emit('move', key, positionIndex + 2)"
      @contextmenu.prevent="folder.id !== TOP_SITES_DND_GROUP_ID && emit('menu', $event, folder.id)"
      @click="emit('open', active === folder.id ? undefined : folder.id)"
    >
      <folder-icon-tile :folder="folder" :presentation="presentation" />
    </button>
  </quick-link-sortable-item>
</template>

<style>
.quick-folders__item {
  place-self: center;
  min-width: 0;
  font: inherit;
  color: inherit;
  cursor: pointer;
  background: transparent;
  border: 0;
}

.quick-folders__item.quick-links__item {
  padding: 0;
}

.quick-folders__link {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
}

.quick-folders__icon {
  display: flex;
  justify-content: center;
  width: 100%;
}

.quick-folders__launch-icon {
  background-color: rgb(255 255 255 / 15%);
}

.quick-folders__preview {
  width: 72%;
  height: 72%;
}

.quick-folders__item--target {
  outline: 2px solid var(--el-color-primary);
  border-radius: 8px;
}
</style>
