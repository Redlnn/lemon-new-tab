<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

import FeatureUnavailableTrigger from '@platform/FeatureUnavailableTrigger.vue'

import { isDynamicBgType, QuickLinksHoverAnim } from '@/shared/enums'
import {
  isFeatureAvailable,
  platformCapabilities,
  type PlatformFeatureKey,
} from '@/shared/platform/capabilities'
import { defaultSettings, useEffectiveSettings, useSettingsStore } from '@/shared/settings'
import { BLUR_RANGE, EFFECT_SURFACES, TRANSPARENCY_RANGE } from '@/shared/settings/constraints'

import { notifyFeatureUnavailable } from '@newtab/shared/featureUnavailable'
import { isOnlyTouchDevice } from '@newtab/shared/touch'
import { formatPercent } from '@newtab/shared/utils'

const { t } = useTranslation('settings')

const settings = useSettingsStore()
const effective = useEffectiveSettings()
const meadowActive = computed(() => isDynamicBgType(effective.bgType.value))
const parallaxDisabled = computed(() => meadowActive.value || isOnlyTouchDevice.value)
const MAX_TRANSPARENCY = TRANSPARENCY_RANGE[1]
const MAX_BACKDROP_BLUR = BLUR_RANGE[1]
const MAX_WALLPAPER_BLUR = 100

type EffectSettingKey = (typeof EFFECT_SURFACES)[number]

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

function handleDisabledEffectActivate(feature?: PlatformFeatureKey) {
  if (feature && !isFeatureAvailable(feature)) {
    notifyFeatureUnavailable(feature)
  }
}

function handleDisabledEffectKeydown(
  item: { disabled: boolean; feature?: PlatformFeatureKey },
  event: KeyboardEvent,
) {
  if (!item.disabled || event.target !== event.currentTarget) return
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  handleDisabledEffectActivate(item.feature)
}

function formatBackdropBlur(value: number) {
  return `${value}px`
}

function toggleTransparentSettings(enable: boolean) {
  for (const key of EFFECT_SURFACES) {
    if (!isSurfaceAvailable(key)) continue
    settings.perf[key].transparent = enable
  }
}

function toggleBlurSettings(enable: boolean) {
  for (const key of EFFECT_SURFACES) {
    if (!isSurfaceAvailable(key)) continue
    settings.perf[key].blur = enable
  }
  if (!meadowActive.value) settings.perf.focus.blur = enable
}

function toggleAnimationSettings(enable: boolean) {
  settings.clock.style.blink = enable
  settings.perf.dialog.animation = enable
  if (!meadowActive.value) {
    settings.perf.focus.scale = enable
    settings.perf.focus.blur = enable
    settings.background.parallax = enable && !isOnlyTouchDevice.value
  }
  settings.perf.searchBar.launchAnim = enable
  settings.perf.bgSwitchAnim = enable
  settings.perf.dockEnterAnim = enable
  settings.perf.dockScale = enable
  settings.quickLinks.hoverAnim = enable
    ? settings.quickLinks.hoverAnim === QuickLinksHoverAnim.None
      ? defaultSettings.quickLinks.hoverAnim
      : settings.quickLinks.hoverAnim
    : QuickLinksHoverAnim.None
  if (platformCapabilities.yiyan) settings.perf.yiyan.ripple = enable
}

function resetTransparencyAndBlur() {
  for (const key of EFFECT_SURFACES) {
    if (!isSurfaceAvailable(key)) continue
    settings.perf[key].transparency = defaultSettings.perf[key].transparency
    settings.perf[key].blurIntensity = defaultSettings.perf[key].blurIntensity
  }

  settings.clock.style.transparency = defaultSettings.clock.style.transparency
  if (!meadowActive.value) settings.background.blur = defaultSettings.background.blur
}

const effects = computed(() =>
  EFFECT_SURFACES.map((key) => {
    const feature = getSurfaceFeature(key)
    return {
      key,
      feature,
      title: effectTitleGetters[key](),
      model: settings.perf[key],
      disabled: !isSurfaceAvailable(key),
    }
  }),
)

function toggle(
  label: string,
  model: Ref<boolean>,
  disabled = false,
  disabledTip?: string,
  unavailableFeature?: PlatformFeatureKey,
) {
  return { label, model, disabled, disabledTip, unavailableFeature }
}

const animationGroups = computed(() => [
  {
    title: 'perf.wallpaper',
    touchNote: true,
    items: [
      toggle('background.pauseWhenHidden', toRef(settings.background, 'pauseWhenHidden')),
      toggle(
        'background.pauseWhenBlur',
        toRef(settings.background, 'pauseOnBlur'),
        !settings.background.pauseWhenHidden,
        t('common.enableOptionFirstTip', { option: t('background.pauseWhenHidden') }),
      ),
      toggle('perf.bgSwitchAnim', toRef(settings.perf, 'bgSwitchAnim')),
      toggle(
        'perf.focus.scale',
        toRef(settings.perf.focus, 'scale'),
        meadowActive.value,
        t('background.dynamicUnsupportedTip'),
      ),
      toggle(
        'perf.focus.blur',
        toRef(settings.perf.focus, 'blur'),
        meadowActive.value,
        t('background.dynamicUnsupportedTip'),
      ),
      toggle(
        'background.parallax',
        toRef(settings.background, 'parallax'),
        parallaxDisabled.value,
        !isOnlyTouchDevice.value ? t('background.dynamicUnsupportedTip') : undefined,
      ),
    ],
  },
  {
    title: 'other.title',
    items: [
      toggle('clock.blink', toRef(settings.clock.style, 'blink')),
      toggle('search.launchAnim', toRef(settings.perf.searchBar, 'launchAnim')),
      toggle('perf.dock.enterAnim', toRef(settings.perf, 'dockEnterAnim')),
      toggle('perf.dock.scale', toRef(settings.perf, 'dockScale')),
      toggle(
        'perf.yiyan.ripple',
        toRef(settings.perf.yiyan, 'ripple'),
        !platformCapabilities.yiyan,
        undefined,
        'yiyan',
      ),
      toggle('perf.dialog.animation', toRef(settings.perf.dialog, 'animation')),
    ],
  },
])
</script>

<template>
  <div class="performance-preview">
    <section class="perf-panel perf-panel--compact">
      <template v-for="enabled in [false, true]" :key="String(enabled)">
        <div class="perf-section-title" :class="{ 'perf-section-title--success': enabled }">
          {{ t(enabled ? 'perf.toggleAll.enable' : 'perf.toggleAll.disable') }}
        </div>
        <el-space class="perf-action-grid">
          <el-button @click="toggleAnimationSettings(enabled)">{{
            t('perf.toggleAll.animation')
          }}</el-button>
          <el-button @click="toggleTransparentSettings(enabled)">{{
            t('perf.toggleAll.transparent')
          }}</el-button>
          <el-button @click="toggleBlurSettings(enabled)">{{ t('perf.toggleAll.blur') }}</el-button>
        </el-space>
      </template>
    </section>

    <section class="perf-panel">
      <div class="perf-panel-header">
        <h3 class="perf-panel-title">{{ t('perf.effectsTitle') }}</h3>
        <el-button @click="resetTransparencyAndBlur" size="small">
          {{ t('perf.resetTransparencyAndBlur') }}
        </el-button>
      </div>
      <div class="perf-effect-list">
        <article
          v-for="item in effects"
          :key="item.key"
          class="perf-effect-item"
          :class="{ 'is-disabled': item.disabled }"
          :role="item.disabled ? 'button' : undefined"
          :tabindex="item.disabled ? 0 : undefined"
          :aria-disabled="item.disabled || undefined"
          :aria-label="item.disabled ? item.title : undefined"
          @click="item.disabled && handleDisabledEffectActivate(item.feature)"
          @keydown="handleDisabledEffectKeydown(item, $event)"
        >
          <div class="perf-effect-header">{{ item.title }}</div>

          <div class="perf-effect-row">
            <span>{{ t('perf.toggleAll.transparent') }}</span>
            <el-switch v-model="item.model.transparent" :disabled="item.disabled" />
          </div>

          <div
            class="perf-slider-row"
            :class="{ 'is-disabled': item.disabled || !item.model.transparent }"
          >
            <span>{{ t('perf.transparency') }}</span>
            <el-slider
              v-model="item.model.transparency"
              :disabled="item.disabled || !item.model.transparent"
              :max="MAX_TRANSPARENCY"
              :step="1"
              :format-tooltip="formatPercent"
            />
            <span>{{ formatPercent(item.model.transparency) }}</span>
          </div>

          <div class="perf-effect-row">
            <span>{{ t('perf.toggleAll.blur') }}</span>
            <el-tooltip
              :content="
                !item.model.transparent
                  ? t('common.enableOptionFirstTip', { option: t('perf.toggleAll.transparent') })
                  : t('perf.blurRequiresTransparencyTip')
              "
              :disabled="item.disabled || (item.model.transparent && item.model.transparency !== 0)"
              placement="top"
              popper-class="settings-tip-popper"
            >
              <span class="settings__switch-tooltip-trigger">
                <el-switch
                  v-model="item.model.blur"
                  :disabled="
                    item.disabled || !item.model.transparent || item.model.transparency === 0
                  "
                />
              </span>
            </el-tooltip>
          </div>

          <div
            class="perf-slider-row"
            :class="{
              'is-disabled':
                item.disabled ||
                !item.model.transparent ||
                item.model.transparency === 0 ||
                !item.model.blur,
            }"
          >
            <span>{{ t('perf.blurIntensity') }}</span>
            <el-slider
              v-model="item.model.blurIntensity"
              :disabled="
                item.disabled ||
                !item.model.transparent ||
                item.model.transparency === 0 ||
                !item.model.blur
              "
              :max="MAX_BACKDROP_BLUR"
              :step="1"
              :format-tooltip="formatBackdropBlur"
            />
            <span>{{ formatBackdropBlur(item.model.blurIntensity) }}</span>
          </div>
        </article>

        <article class="perf-effect-item">
          <div class="perf-effect-header">{{ t('other.title') }}</div>

          <div class="perf-slider-row">
            <span>{{ t('clock.transparency') }}</span>
            <el-slider
              v-model="settings.clock.style.transparency"
              :max="MAX_TRANSPARENCY"
              :step="1"
              :format-tooltip="formatPercent"
            />
            <span>{{ formatPercent(settings.clock.style.transparency) }}</span>
          </div>

          <div class="perf-slider-row">
            <span>{{ t('background.blur') }}</span>
            <el-slider
              v-model="settings.background.blur"
              :disabled="meadowActive"
              :max="MAX_WALLPAPER_BLUR"
              :step="1"
              :format-tooltip="formatBackdropBlur"
            />
            <span>{{ formatBackdropBlur(settings.background.blur) }}</span>
          </div>
        </article>
      </div>
    </section>

    <section class="perf-panel">
      <div class="perf-panel-header">
        <h3 class="perf-panel-title">{{ t('perf.toggleAll.animation') }}</h3>
      </div>
      <div class="perf-animation-list">
        <article v-for="group in animationGroups" :key="group.title" class="perf-animation-card">
          <h4>{{ t(group.title) }}</h4>
          <div class="perf-behavior-list">
            <div v-for="item in group.items" :key="item.label" class="perf-behavior-row">
              <span>{{ t(item.label) }}</span>
              <FeatureUnavailableTrigger
                v-if="item.unavailableFeature && !isFeatureAvailable(item.unavailableFeature)"
                :feature="item.unavailableFeature"
                :aria-label="t(item.label)"
              >
                <el-switch v-model="item.model.value" disabled />
              </FeatureUnavailableTrigger>
              <el-tooltip
                v-else-if="item.disabledTip"
                :content="item.disabledTip"
                :disabled="!item.disabled"
                placement="top"
                popper-class="settings-tip-popper"
              >
                <span class="settings__switch-tooltip-trigger">
                  <el-switch v-model="item.model.value" :disabled="item.disabled" />
                </span>
              </el-tooltip>
              <el-switch v-else v-model="item.model.value" :disabled="item.disabled" />
            </div>
          </div>
          <p v-if="group.touchNote && isOnlyTouchDevice" class="perf-touch-note">
            {{ t('common.touchDeviceDisabledNote') }}
          </p>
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
    margin-bottom: 25px;
  }
}

.perf-panel {
  padding: 15px;
  background-color: var(--settings-items-background);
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
  margin-bottom: 8px;

  .el-button {
    margin-left: auto;
  }
}

.perf-panel-title {
  margin: 0;
  font-size: var(--el-font-size-base);
  line-height: 1.4;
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

  &.is-disabled {
    cursor: not-allowed;
    opacity: 0.65;

    > * {
      pointer-events: none;
    }

    &:focus-visible {
      outline: 2px solid var(--el-color-primary);
      outline-offset: 2px;
    }
  }
}

.perf-effect-header,
.perf-effect-row,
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

.perf-effect-row,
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

.perf-touch-note {
  padding: 8px 10px;
  margin: 2px 0 0;
  font-size: var(--el-font-size-extra-small);
  line-height: 1.5;
  color: var(--el-text-color-secondary);
  background-color: var(--settings-items-background);
  border-radius: var(--le-radius-small);
}

@media (width <= 720px) {
  .perf-effect-list,
  .perf-animation-list {
    grid-template-columns: 1fr;
  }
}

@media (width <= 600px) {
  .perf-panel--compact {
    grid-template-columns: 1fr;
  }

  .perf-action-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .perf-action-grid .el-button {
    min-width: 0;
    padding-inline: 8px;
    margin: 0;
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
