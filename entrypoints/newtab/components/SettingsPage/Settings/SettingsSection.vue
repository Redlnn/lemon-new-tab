<script lang="ts">
import { createSharedComposable, useMediaQuery } from '@vueuse/core'

const useMobileSections = createSharedComposable(() => useMediaQuery('(max-width: 599px)'))
</script>

<script setup lang="ts">
import { ref, watch } from 'vue'

import { useTranslation } from 'i18next-vue'

import SettingsInfoTip from '../components/SettingsInfoTip.vue'

const { t } = useTranslation('settings')
const props = defineProps<{
  section?: string
  title?: string
  summary?: string
  tip?: string
  mobileOpen?: boolean
  grid?: boolean
}>()

const isMobile = useMobileSections()
const open = ref(true)

watch(
  isMobile,
  (mobile) => {
    open.value = !mobile || !!props.mobileOpen
  },
  { immediate: true },
)

function handleSummaryClick(event: MouseEvent) {
  if (!isMobile.value) event.preventDefault()
}

function handleToggle(event: Event) {
  open.value = (event.currentTarget as HTMLDetailsElement).open
}
</script>

<template>
  <details
    class="settings-section settings-section--wide"
    :name="isMobile ? 'settings-page-section' : undefined"
    :open="open"
    @toggle="handleToggle"
  >
    <summary @click="handleSummaryClick">
      <span>
        <strong>{{ title ?? t(`common.sections.${section}`) }}</strong>
        <small v-if="summary || section">{{
          summary ?? t(`common.sections.summary.${section}`)
        }}</small>
      </span>
      <div class="settings-section__summary-actions">
        <span v-if="tip" class="settings-section__tip" @click.stop.prevent>
          <SettingsInfoTip :content="tip" />
        </span>
        <i aria-hidden="true"></i>
      </div>
    </summary>
    <div class="settings-section__content" :class="{ 'settings-control-grid': grid }">
      <slot />
    </div>
  </details>
</template>
