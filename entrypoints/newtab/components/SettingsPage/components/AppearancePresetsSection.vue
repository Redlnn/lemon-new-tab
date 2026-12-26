<script setup lang="ts">
import { useWindowSize } from '@vueuse/core'

import { useTranslation } from 'i18next-vue'

import {
  APPEARANCE_PRESETS,
  useAppearancePresets,
  type AppearancePreset,
  type AppearancePresetGroup,
} from '../composables/appearancePresets'
import SettingsSection from '../Settings/SettingsSection.vue'

const { t } = useTranslation('settings')
const { width: windowWidth, height: windowHeight } = useWindowSize({ type: 'visual' })

const currentGroup = computed<AppearancePresetGroup>(() =>
  windowWidth.value < 640 || windowWidth.value < windowHeight.value ? 'narrow' : 'wide',
)

const visiblePresets = computed(() =>
  APPEARANCE_PRESETS.filter((preset) => preset.groups.includes(currentGroup.value)),
)

const { activePresetId, canRestore, applyPreset, restorePrevious } = useAppearancePresets()

async function handleSelect(preset: AppearancePreset) {
  await applyPreset(preset)
}
</script>

<template>
  <SettingsSection
    data-setting-id="theme.presets"
    :title="t('theme.presets.title')"
    :summary="t('theme.presets.summary')"
    collapsible
  >
    <template #header-extra>
      <el-button
        v-if="canRestore"
        class="appearance-presets__restore"
        size="small"
        text
        @click.stop.prevent="restorePrevious"
      >
        {{ t('theme.presets.restore') }}
      </el-button>
    </template>

    <div
      class="appearance-presets__grid"
      role="group"
      :aria-label="t('theme.presets.title')"
    >
      <button
        v-for="preset in visiblePresets"
        :key="preset.id"
        type="button"
        class="settings-option appearance-preset-btn"
        :aria-pressed="activePresetId === preset.id"
        @click="handleSelect(preset)"
      >
        {{ t(preset.nameKey) }}
      </button>
    </div>
  </SettingsSection>
</template>

<style lang="scss">
.appearance-presets__restore {
  height: 24px;
  padding: 0 8px;
  font-size: var(--el-font-size-extra-small);
  border-radius: 999px;
}

.appearance-presets__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(92px, 1fr));
  gap: 8px;

  @media (width <= 599px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.appearance-preset-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  padding: 8px 12px;
  font-size: var(--el-font-size-small);
  font-weight: 500;
  text-align: center;
}
</style>
