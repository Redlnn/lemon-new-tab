<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import SwapHorizRound from '~icons/ic/round-swap-horiz'

import {
  autoTextIconCssVars,
  MAX_TEXT_ICON_LENGTH,
  type AutoTextIconPresentation,
} from '@/shared/media'

import {
  clampTextIconRadius,
  DEFAULT_TEXT_ICON_RADIUS,
  MAX_TEXT_ICON_RADIUS,
  MIN_TEXT_ICON_RADIUS,
  pickContrastTextColor,
  SQUIRCLE_SVG_PATH,
  type TextIconShape,
} from '../utils/textIcon'

export interface TextIconDraft {
  text: string
  autoColor: boolean
  color: string
  hasBackground: boolean
  bgColor: string
  bgShape: TextIconShape
  bgRadius: number
  textColorTouched: boolean
}

type ShapePreset = 'rounded' | 'circle' | 'square' | 'squircle'

const props = defineProps<{
  previewSrc: string
  autoPreview: AutoTextIconPresentation | null
  builtinPreview?: string | null
  placeholder: string
  themeColor: string
}>()

const draft = defineModel<TextIconDraft>({ required: true })

const { t } = useTranslation()

const PRESET_BG_COLORS = [
  '#ef4444',
  '#f97316',
  '#10b981',
  '#3b82f6',
  '#6366f1',
  '#a855f7',
  '#27272a',
] as const

const colorSwatches = computed(() => {
  const normalizedTheme = props.themeColor.toLowerCase()
  const rest = PRESET_BG_COLORS.filter((c) => c !== normalizedTheme)
  return [normalizedTheme, ...rest].slice(0, 7)
})

const shapeOptions: ReadonlyArray<{ value: ShapePreset; labelKey: string }> = [
  { value: 'rounded', labelKey: 'quickLinks.textStyle.shapes.rounded' },
  { value: 'circle', labelKey: 'quickLinks.textStyle.shapes.circle' },
  { value: 'square', labelKey: 'quickLinks.textStyle.shapes.square' },
  { value: 'squircle', labelKey: 'quickLinks.textStyle.shapes.squircle' },
]

const normalizedBgColor = computed(() => draft.value.bgColor.toLowerCase())
const displayRadius = computed(() => clampTextIconRadius(draft.value.bgRadius))
const isSquircle = computed(() => draft.value.bgShape === 'squircle')
const autoPreviewStyle = computed(() => autoTextIconCssVars(props.autoPreview))

/** 记住用户最近使用的自定义圆角值（1–49），从方形/圆形切回圆角矩形时自动还原。 */
const lastCustomRadius = ref(DEFAULT_TEXT_ICON_RADIUS)

watch(
  displayRadius,
  (radius) => {
    if (radius > MIN_TEXT_ICON_RADIUS && radius < MAX_TEXT_ICON_RADIUS) {
      lastCustomRadius.value = radius
    }
  },
  { immediate: true },
)

const activePreset = computed<ShapePreset>(() => {
  if (draft.value.bgShape === 'squircle') return 'squircle'
  if (displayRadius.value <= MIN_TEXT_ICON_RADIUS) return 'square'
  if (displayRadius.value >= MAX_TEXT_ICON_RADIUS) return 'circle'
  return 'rounded'
})

function selectShapePreset(preset: ShapePreset) {
  if (preset === 'squircle') {
    draft.value.bgShape = 'squircle'
    return
  }
  draft.value.bgShape = 'rounded'
  if (preset === 'square') {
    draft.value.bgRadius = MIN_TEXT_ICON_RADIUS
  } else if (preset === 'circle') {
    draft.value.bgRadius = MAX_TEXT_ICON_RADIUS
  } else if (
    displayRadius.value <= MIN_TEXT_ICON_RADIUS ||
    displayRadius.value >= MAX_TEXT_ICON_RADIUS
  ) {
    draft.value.bgRadius = lastCustomRadius.value
  }
}

function handleAutoColorToggle(enabled: string | number | boolean) {
  if (enabled) return
  if (!draft.value.textColorTouched && !draft.value.hasBackground && props.autoPreview) {
    const isDark = document.documentElement.classList.contains('dark')
    const currentAutoColor = isDark ? props.autoPreview.darkColor : props.autoPreview.lightColor
    draft.value.color = currentAutoColor
    draft.value.bgColor = currentAutoColor
  }
}

function handleBackgroundToggle(enabled: string | number | boolean) {
  const on = Boolean(enabled)
  if (on) {
    if (
      !draft.value.textColorTouched ||
      draft.value.bgColor.toLowerCase() === draft.value.color.toLowerCase()
    ) {
      draft.value.bgColor = draft.value.color
      draft.value.color = pickContrastTextColor(draft.value.bgColor)
      draft.value.textColorTouched = false
    }
  } else if (!draft.value.textColorTouched) {
    draft.value.color = draft.value.bgColor
  }
}

function handleTextColorUpdate(value: string | null) {
  if (!value) return
  draft.value.color = value
  draft.value.textColorTouched = true
}

function selectBgColor(color: string | null) {
  if (!color) return
  draft.value.bgColor = color
  if (!draft.value.textColorTouched) {
    draft.value.color = pickContrastTextColor(color)
  }
}

function swapColors() {
  const prevText = draft.value.color
  draft.value.color = draft.value.bgColor
  draft.value.bgColor = prevText
  draft.value.textColorTouched = true
}
</script>

<template>
  <div class="text-icon-editor">
    <div class="text-icon-editor__top">
      <span
        class="link-icon-preview"
        :class="{
          'link-icon-preview--shaped': !draft.autoColor && draft.hasBackground,
          'link-icon-preview--auto': draft.autoColor && !builtinPreview,
        }"
      >
        <img
          v-if="draft.autoColor && builtinPreview"
          :src="builtinPreview"
          width="36"
          height="36"
          alt=""
        />
        <span
          v-else-if="draft.autoColor"
          class="link-icon-preview__auto-text"
          :style="autoPreviewStyle"
        >
          {{ autoPreview?.text }}
        </span>
        <img
          v-else
          :src="previewSrc"
          :width="draft.hasBackground ? 50 : 42"
          :height="draft.hasBackground ? 50 : 42"
          class="text-icon-editor__preview-img"
          alt=""
        />
      </span>
      <div class="text-icon-editor__top-fields">
        <label class="text-icon-editor__field">
          <span>{{ t('quickLinks.iconLetters') }}</span>
          <el-input
            v-model="draft.text"
            :placeholder="placeholder"
            :maxlength="MAX_TEXT_ICON_LENGTH"
          />
        </label>
        <small class="link-icon-hint">{{ t('quickLinks.textHint') }}</small>
      </div>
    </div>

    <div class="text-icon-editor__divider" aria-hidden="true" />

    <div class="text-icon-editor__toggle-row">
      <span class="text-icon-editor__section-label">{{ t('quickLinks.textStyle.autoColor') }}</span>
      <el-switch
        v-model="draft.autoColor"
        size="small"
        :aria-label="t('quickLinks.textStyle.autoColor')"
        @change="handleAutoColorToggle"
      />
    </div>

    <div
      class="text-icon-editor__collapse"
      :class="{ 'is-open': !draft.autoColor }"
      :inert="draft.autoColor"
    >
      <div class="text-icon-editor__collapse-inner">
        <div class="text-icon-editor__custom-body">
          <div class="text-icon-editor__toggle-row">
            <span class="text-icon-editor__sub-label">{{ t('quickLinks.textColor') }}</span>
            <el-color-picker
              :model-value="draft.color"
              size="small"
              :aria-label="t('quickLinks.textColor')"
              :clearable="false"
              color-format="hex"
              :value-on-clear="() => draft.color"
              @update:model-value="handleTextColorUpdate"
            />
          </div>

          <div class="text-icon-editor__toggle-row">
            <span class="text-icon-editor__section-label">
              {{ t('quickLinks.textStyle.background') }}
            </span>
            <el-switch
              v-model="draft.hasBackground"
              size="small"
              :aria-label="t('quickLinks.textStyle.background')"
              @change="handleBackgroundToggle"
            />
          </div>

          <div
            class="text-icon-editor__collapse"
            :class="{ 'is-open': draft.hasBackground }"
            :inert="!draft.hasBackground"
          >
            <div class="text-icon-editor__collapse-inner">
              <div class="text-icon-editor__controls">
                <div class="text-icon-editor__control-block">
                  <span class="text-icon-editor__sub-label">
                    {{ t('quickLinks.textStyle.shape') }}
                  </span>
                  <div
                    class="text-icon-editor__shapes"
                    role="radiogroup"
                    :aria-label="t('quickLinks.textStyle.shape')"
                  >
                    <button
                      v-for="option in shapeOptions"
                      :key="option.value"
                      type="button"
                      role="radio"
                      class="text-icon-editor__shape-btn"
                      :class="{ 'is-active': activePreset === option.value }"
                      :aria-checked="activePreset === option.value"
                      @click="selectShapePreset(option.value)"
                    >
                      <svg
                        class="text-icon-editor__shape-svg"
                        viewBox="0 0 100 100"
                        aria-hidden="true"
                      >
                        <rect
                          v-if="option.value === 'rounded'"
                          x="6"
                          y="6"
                          width="88"
                          height="88"
                          :rx="Math.round((lastCustomRadius / 50) * 44)"
                          :ry="Math.round((lastCustomRadius / 50) * 44)"
                        />
                        <circle v-else-if="option.value === 'circle'" cx="50" cy="50" r="44" />
                        <rect
                          v-else-if="option.value === 'square'"
                          x="6"
                          y="6"
                          width="88"
                          height="88"
                        />
                        <path
                          v-else
                          :d="SQUIRCLE_SVG_PATH"
                          transform="translate(6 6) scale(0.88)"
                        />
                      </svg>
                      <span class="text-icon-editor__shape-label">{{ t(option.labelKey) }}</span>
                    </button>
                  </div>
                </div>

                <div class="text-icon-editor__radius-row" :class="{ 'is-disabled': isSquircle }">
                  <span class="text-icon-editor__sub-label">
                    {{ t('quickLinks.textStyle.radius') }}
                  </span>
                  <el-slider
                    v-model="draft.bgRadius"
                    class="text-icon-editor__radius-slider"
                    :min="MIN_TEXT_ICON_RADIUS"
                    :max="MAX_TEXT_ICON_RADIUS"
                    :disabled="isSquircle"
                    :show-tooltip="false"
                    :aria-label="t('quickLinks.textStyle.radius')"
                  />
                  <span class="text-icon-editor__radius-value">
                    {{ isSquircle ? '—' : `${displayRadius}%` }}
                  </span>
                </div>

                <div class="text-icon-editor__control-block">
                  <span class="text-icon-editor__sub-label">
                    {{ t('quickLinks.textStyle.backgroundColor') }}
                  </span>
                  <div class="text-icon-editor__bg-row">
                    <div
                      class="text-icon-editor__swatches"
                      role="radiogroup"
                      :aria-label="t('quickLinks.textStyle.backgroundColor')"
                    >
                      <button
                        v-for="color in colorSwatches"
                        :key="color"
                        type="button"
                        role="radio"
                        class="text-icon-editor__swatch"
                        :class="{ 'is-active': normalizedBgColor === color }"
                        :style="{ '--swatch-color': color }"
                        :aria-label="color"
                        :aria-checked="normalizedBgColor === color"
                        @click="selectBgColor(color)"
                      />
                    </div>
                    <div class="text-icon-editor__bg-actions">
                      <el-color-picker
                        :model-value="draft.bgColor"
                        size="small"
                        :aria-label="t('quickLinks.textStyle.backgroundColor')"
                        :clearable="false"
                        color-format="hex"
                        :value-on-clear="() => draft.bgColor"
                        @update:model-value="selectBgColor"
                      />
                      <button
                        type="button"
                        class="text-icon-editor__swap-btn"
                        :title="t('quickLinks.textStyle.swapColors')"
                        :aria-label="t('quickLinks.textStyle.swapColors')"
                        @click="swapColors"
                      >
                        <SwapHorizRound />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="scss">
.text-icon-editor {
  display: grid;
  width: 100%;
  min-width: 0;
}

.text-icon-editor__top {
  display: flex;
  gap: 12px;
  align-items: center;
  min-width: 0;
}

.text-icon-editor__top-fields {
  display: grid;
  flex: 1;
  gap: 4px;
  min-width: 0;
}

.text-icon-editor__field {
  display: grid;
  gap: 3px;
}

.text-icon-editor__preview-img {
  display: block;
  border-radius: 0;
  transition:
    width var(--el-transition-duration-fast) ease,
    height var(--el-transition-duration-fast) ease;
}

.text-icon-editor__divider {
  height: 1px;
  margin: 8px 0 6px;
  background-color: var(--el-border-color-lighter);
}

.text-icon-editor__toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 26px;
}

.text-icon-editor__custom-body {
  display: grid;
  gap: 6px;
  padding-top: 8px;
  margin-top: 6px;
  border-top: 1px solid var(--el-border-color-lighter);
}

.text-icon-editor__section-label {
  font-size: var(--el-font-size-small);
  font-weight: 500;
  color: var(--el-text-color-primary);
}

.text-icon-editor__sub-label {
  font-size: var(--el-font-size-extra-small);
  line-height: 1.4;
  color: var(--el-text-color-secondary);
}

.text-icon-editor__collapse {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transition:
    grid-template-rows var(--el-transition-duration) cubic-bezier(0.4, 0, 0.2, 1),
    opacity var(--el-transition-duration) ease;

  &.is-open {
    grid-template-rows: 1fr;
    opacity: 1;
  }
}

.text-icon-editor__collapse-inner {
  min-height: 0;
  overflow: hidden;
}

.text-icon-editor__controls {
  display: grid;
  gap: 8px;
  padding: 6px 4px 4px;
}

.text-icon-editor__control-block {
  display: grid;
  gap: 6px;
}

.text-icon-editor__shapes {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}

.text-icon-editor__shape-btn {
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: center;
  justify-content: center;
  padding: 7px 4px;
  font: inherit;
  color: var(--el-text-color-regular);
  cursor: pointer;
  background: var(--el-bg-color);
  border: 1.5px solid var(--el-border-color-lighter);
  border-radius: 10px;
  transition:
    background-color var(--el-transition-duration-fast) ease,
    border-color var(--el-transition-duration-fast) ease,
    color var(--el-transition-duration-fast) ease,
    transform var(--el-transition-duration-fast) ease;

  &:hover {
    border-color: var(--el-color-primary-light-5);
  }

  &:active {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 1px;
  }

  &.is-active {
    color: var(--el-color-primary);
    background: color-mix(in oklch, var(--el-color-primary-light-9), transparent 15%);
    border-color: var(--el-color-primary);
  }
}

.text-icon-editor__shape-svg {
  width: 22px;
  height: 22px;
  fill: color-mix(in oklch, currentcolor 18%, transparent);
  stroke: currentcolor;
  stroke-width: 7;
}

.text-icon-editor__shape-label {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 11px;
  line-height: 1.2;
  white-space: nowrap;
}

.text-icon-editor__radius-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) 34px;
  gap: 10px;
  align-items: center;
  padding-inline: 2px;
  transition: opacity var(--el-transition-duration-fast) ease;

  &.is-disabled {
    opacity: 0.45;
  }
}

.text-icon-editor__radius-slider {
  --el-slider-height: 4px;
  --el-slider-button-size: 14px;
  --el-slider-button-wrapper-size: 26px;
  --el-slider-button-wrapper-offset: -11px;
}

.text-icon-editor__radius-value {
  font-size: var(--el-font-size-extra-small);
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-secondary);
  text-align: end;
}

.text-icon-editor__bg-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
}

.text-icon-editor__swatches {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  align-items: center;
}

.text-icon-editor__swatch {
  width: 22px;
  height: 22px;
  padding: 0;
  cursor: pointer;
  background-color: var(--swatch-color);
  border: 1.5px solid rgb(0 0 0 / 12%);
  border-radius: 50%;
  transition:
    transform var(--el-transition-duration-fast) ease,
    box-shadow var(--el-transition-duration-fast) ease;

  &:hover {
    transform: scale(1.12);
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }

  &.is-active {
    box-shadow:
      0 0 0 2px var(--el-fill-color-light),
      0 0 0 3.5px var(--el-color-primary);
  }
}

.text-icon-editor__bg-actions {
  display: inline-flex;
  gap: 6px;
  align-items: center;
}

.text-icon-editor__swap-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  font-size: 15px;
  color: var(--el-text-color-regular);
  cursor: pointer;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color);
  border-radius: var(--el-border-radius-base);
  transition:
    color var(--el-transition-duration-fast) ease,
    border-color var(--el-transition-duration-fast) ease,
    background-color var(--el-transition-duration-fast) ease;

  &:hover {
    color: var(--el-color-primary);
    border-color: var(--el-color-primary-light-5);
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 1px;
  }
}

@media (width <= 420px) {
  .text-icon-editor__top {
    flex-wrap: wrap;
  }
}

@media (prefers-reduced-motion: reduce) {
  .text-icon-editor__collapse,
  .text-icon-editor__preview-img,
  .text-icon-editor__radius-row,
  .text-icon-editor__shape-btn,
  .text-icon-editor__swatch,
  .text-icon-editor__swap-btn {
    transition-duration: 0ms;
  }
}
</style>
