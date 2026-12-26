<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
defineProps<{ title: string }>()
const emit = defineEmits<{ remove: [] }>()
const { t } = useTranslation()
</script>

<template>
  <button
    type="button"
    class="quick-batch-remove"
    :aria-label="t('quickLinks.remove') + ' ' + title"
    @pointerdown.stop
    @keydown.enter.stop
    @keydown.space.stop
    @click.stop.prevent="emit('remove')"
  >
    −
  </button>
</template>

<style>
.quick-batch-remove {
  position: absolute;
  top: 0;
  left: calc(50% + var(--batch-icon-size, var(--icon_size, 48px)) / 2 - 10px);
  z-index: 2;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  padding: 0;
  color: var(--el-text-color-primary);
  cursor: pointer;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color);
  border-radius: 50%;
}

.quick-batch-item {
  position: relative;
}

.launchpad-item-cell {
  --batch-icon-size: var(--launchpad-icon-size);
}

.folder-link-cell {
  --batch-icon-size: 44px;
}

@media (prefers-reduced-motion: no-preference) {
  .quick-batch-item :is(.quick-links__icon, .launchpad-item__icon, .dock-folder-panel__favicon) {
    animation: quick-batch-wiggle 180ms ease-in-out infinite alternate;
  }
}

@keyframes quick-batch-wiggle {
  from {
    rotate: -2deg;
  }

  to {
    rotate: 2deg;
  }
}
</style>
