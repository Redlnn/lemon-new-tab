<script setup lang="ts">
import type { QuickLinkGroup } from '@/shared/quickLinks'
import { folderKey } from '@/shared/quickLinks/folderViewOrder'

import { buildQuickLinkGroupItems } from '../composables/quickLinkDisplayItems'
import { TOP_SITES_DND_GROUP_ID } from '../composables/useQuickLinkDnd'
import type { VirtualQuickLinkDnd } from '../composables/useVirtualQuickLinkDnd'

import FolderPreview from './FolderPreview.vue'
import type { QuickLinkItemPresentation } from './quickLinkItemPresentation'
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
const indexOf = (id: string) => props.positions.get(folderKey(id))!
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
    v-for="(folder, index) in folders"
    :key="folder.id"
    v-show="indexOf(folder.id) >= (pageStart ?? 0) && indexOf(folder.id) < (pageEnd ?? Infinity)"
    :style="position(indexOf(folder.id))"
    :id="folderKey(folder.id)"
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
      :data-virtual-index="indexOf(folder.id)"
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
      @keydown.alt.left.prevent="
        indexOf(folder.id) > 0 && emit('move', folderKey(folder.id), indexOf(folder.id) - 1)
      "
      @keydown.alt.right.prevent="emit('move', folderKey(folder.id), indexOf(folder.id) + 2)"
      @contextmenu.prevent="folder.id !== TOP_SITES_DND_GROUP_ID && emit('menu', $event, folder.id)"
      @click="emit('open', active === folder.id ? undefined : folder.id)"
    >
      <span :class="presentation ? 'quick-links__item-link' : 'quick-folders__link'">
        <span
          :class="{ 'quick-links__icon-container': presentation }"
          :style="{ marginBottom: presentation?.iconTitleGap }"
        >
          <span
            :class="
              presentation
                ? ['quick-links__icon', presentation.iconClass, { border: presentation.iconBorder }]
                : 'launchpad-item__icon quick-folders__launch-icon'
            "
          >
            <folder-preview class="quick-folders__preview" :items="folder.items" />
          </span>
        </span>
        <el-text
          v-if="!presentation || presentation.showTitle"
          truncated
          :class="presentation ? 'quick-links__title' : 'launchpad-item__label'"
          :style="{ width: presentation?.titleWidth }"
          >{{ folder.name }}</el-text
        >
      </span>
    </button>
  </quick-link-sortable-item>
  <div class="quick-folders__overlay" />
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
