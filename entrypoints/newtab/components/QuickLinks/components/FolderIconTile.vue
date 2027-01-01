<script setup lang="ts">
import type { QuickLinkGroup } from '@/shared/quickLinks'

import type { QuickLinkItemPresentation } from '../composables/quickLinkDisplayItems'

import FolderPreview from './FolderPreview.vue'

defineProps<{
  folder: QuickLinkGroup
  presentation?: QuickLinkItemPresentation
}>()
</script>

<template>
  <span :class="presentation ? 'quick-links__item-link' : 'quick-folders__link'">
    <span
      :class="presentation ? 'quick-links__icon-container' : 'quick-folders__icon'"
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
    >
      {{ folder.name }}
    </el-text>
  </span>
</template>
