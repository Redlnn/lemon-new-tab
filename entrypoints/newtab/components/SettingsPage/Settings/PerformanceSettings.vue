<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

import { BgType, isDynamicBgType, QuickLinksHoverAnim } from '@/shared/enums'
import {
  CAP_YIYAN,
  isFeatureAvailable,
  type PlatformFeatureKey,
} from '@/shared/platform/capabilities'
import { defaultSettings, useSettingsStore } from '@/shared/settings'
import { BLUR_RANGE, EFFECT_SURFACES, TRANSPARENCY_RANGE } from '@/shared/settings/constraints'

import {
  applyBackgroundParallaxSetting,
  isMotionParallaxSupported,
} from '@newtab/composables/useBackgroundParallax'
import {
  prefersReducedMotion,
  prefersReducedTransparency,
  systemPrefersReducedMotion,
  systemPrefersReducedTransparency,
} from '@newtab/shared/motion'
import { isOnlyTouchDevice } from '@newtab/shared/touch'
import { formatPercent } from '@newtab/shared/utils'

const { t } = useTranslation('settings')

const settings = useSettingsStore()
const meadowActive = computed(() => isDynamicBgType(settings.background.bgType))
const backgroundBlurDisabled = computed(
  () => meadowActive.value || settings.background.bgType === BgType.None,
)
const parallaxDisabled = computed(() => isOnlyTouchDevice.value && !isMotionParallaxSupported)
const MAX_TRANSPARENCY = TRANSPARENCY_RANGE[1]
const MAX_BACKDROP_BLUR = BLUR_RANGE[1]
const MAX_WALLPAPER_BLUR = 100

type EffectSettingKey = (typeof EFFECT_SURFACES)[number]
type SurfacePresetId = 'solid' | 'soft' | 'standard' | 'airy'
type SurfaceEffectValues = {
  transparent: boolean
  transparency: number
  blur: boolean
  blurIntensity: number
}

const SURFACE_PRESETS: readonly {
  id: SurfacePresetId
  labelKey: string
  values: Record<EffectSettingKey, SurfaceEffectValues>
}[] = [
  {
    id: 'solid',
    labelKey: 'perf.presets.solid',
    values: {
      searchBar: { transparent: false, transparency: 0, blur: false, blurIntensity: 0 },
      quickLinks: { transparent: false, transparency: 0, blur: false, blurIntensity: 0 },
      yiyan: { transparent: false, transparency: 0, blur: false, blurIntensity: 0 },
      bookmark: { transparent: false, transparency: 0, blur: false, blurIntensity: 0 },
      dialog: { transparent: false, transparency: 0, blur: false, blurIntensity: 0 },
      actionBtns: { transparent: false, transparency: 0, blur: false, blurIntensity: 0 },
    },
  },
  {
    id: 'soft',
    labelKey: 'perf.presets.soft',
    values: {
      searchBar: { transparent: true, transparency: 30, blur: true, blurIntensity: 8 },
      quickLinks: { transparent: true, transparency: 38, blur: true, blurIntensity: 8 },
      yiyan: { transparent: true, transparency: 60, blur: true, blurIntensity: 8 },
      bookmark: { transparent: true, transparency: 8, blur: true, blurIntensity: 8 },
      dialog: { transparent: true, transparency: 8, blur: true, blurIntensity: 8 },
      actionBtns: { transparent: true, transparency: 75, blur: true, blurIntensity: 4 },
    },
  },
  {
    id: 'standard',
    labelKey: 'perf.presets.standard',
    values: Object.fromEntries(
      EFFECT_SURFACES.map((key) => {
        const { transparent, transparency, blur, blurIntensity } = defaultSettings.perf[key]
        return [key, { transparent, transparency, blur, blurIntensity }]
      }),
    ) as Record<EffectSettingKey, SurfaceEffectValues>,
  },
  {
    id: 'airy',
    labelKey: 'perf.presets.airy',
    values: {
      searchBar: { transparent: true, transparency: 65, blur: true, blurIntensity: 14 },
      quickLinks: { transparent: true, transparency: 72, blur: true, blurIntensity: 14 },
      yiyan: { transparent: true, transparency: 88, blur: true, blurIntensity: 12 },
      bookmark: { transparent: true, transparency: 24, blur: true, blurIntensity: 14 },
      dialog: { transparent: true, transparency: 24, blur: true, blurIntensity: 14 },
      actionBtns: { transparent: true, transparency: 92, blur: true, blurIntensity: 8 },
    },
  },
]

const effectTitleGetters: Record<EffectSettingKey, () => string> = {
  searchBar: () => t('search.title'),
  quickLinks: () => `${t('quickLinks.title')} / Dock`,
  yiyan: () => t('yiyan.title'),
  bookmark: () => t('bookmark.title'),
  dialog: () => t('perf.dialog.title'),
  actionBtns: () => t('perf.actionBtns.title'),
}

function getSurfaceFeature(key: EffectSettingKey): PlatformFeatureKey | undefined {
  if (key === 'bookmark') return 'bookmarks'
  if (key === 'yiyan') return 'yiyan'
  return undefined
}

function isSurfaceAvailable(key: EffectSettingKey): boolean {
  const feature = getSurfaceFeature(key)
  return feature ? isFeatureAvailable(feature) : true
}

function isSurfaceDisabled(key: EffectSettingKey): boolean {
  if (key === 'searchBar') return !settings.search.enabled
  if (key === 'quickLinks') return !settings.quickLinks.enabled && !settings.dock.enabled
  if (key === 'yiyan') return !settings.yiyan.enabled
  return false
}

function formatBackdropBlur(value: number) {
  return `${value}px`
}

function getEffectiveTransparency(key: EffectSettingKey): number {
  const model = settings.perf[key]
  return model.transparent ? model.transparency : 0
}

function setEffectiveTransparency(key: EffectSettingKey, value: number) {
  const model = settings.perf[key]
  if (model.transparent && model.transparency > 0 && !model.blur) {
    model.blurIntensity = 0
  }
  model.transparency = value
  model.transparent = value > 0
  if (value === 0) {
    model.blur = false
  } else if (model.blurIntensity > 0) {
    model.blur = true
  }
}

function getEffectiveBlur(key: EffectSettingKey): number {
  const model = settings.perf[key]
  return model.transparent && model.transparency > 0 && model.blur ? model.blurIntensity : 0
}

function setEffectiveBlur(key: EffectSettingKey, value: number) {
  const model = settings.perf[key]
  model.blurIntensity = value
  model.blur = value > 0 && model.transparent && model.transparency > 0
}

function applySurfacePreset(presetId: SurfacePresetId) {
  if (prefersReducedTransparency.value) return
  const preset = SURFACE_PRESETS.find((item) => item.id === presetId)
  if (!preset) return
  for (const key of EFFECT_SURFACES) {
    if (!isSurfaceAvailable(key)) continue
    Object.assign(settings.perf[key], preset.values[key])
  }
}

const activeSurfacePreset = computed<SurfacePresetId | null>(() => {
  const available = EFFECT_SURFACES.filter(isSurfaceAvailable)
  for (const preset of SURFACE_PRESETS) {
    const matched = available.every((key) => {
      const target = preset.values[key]
      const targetTransparency = target.transparent ? target.transparency : 0
      const targetBlur =
        target.transparent && target.transparency > 0 && target.blur ? target.blurIntensity : 0
      return (
        getEffectiveTransparency(key) === targetTransparency && getEffectiveBlur(key) === targetBlur
      )
    })
    if (matched) return preset.id
  }
  return null
})

function toggleSurfaceSettings(enable: boolean) {
  if (prefersReducedTransparency.value) return
  applySurfacePreset(enable ? 'standard' : 'solid')
  if (!meadowActive.value) {
    settings.perf.focus.blur = enable
    if (enable) settings.perf.focus.dim = false
  }
}

function toggleAnimationSettings(enable: boolean) {
  if (prefersReducedMotion.value) return
  settings.clock.style.blink = enable
  settings.perf.dialog.animation = enable
  if (!meadowActive.value) {
    settings.perf.focus.scale = enable
    settings.perf.focus.blur = enable
    if (enable) settings.perf.focus.dim = false
  }
  if (!enable) settings.perf.focus.dim = false
  if (!parallaxDisabled.value) {
    void applyBackgroundParallaxSetting(enable, t)
  }
  if (!enable) settings.perf.searchBar.launchAnim = false
  settings.perf.bgSwitchAnim = enable
  settings.perf.dockEnterAnim = enable
  settings.perf.dockScale = enable
  settings.quickLinks.hoverAnim = enable
    ? settings.quickLinks.hoverAnim === QuickLinksHoverAnim.None
      ? defaultSettings.quickLinks.hoverAnim
      : settings.quickLinks.hoverAnim
    : QuickLinksHoverAnim.None
  if (CAP_YIYAN) settings.perf.yiyan.ripple = enable
}

function resetTransparencyAndBlur() {
  if (prefersReducedTransparency.value) return
  applySurfacePreset('standard')
  settings.clock.style.transparency = defaultSettings.clock.style.transparency
  if (!backgroundBlurDisabled.value) settings.background.blur = defaultSettings.background.blur
}

const effects = computed(() =>
  EFFECT_SURFACES.filter(isSurfaceAvailable).map((key) => ({
    key,
    title: effectTitleGetters[key](),
    disabled: prefersReducedTransparency.value || isSurfaceDisabled(key),
  })),
)

function toggle(
  label: string,
  model: Ref<boolean>,
  disabled = false,
  disabledTip?: string,
  onChange?: (value: boolean) => void,
) {
  return { label, model, disabled, disabledTip, onChange }
}

function animationToggle(
  label: string,
  model: Ref<boolean>,
  disabled = false,
  disabledTip?: string,
  onChange?: (value: boolean) => void,
) {
  const reducedMotion = prefersReducedMotion.value
  return toggle(
    label,
    model,
    reducedMotion || disabled,
    reducedMotion ? t('perf.reducedMotionDisabledTip') : disabledTip,
    onChange,
  )
}

function handleFocusScaleOrBlurChange(enabled: boolean) {
  if (enabled) settings.perf.focus.dim = false
}

function handleFocusDimChange(enabled: boolean) {
  if (enabled) {
    settings.perf.focus.scale = false
    settings.perf.focus.blur = false
  }
}

const animationGroups = computed(() => [
  {
    title: 'perf.wallpaper',
    items: [
      toggle('background.pauseWhenBlur', toRef(settings.background, 'pauseOnBlur')),
      animationToggle('perf.bgSwitchAnim', toRef(settings.perf, 'bgSwitchAnim')),
      animationToggle(
        'perf.focus.scale',
        toRef(settings.perf.focus, 'scale'),
        !settings.search.enabled || meadowActive.value,
        !settings.search.enabled
          ? t('common.enableOptionFirstTip', { option: t('search.title') })
          : t('background.dynamicUnsupportedTip'),
        handleFocusScaleOrBlurChange,
      ),
      toggle(
        'perf.focus.blur',
        toRef(settings.perf.focus, 'blur'),
        !settings.search.enabled || meadowActive.value,
        !settings.search.enabled
          ? t('common.enableOptionFirstTip', { option: t('search.title') })
          : t('background.dynamicUnsupportedTip'),
        handleFocusScaleOrBlurChange,
      ),
      toggle(
        'perf.focus.dim',
        toRef(settings.perf.focus, 'dim'),
        !settings.search.enabled,
        t('common.enableOptionFirstTip', { option: t('search.title') }),
        handleFocusDimChange,
      ),
      animationToggle(
        'background.parallax',
        toRef(settings.background, 'parallax'),
        parallaxDisabled.value,
        parallaxDisabled.value ? t('background.parallaxUnsupported') : undefined,
        (value) => void applyBackgroundParallaxSetting(value, t),
      ),
    ],
  },
  {
    title: 'other.title',
    items: [
      animationToggle(
        'clock.blink',
        toRef(settings.clock.style, 'blink'),
        !settings.clock.enabled,
        t('common.enableOptionFirstTip', { option: t('clock.title') }),
      ),
      animationToggle(
        'perf.dock.enterAnim',
        toRef(settings.perf, 'dockEnterAnim'),
        !settings.dock.enabled,
        t('common.enableOptionFirstTip', { option: t('dock.title') }),
      ),
      animationToggle(
        'perf.dock.scale',
        toRef(settings.perf, 'dockScale'),
        !settings.dock.enabled,
        t('common.enableOptionFirstTip', { option: t('dock.title') }),
      ),
      animationToggle('perf.dialog.animation', toRef(settings.perf.dialog, 'animation')),
    ],
  },
])
</script>

<template>
  <div class="performance-preview">
    <el-alert
      v-if="prefersReducedMotion"
      :title="t('perf.reducedMotionNote')"
      type="warning"
      show-icon
      :closable="false"
    />
    <el-alert
      v-if="prefersReducedTransparency"
      :title="t('perf.reducedTransparencyNote')"
      type="warning"
      show-icon
      :closable="false"
    />

    <section data-setting-id="perf.toggleAll" class="perf-panel perf-panel--compact">
      <template v-for="enabled in [false, true]" :key="String(enabled)">
        <div class="perf-section-title" :class="{ 'perf-section-title--success': enabled }">
          {{ t(enabled ? 'perf.toggleAll.enable' : 'perf.toggleAll.disable') }}
        </div>
        <el-space class="perf-action-grid">
          <el-button :disabled="prefersReducedMotion" @click="toggleAnimationSettings(enabled)">
            {{ t('perf.toggleAll.animation') }}
          </el-button>
          <el-button
            :disabled="prefersReducedTransparency"
            @click="toggleSurfaceSettings(enabled)"
          >
            {{ t('perf.toggleAll.surface') }}
          </el-button>
        </el-space>
      </template>
    </section>

    <section class="perf-panel">
      <div data-setting-id="perf.resetTransparencyAndBlur" class="perf-panel-header">
        <div class="perf-panel-title-group">
          <h3 class="perf-panel-title">{{ t('perf.effectsTitle') }}</h3>
          <el-tag v-if="activeSurfacePreset === null" size="small" type="info" effect="plain">
            {{ t('perf.presets.custom') }}
          </el-tag>
        </div>
        <el-button
          :disabled="prefersReducedTransparency"
          @click="resetTransparencyAndBlur"
          size="small"
        >
          {{ t('perf.resetTransparencyAndBlur') }}
        </el-button>
      </div>

      <div
        data-setting-id="perf.surfacePresets"
        class="perf-preset-grid"
        role="group"
        :aria-label="t('perf.effectsTitle')"
      >
        <button
          v-for="preset in SURFACE_PRESETS"
          :key="preset.id"
          type="button"
          class="settings-option perf-preset-option"
          :disabled="prefersReducedTransparency"
          :aria-pressed="activeSurfacePreset === preset.id"
          @click="applySurfacePreset(preset.id)"
        >
          {{ t(preset.labelKey) }}
        </button>
      </div>

      <div
        v-if="systemPrefersReducedTransparency"
        data-setting-id="perf.ignoreReducedTransparency"
        class="perf-system-override-row"
      >
        <span>{{ t('perf.ignoreReducedTransparency') }}</span>
        <el-switch v-model="settings.perf.ignoreReducedTransparency" />
      </div>

      <details class="settings-advanced perf-advanced">
        <summary class="settings-advanced__summary">
          <span>{{ t('common.advancedSettings') }}</span>
          <i class="settings-advanced__chevron" aria-hidden="true"></i>
        </summary>
        <div class="settings-advanced__content">
          <div class="perf-effect-list">
            <article
              v-for="item in effects"
              :key="item.key"
              :data-setting-id="`perf.effect.${item.key}`"
              class="perf-effect-item"
            >
              <div class="perf-effect-header">{{ item.title }}</div>

              <div class="perf-slider-row" :class="{ 'is-disabled': item.disabled }">
                <span>{{ t('perf.transparency') }}</span>
                <el-slider
                  :model-value="getEffectiveTransparency(item.key)"
                  :disabled="item.disabled"
                  :max="MAX_TRANSPARENCY"
                  :step="1"
                  :format-tooltip="formatPercent"
                  @update:model-value="setEffectiveTransparency(item.key, Number($event))"
                />
                <span>{{ formatPercent(getEffectiveTransparency(item.key)) }}</span>
              </div>

              <div
                class="perf-slider-row"
                :class="{ 'is-disabled': item.disabled || getEffectiveTransparency(item.key) === 0 }"
              >
                <span>{{ t('perf.blurIntensity') }}</span>
                <el-slider
                  :model-value="getEffectiveBlur(item.key)"
                  :disabled="item.disabled || getEffectiveTransparency(item.key) === 0"
                  :max="MAX_BACKDROP_BLUR"
                  :step="1"
                  :format-tooltip="formatBackdropBlur"
                  @update:model-value="setEffectiveBlur(item.key, Number($event))"
                />
                <span>{{ formatBackdropBlur(getEffectiveBlur(item.key)) }}</span>
              </div>
            </article>

            <article class="perf-effect-item">
              <div class="perf-effect-header">{{ t('other.title') }}</div>

              <div
                data-setting-id="perf.clockTransparency"
                class="perf-slider-row"
                :class="{ 'is-disabled': prefersReducedTransparency || !settings.clock.enabled }"
              >
                <span>{{ t('clock.transparency') }}</span>
                <el-slider
                  v-model="settings.clock.style.transparency"
                  :disabled="prefersReducedTransparency || !settings.clock.enabled"
                  :max="MAX_TRANSPARENCY"
                  :step="1"
                  :format-tooltip="formatPercent"
                />
                <span>{{ formatPercent(settings.clock.style.transparency) }}</span>
              </div>

              <div
                data-setting-id="perf.backgroundBlur"
                class="perf-slider-row"
                :class="{ 'is-disabled': backgroundBlurDisabled }"
              >
                <span>{{ t('perf.wallpaperBlur') }}</span>
                <el-slider
                  v-model="settings.background.blur"
                  :disabled="backgroundBlurDisabled"
                  :max="MAX_WALLPAPER_BLUR"
                  :step="1"
                  :format-tooltip="formatBackdropBlur"
                />
                <span>{{ formatBackdropBlur(settings.background.blur) }}</span>
              </div>
            </article>
          </div>
        </div>
      </details>
    </section>

    <section class="perf-panel">
      <div class="perf-panel-header">
        <h3 class="perf-panel-title">{{ t('perf.toggleAll.animation') }}</h3>
      </div>
      <div
        v-if="systemPrefersReducedMotion"
        data-setting-id="perf.ignoreReducedMotion"
        class="perf-system-override-row perf-system-override-row--top"
      >
        <span>{{ t('perf.ignoreReducedMotion') }}</span>
        <el-switch v-model="settings.perf.ignoreReducedMotion" />
      </div>
      <div class="perf-animation-list">
        <article v-for="group in animationGroups" :key="group.title" class="perf-animation-card">
          <h4>{{ t(group.title) }}</h4>
          <div class="perf-behavior-list">
            <div
              v-for="item in group.items"
              :key="item.label"
              :data-setting-id="`perf.anim.${item.label}`"
              class="perf-behavior-row"
            >
              <span>{{ t(item.label) }}</span>
              <el-tooltip
                v-if="item.disabledTip"
                :content="item.disabledTip"
                :disabled="!item.disabled"
                placement="top"
                :trigger="isOnlyTouchDevice ? 'click' : 'hover'"
                popper-class="settings-tip-popper"
              >
                <span class="settings__switch-tooltip-trigger">
                  <el-switch
                    v-model="item.model.value"
                    :disabled="item.disabled"
                    @change="(value) => item.onChange?.(Boolean(value))"
                  />
                </span>
              </el-tooltip>
              <el-switch
                v-else
                v-model="item.model.value"
                :disabled="item.disabled"
                @change="(value) => item.onChange?.(Boolean(value))"
              />
            </div>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped lang="scss">
.performance-preview {
  display: grid;
  gap: 14px;
  margin-bottom: 10px;

  .is-mobile & {
    margin-bottom: 8px;
  }

  :deep(.el-alert__title) {
    line-height: initial;
  }
}

.perf-panel {
  padding: 15px;
  background-color: var(--le-dialog-card-background);
  border-radius: var(--le-radius-surface);
  transition: background-color var(--el-transition-duration-fast) ease;
}

.perf-panel--compact {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 10px 14px;
  align-items: center;
}

.perf-section-title {
  font-size: var(--el-font-size-small);
  font-weight: 600;
  color: var(--el-color-danger-dark-2);
  white-space: nowrap;
}

.perf-section-title--success {
  color: var(--el-color-success-dark-2);
}

.perf-action-grid {
  flex-wrap: wrap;
  justify-content: flex-end;
}

.perf-panel-header {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;

  .el-button {
    margin-left: auto;
  }
}

.perf-panel-title-group {
  display: inline-flex;
  gap: 8px;
  align-items: center;
}

.perf-panel-title {
  margin: 0;
  font-size: var(--el-font-size-base);
  line-height: 1.4;
}

.perf-preset-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}

.perf-preset-option {
  min-height: 36px;
  padding: 8px 10px;
  font-size: var(--el-font-size-small);
  text-align: center;
}

.perf-advanced {
  margin-top: 12px;
}

.perf-system-override-row {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  margin-top: 12px;
  font-size: var(--el-font-size-small);
  color: var(--el-text-color-regular);
  background-color: var(--settings-group-active-background);
  border-radius: var(--le-radius-inner);

  &--top {
    margin-top: 0;
    margin-bottom: 10px;
  }
}

.perf-animation-list,
.perf-effect-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.perf-effect-item,
.perf-animation-card {
  display: grid;
  gap: 5px;
  align-content: start;
  min-width: 0;
  padding: 15px;
  background-color: var(--settings-group-active-background);
  border-radius: var(--le-radius-inner);
}

.perf-effect-header,
.perf-behavior-row {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  min-width: 0;
}

.perf-effect-header {
  height: 24px;
  font-size: var(--el-font-size-small);
  font-weight: bold;
  color: var(--el-text-color-primary);
}

.perf-behavior-row,
.perf-slider-row {
  font-size: var(--el-font-size-small);
  color: var(--el-text-color-regular);
}

.perf-slider-row {
  display: grid;
  grid-template-columns: auto minmax(96px, 1fr) min-content;
  gap: 10px;
  align-items: center;
  font-variant-numeric: tabular-nums;
  transition: opacity var(--el-transition-duration-fast) ease;

  &.is-disabled {
    opacity: 0.45;
  }
}

.perf-animation-card {
  gap: 8px;

  h4 {
    margin: 0 0 2px;
    font-size: var(--el-font-size-small);
    line-height: 1.4;
    color: var(--el-text-color-primary);
  }
}

.perf-behavior-list {
  display: grid;
  gap: 8px;
}

@media (width <= 720px) {
  .perf-effect-list,
  .perf-animation-list {
    grid-template-columns: 1fr;
  }
}

@media (width <= 599px) {
  .perf-panel--compact {
    grid-template-columns: 1fr;
  }

  .perf-action-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
  }

  .perf-action-grid .el-button {
    min-width: 0;
    padding-inline: 8px;
    margin: 0;
  }

  .perf-preset-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .perf-slider-row {
    grid-template-columns: 1fr 3em;

    .el-slider {
      grid-row: 2;
      grid-column: 1 / -1;
    }
  }
}
</style>
