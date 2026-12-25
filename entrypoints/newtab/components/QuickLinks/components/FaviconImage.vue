<script setup lang="ts">
import type { Component } from 'vue'

import { autoTextIconCssVars } from '@/shared/media'

import { useQuickLinkFavicon } from '../composables/useQuickLinkFavicon'

const props = defineProps<{
  url: string
  favicon?: string
  icon?: Component
  title?: string
  alt?: string
}>()

const { src, pending, autoTextIcon, isShapedTextIcon, isPlainTextIcon } = useQuickLinkFavicon(
  () => props,
)
const autoTextStyle = computed(() => autoTextIconCssVars(autoTextIcon.value))
</script>

<template>
  <component v-if="icon" :is="icon" class="favicon-image__component" aria-hidden="true" />
  <span v-else-if="autoTextIcon" class="favicon-image__auto-text" :style="autoTextStyle">
    {{ autoTextIcon.text }}
  </span>
  <img
    v-else
    :src="src"
    :class="{
      'favicon-image--pending': pending,
      'favicon-image--text': isPlainTextIcon,
      'favicon-image--text-shaped': isShapedTextIcon,
    }"
    :alt="alt"
  />
</template>

<style>
.favicon-image--pending {
  opacity: 0;
}

.favicon-image__auto-text {
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 600;
  line-height: 1;
  color: var(--auto-icon-light);
  white-space: nowrap;
  user-select: none;
}

html.dark .favicon-image__auto-text {
  color: var(--auto-icon-dark);
}
</style>
