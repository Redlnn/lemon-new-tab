<script setup lang="ts">
import { isFeatureAvailable, type PlatformFeatureKey } from '@/shared/platform/capabilities'

import FeatureUnavailableTrigger from '../components/FeatureUnavailableTrigger.vue'

const props = defineProps<{
  label: string
  min?: number
  max: number
  step?: number
  ariaLabel?: string
  disabled?: boolean
  disabledTip?: string
  unavailableFeature?: PlatformFeatureKey
}>()
const model = defineModel<number>({ required: true })

const isFeatureUnavailable = computed(() =>
  Boolean(props.unavailableFeature && !isFeatureAvailable(props.unavailableFeature)),
)
const isDisabled = computed(() => Boolean(props.disabled || isFeatureUnavailable.value))
</script>

<template>
  <div class="settings__item settings__item--vertical" :class="{ 'is-disabled': isDisabled }">
    <div class="settings__label">{{ label }}</div>
    <FeatureUnavailableTrigger
      v-if="isFeatureUnavailable"
      :feature="unavailableFeature"
      :aria-label="ariaLabel ?? label"
      block
    >
      <el-slider
        v-model="model"
        :min="min"
        :max="max"
        :step="step"
        :aria-label="ariaLabel"
        disabled
        show-input
        :show-input-controls="false"
        :show-tooltip="false"
      />
    </FeatureUnavailableTrigger>
    <el-tooltip
      v-else-if="disabledTip"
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
