<script setup lang="ts">
defineProps<{
  label: string
  disabled?: boolean
  disabledTip?: string
  ariaLabel?: string
  note?: string
}>()
const model = defineModel<boolean>({ required: true })
const emit = defineEmits<{ change: [value: string | number | boolean] }>()
</script>

<template>
  <div class="settings__item settings__item--horizontal">
    <div class="settings__label">{{ label }}</div>
    <el-tooltip v-if="disabledTip" :content="disabledTip" :disabled="!disabled" placement="top">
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

<style>
.settings__switch-tooltip-trigger {
  display: inline-flex;
}
</style>
