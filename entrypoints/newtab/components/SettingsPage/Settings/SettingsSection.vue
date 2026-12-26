<script lang="ts">
import { createSharedComposable, useMediaQuery } from '@vueuse/core'

export const useMobileSections = createSharedComposable(() => useMediaQuery('(max-width: 599px)'))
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
  collapsible?: boolean
  grid?: boolean
}>()

const isMobile = useMobileSections()
const open = ref(!props.collapsible)

watch(
  isMobile,
  (mobile) => {
    if (props.collapsible) {
      open.value = false
      return
    }
    open.value = !mobile || !!props.mobileOpen
  },
  { immediate: true },
)

function handleSummaryClick(event: MouseEvent) {
  if (!isMobile.value && !props.collapsible) event.preventDefault()
}

function handleToggle(event: Event) {
  open.value = (event.currentTarget as HTMLDetailsElement).open
}
</script>

<template>
  <details
    class="settings-section settings-section--wide"
    :class="{ 'settings-section--collapsible': collapsible }"
    :name="isMobile ? 'settings-page-section' : undefined"
    :open="open"
    @toggle="handleToggle"
  >
    <summary class="settings-section__summary" @click="handleSummaryClick">
      <span>
        <strong>{{ title ?? t(`common.sections.${section}`) }}</strong>
        <small v-if="summary || section">
          {{ summary ?? t(`common.sections.summary.${section}`) }}
        </small>
      </span>
      <div class="settings-section__summary-actions">
        <slot name="header-extra" />
        <span v-if="tip" class="settings-section__tip" @click.stop.prevent>
          <SettingsInfoTip :content="tip" />
        </span>
        <i class="settings-section__chevron" aria-hidden="true"></i>
      </div>
    </summary>
    <div class="settings-section__content" :class="{ 'settings-control-grid': grid }">
      <slot />
    </div>
  </details>
</template>
