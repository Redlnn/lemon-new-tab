<script setup lang="ts">
defineProps<{
  label: string
  min?: number
  max: number
  step?: number
  ariaLabel?: string
  disabled?: boolean
  disabledTip?: string
}>()
const model = defineModel<number>({ required: true })
</script>

<template>
  <div class="settings__item settings__item--vertical" :class="{ 'is-disabled': disabled }">
    <div class="settings__label">{{ label }}</div>
    <el-tooltip
      v-if="disabledTip"
      :content="disabledTip"
      :disabled="!disabled"
      placement="top"
      popper-class="settings-tip-popper"
    >
      <span class="settings__switch-tooltip-trigger" style="width: 100%">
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
      </span>
    </el-tooltip>
    <el-slider
      v-else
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
