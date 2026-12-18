<script setup lang="ts">
import { isFeatureAvailable, type PlatformFeatureKey } from '@/shared/platform/capabilities'

import { notifyFeatureUnavailable } from '@newtab/shared/featureUnavailable'

const props = defineProps<{
  feature?: PlatformFeatureKey
  block?: boolean
  ariaLabel?: string
}>()

const unavailable = computed(() => Boolean(props.feature && !isFeatureAvailable(props.feature)))

function handleActivate() {
  if (props.feature && unavailable.value) {
    notifyFeatureUnavailable(props.feature)
  }
}
</script>

<template>
  <div
    v-if="unavailable"
    role="button"
    tabindex="0"
    aria-disabled="true"
    :aria-label="ariaLabel"
    class="feature-unavailable-trigger"
    :class="{ 'feature-unavailable-trigger--block': block }"
    @click="handleActivate"
    @keydown.enter.prevent="handleActivate"
    @keydown.space.prevent="handleActivate"
  >
    <span class="feature-unavailable-trigger__content" inert aria-hidden="true">
      <slot />
    </span>
  </div>
  <slot v-else />
</template>

<style>
.feature-unavailable-trigger {
  display: inline-flex;
  cursor: not-allowed;
}

.feature-unavailable-trigger--block {
  display: block;
  width: 100%;
}

.feature-unavailable-trigger__content {
  display: contents;
  pointer-events: none;
}

.feature-unavailable-trigger__content > * {
  pointer-events: none;
}

.feature-unavailable-trigger:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 2px;
  border-radius: var(--el-border-radius-base);
}
</style>
