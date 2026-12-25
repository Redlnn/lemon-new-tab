<script setup lang="ts">
import type { QuickLink } from '@/shared/quickLinks'

import FaviconImage from './FaviconImage.vue'

defineProps<{ items: readonly QuickLink[] }>()
</script>

<template>
  <span class="folder-preview" aria-hidden="true">
    <span v-for="(item, i) in items.slice(0, 4)" :key="i" class="folder-preview__tile">
      <favicon-image
        draggable="false"
        v-bind="{ url: item.url, title: item.title, favicon: item.favicon, icon: item.icon }"
      />
    </span>
  </span>
</template>

<style>
.folder-preview {
  display: grid;
  grid-template: repeat(2, minmax(0, 1fr)) / repeat(2, minmax(0, 1fr));
  gap: 8%;
  pointer-events: none;
  user-select: none;
}

.folder-preview__tile {
  display: grid;
  place-items: center;
  container-type: size;
  overflow: hidden;
  border-radius: calc(var(--icon_border_radius) / 2);
}

.folder-preview .folder-preview__tile > * {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.folder-preview__tile > .favicon-image__auto-text {
  font-size: calc(64cqmin * var(--auto-text-scale, 1));
}

html.monet .folder-preview__tile > .favicon-image__auto-text {
  color: var(--le-monet-icon-fg);
  background-color: var(--le-monet-icon-bg);
}

html.monet
  :is(.quick-links__icon--opacity, .dock--opacity, .launchpad-item__icon)
  .folder-preview__tile
  > .favicon-image__auto-text {
  background-color: color-mix(
    in oklch,
    var(--le-monet-icon-bg),
    transparent var(--le-quick-links-strong-transparency)
  );
}
</style>
