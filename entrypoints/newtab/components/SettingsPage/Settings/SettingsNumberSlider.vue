<script setup lang="ts">
defineProps<{
  label: string
  min?: number
  max: number
  step?: number
  ariaLabel?: string
  disabled?: boolean
}>()
const model = defineModel<number>({ required: true })
</script>

<template>
  <div class="settings__item settings__item--vertical">
    <div class="settings__label">{{ label }}</div>
    <el-slider
      v-model="model"
      :min="min"
      :max="max"
      :step="step"
      :aria-label="ariaLabel"
      :disabled="disabled"
      show-input
      :show-input-controls="false"
      :show-tooltip="false"
    />
  </div>
</template>
