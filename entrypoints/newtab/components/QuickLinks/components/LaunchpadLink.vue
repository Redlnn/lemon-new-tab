<script setup lang="ts">
import Pin12Regular from '~icons/fluent/pin-12-regular'

import type { QuickLinkViewItem } from '../composables/quickLinksViewModel'

import FaviconImage from './FaviconImage.vue'

defineProps<{ item: QuickLinkViewItem; openInNewTab: boolean; showPin?: boolean }>()
</script>

<template>
  <a
    class="launchpad-item"
    :class="{ 'launchpad-item--pined': item.isPinned }"
    :title="item.title"
    :href="item.url"
    :target="openInNewTab ? '_blank' : '_self'"
    :rel="openInNewTab ? 'noopener noreferrer' : undefined"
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
</template>
