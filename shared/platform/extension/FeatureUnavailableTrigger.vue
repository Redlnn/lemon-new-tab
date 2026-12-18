<script setup lang="ts">
import type { PlatformFeatureKey } from '../types'

defineProps<{
  feature?: PlatformFeatureKey
  block?: boolean
  ariaLabel?: string
}>()
</script>

<template>
  <slot />
</template>
