<script setup lang="ts">
import HelpOutlineRound from '~icons/ic/round-help-outline'

defineProps<{
  content: string
}>()
</script>

<template>
  <el-tooltip :content="content" placement="top" popper-class="settings-tip-popper">
    <button type="button" class="settings-info-tip" :aria-label="content">
      <help-outline-round class="settings-info-tip__icon" aria-hidden="true" />
    </button>
  </el-tooltip>
</template>
