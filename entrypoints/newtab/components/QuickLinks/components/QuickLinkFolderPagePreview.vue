<script setup lang="ts">
import type { QuickLinkGroup } from '@/shared/quickLinks'

import type { QuickLinkDisplayItem } from '../composables/quickLinkDisplayItems'

import AddQuickLink from './AddQuickLink.vue'
import FolderPreview from './FolderPreview.vue'
import QuickLinkItem from './QuickLinkItem.vue'
import type { QuickLinkItemPresentation } from './quickLinkItemPresentation'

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
    <quick-link-item
      v-if="entry.kind === 'link'"
      :url="entry.item.url"
      :title="entry.item.title"
      :favicon="entry.item.favicon"
      :icon="entry.item.icon"
      :app-id="entry.item.appId"
      :pined="entry.item.isPinned"
      :presentation="presentation"
    />
    <div v-else-if="entry.kind === 'folder'" class="quick-folders__item quick-links__item">
      <span class="quick-links__item-link">
        <span
          class="quick-links__icon-container"
          :style="{ marginBottom: presentation.iconTitleGap }"
        >
          <span
            class="quick-links__icon"
            :class="[presentation.iconClass, { border: presentation.iconBorder }]"
            ><folder-preview class="quick-folders__preview" :items="entry.folder.items"
          /></span>
        </span>
        <el-text
          v-if="presentation.showTitle"
          truncated
          class="quick-links__title"
          :style="{ width: presentation.titleWidth }"
          >{{ entry.folder.name }}</el-text
        >
      </span>
    </div>
    <add-quick-link v-else :presentation="presentation" :tabindex="false" />
  </template>
</template>
