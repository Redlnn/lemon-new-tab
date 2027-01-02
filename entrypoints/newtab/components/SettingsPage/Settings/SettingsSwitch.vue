<script setup lang="ts">
import { isOnlyTouchDevice } from '@newtab/shared/touch'

import SettingsInfoTip from '../components/SettingsInfoTip.vue'

defineProps<{
  label: string
  disabled?: boolean
  disabledTip?: string
  tip?: string
  ariaLabel?: string
  note?: string
}>()
const model = defineModel<boolean>({ required: true })
const emit = defineEmits<{ change: [value: string | number | boolean] }>()
</script>

<template>
  <div class="settings__item settings__item--horizontal">
    <div
      class="settings__label"
      :style="{ color: disabled ? 'var(--el-text-color-disabled)' : undefined }"
    >
      {{ label }}
      <SettingsInfoTip v-if="tip" :content="tip" />
    </div>
    <el-tooltip
      v-if="disabledTip"
      :content="disabledTip"
      :disabled="!disabled"
      placement="top"
      :trigger="isOnlyTouchDevice ? 'click' : 'hover'"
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
