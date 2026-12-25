<script setup lang="ts">
import { DragOverlay } from '@dnd-kit/vue'

import type { QuickLinkGroup } from '@/shared/quickLinks'

import type { QuickLinkDndData } from '../composables/useQuickLinkDnd'

import FaviconImage from './FaviconImage.vue'
import FolderPreview from './FolderPreview.vue'

const props = defineProps<{
  folders?: readonly QuickLinkGroup[]
  data?: QuickLinkDndData | null
}>()

const folder = computed(() =>
  props.data?.kind === 'quick-link-group'
    ? props.folders?.find((group) => group.id === props.data?.groupId)
    : undefined,
)
</script>

<template>
  <DragOverlay :drop-animation="null">
    <div
      v-if="folder || data?.kind === 'quick-link'"
      class="quick-link-dnd-overlay"
      :class="data && `quick-link-dnd-overlay--${data.source}`"
    >
      <div class="quick-link-dnd-overlay__icon">
        <folder-preview v-if="folder" :items="folder.items" />
        <favicon-image
          v-else-if="data?.kind === 'quick-link'"
          draggable="false"
          :url="data.url"
          :title="data.title"
          :favicon="data.favicon"
          :icon="data.icon"
        />
      </div>
      <div class="quick-link-dnd-overlay__title">
        {{ folder?.name ?? (data?.kind === 'quick-link' ? data.title : '') }}
      </div>
    </div>
  </DragOverlay>
</template>
