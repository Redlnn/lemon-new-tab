import { defaultSettings, useSettingsStore } from '@/shared/settings'
import { BLUR_RANGE, TRANSPARENCY_RANGE } from '@/shared/settings/constraints'
import { cacheBootPrimaryColors, changeTheme, toggleDocumentClass } from '@/shared/theme'

import {
  prefersReducedMotion,
  prefersReducedTransparency,
  setReducedMotionIgnored,
  setReducedTransparencyIgnored,
} from '@newtab/shared/motion'

type Surface = 'bookmark' | 'dialog' | 'searchBar' | 'quickLinks' | 'yiyan' | 'actionBtns'
type TransparencyRule = [
  suffix: string,
  defaultPercent: number,
  maxPercent?: number,
  offset?: number,
]
type SurfaceStyle = {
  key: Surface
  prefix: string
  transparency: TransparencyRule[]
  blur: [suffix: string, defaultPixels?: number][]
}

const surfaces: SurfaceStyle[] = [
  { key: 'bookmark', prefix: 'bookmark', transparency: [['menu', 30]], blur: [['menu']] },
  {
    key: 'dialog',
    prefix: 'dialog',
    transparency: [
      ['settings-back', 20],
      ['settings-back-hover', 15],
      ['settings-items', 20],
      ['settings-option-background', 25],
      ['secondary', 20],
      ['settings-group', 50],
      ['menu', 30],
      ['settings-menu-hover', 45],
      ['settings-menu-active', 30, 80, -10],
      ['settings-option', 35],
    ],
    blur: [['secondary'], ['backtop', 3]],
  },
  {
    key: 'searchBar',
    prefix: 'search',
    transparency: [
      ['hover', 35],
      ['focus', 20],
      ['subtle', 60],
      ['menu', 30],
      ['menu-active', 20],
    ],
    blur: [['menu'], ['suggestion', 30]],
  },
  {
    key: 'quickLinks',
    prefix: 'quick-links',
    transparency: [
      ['hover', 30],
      ['strong', 20],
      ['subtle', 80, TRANSPARENCY_RANGE[1]],
      ['tooltip', 50],
    ],
    blur: [['tooltip'], ['launchpad', BLUR_RANGE[1]]],
  },
  { key: 'yiyan', prefix: 'yiyan', transparency: [['control', 60]], blur: [] },
  {
    key: 'actionBtns',
    prefix: 'action-btns',
    transparency: [
      ['hover', 60],
      ['menu', 20],
    ],
    blur: [['menu', 10]],
  },
]

function roundedWithin(value: number, max: number) {
  return Math.round(Math.min(max, Math.max(0, value)) * 100) / 100
}

function setTransparency(name: string, value: number) {
  document.documentElement.style.setProperty(`--le-${name}-transparency`, `${value}%`)
}

function setBlur(name: string, value: number) {
  document.documentElement.style.setProperty(`--le-${name}-backdrop-blur`, `${value}px`)
}

const QUICK_LINK_MENU_MAX_RADIUS = 20
function applyGlobalBorderRadius(value: number) {
  document.documentElement.style.setProperty('--le-radius-base', `${Math.round(value)}px`)
}

function applyQuickLinkMenuBorderRadius(iconSize: number, iconBorderRadius: number) {
  const radius = Math.min(
    QUICK_LINK_MENU_MAX_RADIUS,
    Math.max(0, Math.round((iconSize * iconBorderRadius) / 100)),
  )
  document.documentElement.style.setProperty('--le-quick-link-menu-border-radius', `${radius}px`)
}

const ACTION_BTN_SIZE = 33
const ACTION_BTN_CONTAINER_PADDING = 5
const ACTION_BTN_MENU_PADDING = 8

function setActionBtnBorderRadiusVariable(name: string, value: number) {
  document.documentElement.style.setProperty(name, `${value}px`)
}

function applyActionBtnBorderRadius(value: number) {
  const buttonRadius = Math.round((ACTION_BTN_SIZE * value) / 100)
  const containerRadius = buttonRadius + ACTION_BTN_CONTAINER_PADDING
  setActionBtnBorderRadiusVariable('--le-action-btn-border-radius', buttonRadius)
  setActionBtnBorderRadiusVariable('--le-action-btn-container-border-radius', containerRadius)
  setActionBtnBorderRadiusVariable(
    '--le-action-btn-menu-item-border-radius',
    Math.max(0, containerRadius - ACTION_BTN_MENU_PADDING),
  )
}

/**
 * 监听主题与外观相关设置变化，自动应用 CSS 类和主题色。
 * 应在 App.vue setup 中调用一次。
 */
export function useThemeWatcher() {
  const settings = useSettingsStore()

  watch(
    () => settings.perf.ignoreReducedMotion,
    (ignored) => setReducedMotionIgnored(ignored),
    { immediate: true, flush: 'sync' },
  )

  watch(
    () => settings.perf.ignoreReducedTransparency,
    (ignored) => setReducedTransparencyIgnored(ignored),
    { immediate: true, flush: 'sync' },
  )

  watch(prefersReducedMotion, (reduced) => toggleDocumentClass('reduced-motion', reduced), {
    immediate: true,
  })

  watch(
    prefersReducedTransparency,
    (reduced) => toggleDocumentClass('reduced-transparency', reduced),
    { immediate: true },
  )

  const dialogTransparencyEnabled = computed(
    () =>
      !prefersReducedTransparency.value &&
      settings.perf.dialog.transparent &&
      settings.perf.dialog.transparency > 0,
  )

  watch(
    () => settings.theme.primaryColor,
    (color) => {
      if (color === null) return
      changeTheme(color)
      if (!settings.theme.monetColor) {
        cacheBootPrimaryColors(color)
      }
    },
  )

  watch(
    () => settings.theme.colorfulMode && !settings.theme.monetColor,
    (colorful) => {
      toggleDocumentClass('colorful', colorful)
    },
    { immediate: true },
  )

  watch(() => settings.layout.globalBorderRadius, applyGlobalBorderRadius, {
    immediate: true,
  })

  watch(() => settings.layout.actionBtnBorderRadius, applyActionBtnBorderRadius, {
    immediate: true,
  })
  watch(
    () => [settings.quickLinks.iconSize, settings.quickLinks.iconBorderRadius] as const,
    ([iconSize, iconBorderRadius]) => applyQuickLinkMenuBorderRadius(iconSize, iconBorderRadius),
    { immediate: true },
  )

  watch(
    dialogTransparencyEnabled,
    (enabled) => toggleDocumentClass('dialog-transparent', enabled),
    {
      immediate: true,
    },
  )

  watch(
    [dialogTransparencyEnabled, () => settings.perf.dialog.blur],
    ([transparent, blur]) => {
      toggleDocumentClass('dialog-acrylic', transparent && blur)
    },
    { immediate: true },
  )

  for (const { key, prefix, transparency, blur } of surfaces) {
    const defaults = defaultSettings.perf[key]
    const enabledTransparency = () => {
      if (prefersReducedTransparency.value) return 0
      const config = settings.perf[key]
      return config.transparent ? config.transparency : 0
    }
    watch(
      enabledTransparency,
      (value) => {
        setTransparency(prefix, value)
        for (const [suffix, childDefault, max = 80, offset = 0] of transparency) {
          const base = defaults.transparency + offset
          const adjusted = value + offset
          const derived =
            adjusted <= base ? (adjusted * childDefault) / base : adjusted + childDefault - base
          setTransparency(`${prefix}-${suffix}`, roundedWithin(derived, max))
        }
      },
      { immediate: true },
    )

    watch(
      () => {
        const config = settings.perf[key]
        return enabledTransparency() > 0 && config.blur ? config.blurIntensity : 0
      },
      (value) => {
        setBlur(prefix, value)
        for (const [suffix, childDefault] of blur) {
          const derived =
            childDefault === undefined
              ? value
              : roundedWithin(
                  defaults.blurIntensity > 0
                    ? (value * childDefault) / defaults.blurIntensity
                    : value,
                  BLUR_RANGE[1],
                )
          setBlur(`${prefix}-${suffix}`, derived)
        }
      },
      { immediate: true },
    )
  }
}
