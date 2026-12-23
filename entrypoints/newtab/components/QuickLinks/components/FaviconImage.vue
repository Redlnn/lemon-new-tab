<script setup lang="ts">
import type { Component } from 'vue'

import { useQuickLinkFavicon } from '../composables/useQuickLinkFavicon'
import { hasTextIconBackground, isTextIcon } from '../utils/textIcon'

const props = defineProps<{
  url: string
  favicon?: string
  icon?: Component
  title?: string
  alt?: string
}>()

const { src, pending, fallbackInitial, showTitleInitialFallback } = useQuickLinkFavicon(() => props)
const textShaped = computed(() => hasTextIconBackground(props.favicon))
const plainTextIcon = computed(() => isTextIcon(props.favicon) && !textShaped.value)
</script>

<template>
  <component v-if="icon" :is="icon" class="favicon-image__component" aria-hidden="true" />
  <span v-else-if="showTitleInitialFallback" class="favicon-image__title-initial">
    {{ fallbackInitial }}
  </span>
  <img
    v-else
    :src="src"
    :class="{
      'favicon-image--pending': pending,
      'favicon-image--text': plainTextIcon,
      'favicon-image--text-shaped': textShaped,
    }"
    :alt="alt"
  />
</template>
