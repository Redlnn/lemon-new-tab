<script setup lang="ts">
import { hasAllHostPermission } from '@platform/features'
import { useTranslation } from 'i18next-vue'
import ComputerRound from '~icons/ic/round-computer'
import DarkModeRound from '~icons/ic/round-dark-mode'
import LightModeRound from '~icons/ic/round-light-mode'

import { BgType, isDynamicBgType, MonetScheme } from '@/shared/enums'
import { CAP_PERMISSIONS, CAP_YIYAN } from '@/shared/platform/capabilities'
import { defaultSettings, useSettingsStore } from '@/shared/settings'

import { requestMonetAutoColorful } from '@newtab/composables/useBackgroundMonet'
import {
  PermissionContext,
  PermissionResult,
  usePermission,
} from '@newtab/composables/usePermission'
import { currentColorMode as currentMode, setColorMode } from '@newtab/shared/colorMode'
import { isOnlyTouchDevice } from '@newtab/shared/touch'
import { useLocalWallpaperStore } from '@newtab/shared/wallpaper'

import AppearancePresetsSection from '../components/AppearancePresetsSection.vue'
import SyncAvailabilityIcon from '../components/SyncAvailabilityIcon.vue'

import SettingsSection from './SettingsSection.vue'
import SettingsSwitch from './SettingsSwitch.vue'

const { t } = useTranslation('settings')

const settings = useSettingsStore()

const colorModes = [
  { value: 'auto', icon: ComputerRound, label: 'theme.mode.system' },
  { value: 'dark', icon: DarkModeRound, label: 'theme.mode.alwaysOn' },
  { value: 'light', icon: LightModeRound, label: 'theme.mode.alwaysOff' },
] as const

const monetSchemes = [
  { value: MonetScheme.TonalSpot, labelKey: 'theme.monet.scheme.tonalSpot' },
  { value: MonetScheme.Neutral, labelKey: 'theme.monet.scheme.neutral' },
  { value: MonetScheme.Vibrant, labelKey: 'theme.monet.scheme.vibrant' },
  { value: MonetScheme.Expressive, labelKey: 'theme.monet.scheme.expressive' },
] as const

const predefineColorsMapClassic = [
  { value: '#3e3e3e', labelKey: 'theme.color.classic.ink' },
  { value: '#9c5333', labelKey: 'theme.color.classic.ochre' },
  { value: '#d75455', labelKey: 'theme.color.classic.crimson' },
  { value: '#ec6800', labelKey: 'theme.color.classic.orangeRed' },
  { value: defaultSettings.theme.primaryColor, labelKey: 'theme.color.classic.yamabuki' },
  { value: '#aacf53', labelKey: 'theme.color.classic.yellowGreen' },
  { value: '#008899', labelKey: 'theme.color.classic.teal' },
  { value: '#1677ff', labelKey: 'theme.color.classic.antBlue' }, // Ant Design Primary
  { value: '#1e50a2', labelKey: 'theme.color.classic.lapisBlue' },
  { value: '#4d5aaf', labelKey: 'theme.color.classic.bellflower' },
]

const predefineColorsMapAcgn = [
  { value: '#39c5bb', labelKey: 'theme.color.acgn.miku' },
  { value: '#66ccff', labelKey: 'theme.color.acgn.luo' },
  { value: '#3388bb', labelKey: 'theme.color.acgn.mygo' },
  { value: '#730f40', labelKey: 'theme.color.acgn.aveMujica' },
  { value: '#f7b3c2', labelKey: 'theme.color.acgn.bocchi' },
  { value: '#ff2291', labelKey: 'theme.color.acgn.kessoku' },
  { value: '#d90e2c', labelKey: 'theme.color.acgn.togeari' },
]

const predefineColorsMap = [
  { label: 'Classic', options: predefineColorsMapClassic },
  { label: 'ACGN', options: predefineColorsMapAcgn },
]

const predefineColors = predefineColorsMapClassic.concat(predefineColorsMapAcgn).map((i) => i.value)

const { checkAndRequestPermission } = usePermission()
const monetPermissionPending = ref(false)

async function refreshMonetPermission() {
  monetPermissionPending.value =
    CAP_PERMISSIONS &&
    settings.theme.monetColor &&
    settings.background.bgType === BgType.Online &&
    !(await hasAllHostPermission())
}

watch(() => [settings.theme.monetColor, settings.background.bgType], refreshMonetPermission, {
  immediate: true,
})

const beforeMonetChange = async () => {
  // 已经开了就是想要关，所以允许关
  if (settings.theme.monetColor) return true
  const bgType = settings.background.bgType
  // 纯色、必应和动态壁纸可直接开启
  if (bgType === BgType.None || bgType === BgType.Bing || isDynamicBgType(bgType)) return true
  // 本地壁纸必须是图片才能开
  if (bgType === BgType.Local) {
    const library = useLocalWallpaperStore()
    await library.init()
    return [...library.library.light.items, ...library.library.dark.items].some(
      (item) => item.mediaType === 'image',
    )
  }

  // 剩下在线壁纸：没有在线壁纸 url 不给开
  if (!settings.background.online.url) return false
  // 开了缓存说明有权限不再申请
  if (settings.background.online.cache.enabled) return true

  try {
    await ElMessageBox.confirm(
      t('theme.monet.askEnableCache.message'),
      t('theme.monet.askEnableCache.title'),
      { type: 'warning' },
    )
  } catch {
    // 用户取消或关闭对话框：不允许开启
    return false
  }

  if (!CAP_PERMISSIONS) {
    settings.background.online.cache.enabled = true
    return true
  }

  // 用户同意开启缓存
  const { hostname } = new URL(settings.background.online.url)
  const result = await checkAndRequestPermission(hostname, true, PermissionContext.MonetColor)
  const res = result === PermissionResult.GrantedAll

  if (res) settings.background.online.cache.enabled = true
  else ElMessage.warning(t('settings:background.warning.monetDisabled'))

  await refreshMonetPermission()
  return res
}

const onMonetChange = (enabled: string | number | boolean) => {
  if (enabled && !settings.theme.colorfulMode) requestMonetAutoColorful()
}

const tagType = computed(() => (settings.theme.colorfulMode ? 'primary' : 'info'))
</script>

<template>
  <div class="settings-page-grid">
    <SettingsSection
      data-setting-id="theme.colorMode"
      :title="t('theme.mode.dark')"
      :summary="t('common.sections.summary.display')"
      mobile-open
    >
      <div class="settings__item settings__item--horizontal">
        <div class="settings__label">
          {{ t('theme.mode.dark') }}
          <SyncAvailabilityIcon catalog-key="ui.colorMode" />
        </div>
      </div>
      <div class="settings__item theme-mode-selector">
        <button
          v-for="mode in colorModes"
          :key="mode.value"
          type="button"
          class="settings-option theme-mode-card"
          :aria-pressed="currentMode === mode.value"
          @click="setColorMode(mode.value)"
        >
          <component :is="mode.icon" class="theme-mode-card__icon" />
          <span>{{ t(mode.label) }}</span>
        </button>
      </div>
    </SettingsSection>

    <SettingsSection section="appearance">
      <div
        data-setting-id="theme.monetColor"
        class="settings__item settings__item--horizontal settings__item--with-note"
      >
        <div class="settings__label">
          {{ t('theme.monet.label') }}
          <SyncAvailabilityIcon
            v-if="monetPermissionPending"
            catalog-key="permission.monet"
            pending-permission="monet"
          />
        </div>
        <el-switch
          v-model="settings.theme.monetColor"
          :before-change="beforeMonetChange"
          @change="onMonetChange"
        />
        <p class="settings__item-note">{{ t('theme.monet.desc') }}</p>
      </div>
      <div
        v-if="settings.theme.monetColor"
        data-setting-id="theme.monetScheme"
        class="settings__item settings__item--horizontal"
      >
        <div class="settings__label">
          {{ t('theme.monet.scheme.label') }}
        </div>
        <el-select
          v-model="settings.theme.monetScheme"
          class="settings__theme-select"
          popper-class="settings-item-popper"
          :show-arrow="false"
          fit-input-width
        >
          <el-option
            v-for="item in monetSchemes"
            :key="item.value"
            :label="t(item.labelKey)"
            :value="item.value"
          />
        </el-select>
      </div>
      <div data-setting-id="theme.primaryColor" class="settings__item settings__item--horizontal">
        <div
          class="settings__label"
          :style="{
            color: settings.theme.monetColor ? 'var(--el-text-color-disabled)' : undefined,
          }"
        >
          {{ t('theme.primaryColor') }}
        </div>
        <div class="settings__theme">
          <el-select
            v-model="settings.theme.primaryColor"
            class="settings__theme-select"
            popper-class="settings-item-popper"
            :show-arrow="false"
            :disabled="settings.theme.monetColor"
          >
            <el-option-group
              v-for="group in predefineColorsMap"
              :key="group.label"
              :label="group.label"
            >
              <el-option
                v-for="item in group.options"
                :key="item.value"
                :label="t(item.labelKey)"
                :value="item.value"
              >
                <div class="settings__theme-item">
                  <el-tag :color="item.value" style="margin-right: 8px" size="small" />
                  <span :style="{ color: item.value }">{{ t(item.labelKey) }}</span>
                </div>
              </el-option>
            </el-option-group>
          </el-select>
          <el-color-picker
            v-model="settings.theme.primaryColor"
            :predefine="predefineColors"
            :disabled="settings.theme.monetColor"
          />
        </div>
      </div>
      <SettingsSwitch
        data-setting-id="theme.colorfulMode"
        v-model="settings.theme.colorfulMode"
        :label="t('theme.colorful.label')"
        :tip="t('theme.colorful.desc')"
      />
    </SettingsSection>

    <AppearancePresetsSection />

    <SettingsSection
      :title="t('common.sections.display')"
      :summary="t('common.sections.summary.appearance')"
      grid
    >
      <SettingsSwitch
        data-setting-id="theme.clockColorful"
        v-model="settings.clock.colorfulNum"
        :disabled="!settings.clock.enabled"
        :disabled-tip="t('common.enableOptionFirstTip', { option: t('clock.title') })"
        :label="t('clock.colorful')"
      />
      <SettingsSwitch
        v-if="settings.clock.colorfulNum"
        data-setting-id="theme.clockGradient"
        v-model="settings.clock.gradient"
        :disabled="!settings.clock.enabled"
        :disabled-tip="t('common.enableOptionFirstTip', { option: t('clock.title') })"
        :label="t('clock.gradient')"
      />
      <div
        data-setting-id="theme.quickLinksWhiteInLight"
        class="settings__item settings__item--horizontal"
      >
        <div class="settings__label">
          <span>
            <el-tag :type="tagType" size="small">
              {{ t('quickLinks.title') }}
            </el-tag>
            {{ t('quickLinks.titleWhiteInLight') }}
          </span>
        </div>
        <el-tooltip
          :content="t('common.enableOptionFirstTip', { option: t('quickLinks.title') })"
          :disabled="settings.quickLinks.enabled"
          placement="top"
          :trigger="isOnlyTouchDevice ? 'click' : 'hover'"
          popper-class="settings-tip-popper"
        >
          <span class="settings__switch-tooltip-trigger">
            <el-switch
              v-model="settings.quickLinks.title.whiteInLightMode"
              :disabled="!settings.quickLinks.enabled"
            />
          </span>
        </el-tooltip>
      </div>
      <template
        v-for="section in CAP_YIYAN ? (['clock', 'yiyan'] as const) : (['clock'] as const)"
        :key="section"
      >
        <div
          v-for="mode in ['light', 'night'] as const"
          :key="mode"
          :data-setting-id="`theme.${section}Invert.${mode}`"
          class="settings__item settings__item--horizontal"
        >
          <div class="settings__label">
            <span>
              <el-tag :type="tagType" size="small">{{ t(`${section}.title`) }}</el-tag>
              {{ t(mode === 'light' ? 'clock.invertColor.light' : 'clock.invertColor.dark') }}
            </span>
          </div>
          <el-tooltip
            :content="t('common.enableOptionFirstTip', { option: t(`${section}.title`) })"
            :disabled="settings[section].enabled"
            placement="top"
            :trigger="isOnlyTouchDevice ? 'click' : 'hover'"
            popper-class="settings-tip-popper"
          >
            <span class="settings__switch-tooltip-trigger">
              <el-switch
                v-model="settings[section].style.invertColor[mode]"
                :disabled="!settings[section].enabled"
              />
            </span>
          </el-tooltip>
        </div>
      </template>
    </SettingsSection>
  </div>
</template>

<style lang="scss">
.settings__theme {
  display: flex;
  column-gap: 8px;
  align-items: center;
  min-width: 0;
  max-width: 100%;
}

.settings__theme-select {
  width: 183px;
}

@media (width <= 599px) {
  .settings__theme {
    flex: 1 1 auto;
    justify-content: flex-end;
  }

  .settings__theme-select {
    flex: 1 1 110px;
    width: auto;
    min-width: 0;
    max-width: 183px;
  }
}

.settings__theme-item {
  .el-tag {
    aspect-ratio: 1;
    border: none;
  }
}

.theme-mode-selector {
  display: flex;
  gap: 10px;
  margin-top: 4px;
}

.theme-mode-card {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6px;
  align-items: center;
  justify-content: center;

  &__icon {
    width: 22px;
    height: 22px;
  }
}
</style>
