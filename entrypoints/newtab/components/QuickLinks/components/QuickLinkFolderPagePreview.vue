<script setup lang="ts">
import type { QuickLinkGroup } from '@/shared/quickLinks'

import type {
  QuickLinkDisplayItem,
  QuickLinkItemPresentation,
} from '../composables/quickLinkDisplayItems'

import AddQuickLink from './AddQuickLink.vue'
import FolderIconTile from './FolderIconTile.vue'
import QuickLinkItem from './QuickLinkItem.vue'

defineProps<{
  entries: (
    | { kind: 'link'; item: QuickLinkDisplayItem }
    | { kind: 'folder'; folder: QuickLinkGroup }
    | { kind: 'add' }
  )[]
  presentation: QuickLinkItemPresentation
}>()
</script>

<template>
  <template v-for="(entry, index) in entries" :key="index">
    <quick-link-item v-if="entry.kind === 'link'" :item="entry.item" :presentation="presentation" />
    <div v-else-if="entry.kind === 'folder'" class="quick-folders__item quick-links__item">
      <folder-icon-tile :folder="entry.folder" :presentation="presentation" />
    </div>
    <add-quick-link v-else :presentation="presentation" :tabindex="false" />
  </template>
</template>
