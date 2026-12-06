<script setup lang="ts">
import type { QuickLink } from '@/shared/quickLinks'

import FaviconImage from './FaviconImage.vue'
defineProps<{ item: QuickLink }>()
</script>
<template>
  <span class="dock-folder-panel__favicon">
    <favicon-image :url="item.url" :favicon="item.favicon" :icon="item.icon" :title="item.title" />
  </span>
  <span class="dock-folder-panel__label">{{ item.title }}</span>
</template>
