<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

import { CAP_YIYAN } from '@/shared/platform/capabilities'
import { useSettingsStore } from '@/shared/settings'
import type { ActionBtnPosition, MainPositionType } from '@/shared/settings/types'

import { isOnlyTouchDevice } from '@newtab/shared/touch'

import SettingsNumberSlider from './SettingsNumberSlider.vue'
import SettingsSection from './SettingsSection.vue'
import SettingsSwitch from './SettingsSwitch.vue'

const { t } = useTranslation('settings')

const settings = useSettingsStore()

const mainPositionOptions: { value: MainPositionType; label: string }[] = [
  { value: 'center', label: 'layout.mainPosition.center' },
  { value: 'dvh', label: 'layout.mainPosition.dvh' },
  { value: 'px', label: 'layout.mainPosition.px' },
  { value: 'bottom-dvh', label: 'layout.mainPosition.bottomDvh' },
  { value: 'bottom-px', label: 'layout.mainPosition.bottomPx' },
]

const mainPositionFromBottom = computed(() =>
  settings.layout.mainPosition.type.startsWith('bottom-'),
)
const mainPositionUsesDvh = computed(() => settings.layout.mainPosition.type.endsWith('dvh'))
const mainPositionValueLabel = computed(() => {
  if (mainPositionFromBottom.value) {
    return mainPositionUsesDvh.value
      ? 'layout.mainPosition.bottomDvhValue'
      : 'layout.mainPosition.bottomPxValue'
  }
  return mainPositionUsesDvh.value ? 'layout.mainPosition.dvhValue' : 'layout.mainPosition.pxValue'
})

type BtnCorner = { value: ActionBtnPosition; label: string; topOnly?: true }
const actionBtnOptions: BtnCorner[] = [
  { value: 'top-left', label: 'layout.actionBtn.topLeft', topOnly: true },
  { value: 'top-right', label: 'layout.actionBtn.topRight', topOnly: true },
  { value: 'bottom-left', label: 'layout.actionBtn.bottomLeft' },
  { value: 'bottom-right', label: 'layout.actionBtn.bottomRight' },
]

const dockEnabled = computed(() => settings.dock.enabled && !settings.dock.replaceQuickLinks)
const quickLinksScrollEnabled = computed(
  () => settings.quickLinks.enabled && settings.quickLinks.useScroll,
)

function selectActionBtn(pos: ActionBtnPosition) {
  if (dockEnabled.value && !pos.startsWith('top')) return
  settings.layout.actionBtnPosition = pos
}

const globalBorderRadius = computed({
  get: () => settings.layout.globalBorderRadius,
  set: (value: number) => {
    settings.layout.globalBorderRadius = value
    if (CAP_YIYAN) settings.yiyan.borderRadius = value
  },
})
</script>

<template>
  <div class="settings-page-grid">
    <SettingsSection section="position" mobile-open>
      <!-- main 区域位置 -->
      <div
        data-setting-id="layout.mainPositionType"
        class="settings__item settings__item--horizontal settings__item--with-note"
      >
        <div class="settings__label">{{ t('layout.mainPosition.label') }}</div>
        <el-select
          v-model="settings.layout.mainPosition.type"
          style="width: 150px"
          popper-class="settings-item-popper"
          :show-arrow="false"
          fit-input-width
        >
          <el-option
            v-for="opt in mainPositionOptions"
            :key="opt.value"
            :value="opt.value"
            :label="t(opt.label)"
            :disabled="quickLinksScrollEnabled && opt.value === 'center'"
          />
        </el-select>
        <p v-if="quickLinksScrollEnabled" class="settings__item-note">
          {{ t('layout.mainPosition.quickLinksScrollNote') }}
        </p>
        <p v-if="mainPositionFromBottom" class="settings__item-note">
          {{ t('layout.mainPosition.bottomNote') }}
        </p>
      </div>
      <SettingsNumberSlider
        v-if="settings.layout.mainPosition.type !== 'center'"
        data-setting-id="layout.mainPositionValue"
        v-model="settings.layout.mainPosition.value"
        :max="mainPositionUsesDvh ? 80 : 500"
        :step="mainPositionUsesDvh ? 1 : 10"
        :label="t(mainPositionValueLabel)"
      />

      <!-- 功能按钮位置 -->
      <div
        data-setting-id="layout.actionBtnPosition"
        class="settings__item settings__item--vertical"
      >
        <div class="settings__label">{{ t('layout.actionBtn.label') }}</div>
        <div class="layout-corner-selector">
          <button
            v-for="opt in actionBtnOptions"
            :key="opt.value"
            type="button"
            class="settings-option"
            :aria-pressed="settings.layout.actionBtnPosition === opt.value"
            :disabled="dockEnabled && !opt.topOnly"
            @click="selectActionBtn(opt.value)"
          >
            {{ t(opt.label) }}
          </button>
        </div>
        <p v-if="dockEnabled" class="settings__item-note">
          {{ t('layout.actionBtn.dockNote') }}
        </p>
      </div>
    </SettingsSection>

    <SettingsSection section="behavior" grid>
      <SettingsSwitch
        data-setting-id="layout.minimalModeOnDoubleClick"
        v-model="settings.layout.minimalModeOnDoubleClick"
        :label="t('layout.minimalModeOnDoubleClick')"
      />
      <SettingsSwitch
        data-setting-id="layout.hideClockInMinimal"
        v-model="settings.layout.hideClockInMinimal"
        :disabled="!settings.clock.enabled || !settings.layout.minimalModeOnDoubleClick"
        :disabled-tip="
          !settings.clock.enabled
            ? t('common.enableOptionFirstTip', { option: t('clock.title') })
            : t('common.enableOptionFirstTip', { option: t('layout.minimalModeOnDoubleClick') })
        "
        :label="t('layout.hideClockInMinimal')"
      />

      <!-- 不活动时淡出（UI 仅在此处，storage path 仍为 theme.idleHide） -->
      <SettingsSwitch
        data-setting-id="layout.idleHide"
        v-model="settings.theme.idleHide"
        :disabled="isOnlyTouchDevice"
        :label="t('theme.idleHide')"
      />
      <SettingsSwitch
        data-setting-id="layout.hideClockOnIdle"
        v-model="settings.theme.hideClockOnIdle"
        :disabled="!settings.clock.enabled || !settings.theme.idleHide || isOnlyTouchDevice"
        :disabled-tip="
          !isOnlyTouchDevice
            ? !settings.clock.enabled
              ? t('common.enableOptionFirstTip', { option: t('clock.title') })
              : t('common.enableOptionFirstTip', { option: t('theme.idleHide') })
            : undefined
        "
        :label="t('theme.hideClockOnIdle')"
      />
      <el-alert
        v-if="isOnlyTouchDevice"
        :title="t('common.touchDeviceDisabledNote')"
        type="warning"
        show-icon
        :closable="false"
      />
    </SettingsSection>

    <!-- 圆角设置集中入口 -->
    <SettingsSection section="radius" grid>
      <SettingsNumberSlider
        data-setting-id="layout.searchBorderRadius"
        v-model="settings.search.borderRadius"
        :max="50"
        :disabled="!settings.search.enabled"
        :label="`${t('search.borderRadius')} (%)`"
      />
      <SettingsNumberSlider
        v-if="settings.quickLinks.enabled"
        data-setting-id="layout.quickLinksIconBorderRadius"
        v-model="settings.quickLinks.iconBorderRadius"
        :max="50"
        :label="`${t('layout.quickLinksIconBorderRadius')} (%)`"
      />
      <SettingsNumberSlider
        v-if="dockEnabled"
        data-setting-id="layout.dockBorderRadius"
        v-model="settings.dock.borderRadius"
        :max="40"
        :label="`${t('layout.dockBorderRadius')} (px)`"
      />
      <SettingsNumberSlider
        data-setting-id="layout.actionBtnBorderRadius"
        v-model="settings.layout.actionBtnBorderRadius"
        :max="50"
        :label="`${t('layout.actionBtn.borderRadius')} (%)`"
      />
      <SettingsNumberSlider
        data-setting-id="layout.globalBorderRadius"
        v-model="globalBorderRadius"
        :max="40"
        :label="`${t('layout.globalBorderRadius')} (px)`"
      />
    </SettingsSection>
  </div>
</template>

<style lang="scss" scoped>
.layout-corner-selector {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin: 8px 0;
}
</style>
