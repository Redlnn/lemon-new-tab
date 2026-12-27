<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import Pin12Regular from '~icons/fluent/pin-12-regular'

import type { WidgetId } from '@/shared/widgets'

import { useWidgetsStore } from './composables/useWidgetsState'

const props = defineProps<{
  widgetId: WidgetId
}>()

const { t } = useTranslation()
const store = useWidgetsStore()

const isPinned = computed(() => store.layout[props.widgetId].pinned)
</script>

<template>
  <el-button
    :type="isPinned ? 'primary' : 'default'"
    :plain="!isPinned"
    size="small"
    round
    @click="store.setWidgetPinned(widgetId, !isPinned)"
  >
    <el-icon><pin12-regular /></el-icon>
    <span>
      {{ isPinned ? t('widgets.common.pinnedOnPage') : t('widgets.common.pinToPage') }}
    </span>
  </el-button>
</template>
