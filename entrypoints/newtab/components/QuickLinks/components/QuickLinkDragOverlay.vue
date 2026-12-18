<script setup lang="ts">
import { DragOverlay } from '@dnd-kit/vue'

import { getFaviconURL, resolveDisplayImageUrl } from '@/shared/media'
import type { QuickLinkGroup } from '@/shared/quickLinks'

import type { QuickLinkDndData } from '../composables/useQuickLinkDnd'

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

const iconUrl = computed(() => {
  if (props.data?.kind !== 'quick-link') return ''
  return resolveDisplayImageUrl(props.data.favicon) || getFaviconURL(props.data.url).value
})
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
        <component
          v-else-if="data?.kind === 'quick-link' && data.icon"
          :is="data.icon"
          class="quick-link-dnd-overlay__icon-component"
          aria-hidden="true"
        />
        <span v-else :style="{ backgroundImage: `url(${iconUrl})` }"></span>
      </div>
      <div class="quick-link-dnd-overlay__title">
        {{ folder?.name ?? (data?.kind === 'quick-link' ? data.title : '') }}
      </div>
    </div>
  </DragOverlay>
</template>
