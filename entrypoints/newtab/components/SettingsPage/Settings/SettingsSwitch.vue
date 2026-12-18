<script setup lang="ts">
import { isFeatureAvailable, type PlatformFeatureKey } from '@/shared/platform/capabilities'

import FeatureUnavailableTrigger from '../components/FeatureUnavailableTrigger.vue'
import SettingsInfoTip from '../components/SettingsInfoTip.vue'

const props = defineProps<{
  label: string
  disabled?: boolean
  disabledTip?: string
  unavailableFeature?: PlatformFeatureKey
  tip?: string
  ariaLabel?: string
  note?: string
}>()
const model = defineModel<boolean>({ required: true })
const emit = defineEmits<{ change: [value: string | number | boolean] }>()

const isFeatureUnavailable = computed(() =>
  Boolean(props.unavailableFeature && !isFeatureAvailable(props.unavailableFeature)),
)
</script>

<template>
  <div class="settings__item settings__item--horizontal">
    <div class="settings__label">
      {{ label }}
      <SettingsInfoTip v-if="tip" :content="tip" />
    </div>
    <FeatureUnavailableTrigger
      v-if="isFeatureUnavailable"
      :feature="unavailableFeature"
      :aria-label="ariaLabel ?? label"
    >
      <el-switch v-model="model" disabled :aria-label="ariaLabel" />
    </FeatureUnavailableTrigger>
    <el-tooltip
      v-else-if="disabledTip"
      :content="disabledTip"
      :disabled="!disabled"
      placement="top"
      popper-class="settings-tip-popper"
    >
      <span class="settings__switch-tooltip-trigger">
        <el-switch
          v-model="model"
          :disabled="disabled"
          :aria-label="ariaLabel"
          @change="emit('change', $event)"
        />
      </span>
    </el-tooltip>
    <el-switch
      v-else
      v-model="model"
      :disabled="disabled"
      :aria-label="ariaLabel"
      @change="emit('change', $event)"
    />
    <p v-if="note" class="settings__item-note">{{ note }}</p>
  </div>
</template>
