<script setup lang="ts">
import type { Component } from 'vue'

import { autoTextIconCssVars } from '@/shared/media'

import { useQuickLinkFavicon } from '../composables/useQuickLinkFavicon'
import { hasTextIconBackground, isTextIcon } from '../utils/textIcon'

const props = defineProps<{
  url: string
  favicon?: string
  icon?: Component
  title?: string
  alt?: string
}>()

const { src, pending, autoTextIcon } = useQuickLinkFavicon(() => props)
const textShaped = computed(() => !autoTextIcon.value && hasTextIconBackground(props.favicon))
const plainTextIcon = computed(
  () => !autoTextIcon.value && isTextIcon(props.favicon) && !textShaped.value,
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
      'favicon-image--text': plainTextIcon,
      'favicon-image--text-shaped': textShaped,
    }"
    :alt="alt"
  />
</template>
