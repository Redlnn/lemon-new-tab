import { DynamicScheme, Hct, hexFromArgb, Variant } from '@material/material-color-utilities'

import { MonetScheme } from '@/shared/enums'
import { mixLegacy } from '@/shared/theme/mix'
import { BLACK_COLOR, WHITE_COLOR } from '@/shared/theme/token'
import { hex2rgba, rgba2Hex } from '@/shared/theme/utils'

import { rgbaFromArgb } from './helper'

export interface MonetPalette {
  cssLight: Record<string, string>
  cssDark: Record<string, string>
}

export interface MonetExtractionResult extends MonetPalette {
  sourceColor: number
}

const MONET_VARIANT_MAP: Record<MonetScheme, Variant> = {
  [MonetScheme.TonalSpot]: Variant.TONAL_SPOT,
  [MonetScheme.Neutral]: Variant.NEUTRAL,
  [MonetScheme.Vibrant]: Variant.VIBRANT,
  [MonetScheme.Expressive]: Variant.EXPRESSIVE,
}

const WARNING_LIGHT_HEX = '#835500'
const WARNING_DARK_HEX = '#ffb955'
const WARNING_LIGHT_RGBA = hex2rgba(WARNING_LIGHT_HEX)
const WARNING_DARK_RGBA = hex2rgba(WARNING_DARK_HEX)

function buildColorShades(base: Rgba, surfaceMix: Rgba, darkMix: Rgba, isLight: boolean) {
  return {
    // 88% 使实心按钮 hover 态下 onPrimary/onError 等前景色在浅/深模式均满足 >= 4.5:1 对比度
    3: rgba2Hex(mixLegacy(base, surfaceMix, 88)),
    5: rgba2Hex(mixLegacy(base, surfaceMix, isLight ? 50 : 40)),
    // 7/8/9 同时承载全局色彩容器底色，按浅/深模式收敛染色权重，避免深色高明度主色把底色拉灰
    7: rgba2Hex(mixLegacy(base, surfaceMix, isLight ? 17 : 16)),
    8: rgba2Hex(mixLegacy(base, surfaceMix, isLight ? 12 : 11)),
    9: rgba2Hex(mixLegacy(base, surfaceMix, isLight ? 7 : 6)),
    dark2: rgba2Hex(mixLegacy(base, darkMix, isLight ? 80 : 85)),
  }
}

function buildCssVars(scheme: DynamicScheme, mode: 'light' | 'dark') {
  const isLight = mode === 'light'
  const surfaceArgb = isLight ? scheme.surface : scheme.surfaceContainer
  const pageBgArgb = isLight ? scheme.surfaceContainerLow : scheme.surface
  const overlayBgArgb = isLight ? scheme.surfaceContainer : scheme.surfaceContainerHigh

  const surfaceRgba = rgbaFromArgb(surfaceArgb)
  const onSurfaceRgba = rgbaFromArgb(scheme.onSurface)
  const onSurfaceVariantRgba = rgbaFromArgb(scheme.onSurfaceVariant)
  const outlineRgba = rgbaFromArgb(scheme.outline)
  const outlineVariantRgba = rgbaFromArgb(scheme.outlineVariant)
  const darkMix = isLight ? BLACK_COLOR : WHITE_COLOR

  const pHex = hexFromArgb(scheme.primary)
  const sHex = hexFromArgb(scheme.tertiary)
  const wHex = isLight ? WARNING_LIGHT_HEX : WARNING_DARK_HEX
  const eHex = hexFromArgb(scheme.error)
  const iHex = hexFromArgb(scheme.secondary)

  const pShades = buildColorShades(rgbaFromArgb(scheme.primary), surfaceRgba, darkMix, isLight)
  const sShades = buildColorShades(rgbaFromArgb(scheme.tertiary), surfaceRgba, darkMix, isLight)
  const wShades = buildColorShades(
    isLight ? WARNING_LIGHT_RGBA : WARNING_DARK_RGBA,
    surfaceRgba,
    darkMix,
    isLight,
  )
  const eShades = buildColorShades(rgbaFromArgb(scheme.error), surfaceRgba, darkMix, isLight)
  const iShades = buildColorShades(rgbaFromArgb(scheme.secondary), surfaceRgba, darkMix, isLight)

  // 中性填充与边框跟随 MD 2025 中性色阶，避免深色 Vibrant/Expressive 中混入无色相冷灰块
  const fillColors = isLight
    ? {
        '--el-fill-color-blank': hexFromArgb(scheme.surfaceContainerLowest),
        '--el-fill-color-extra-light': hexFromArgb(scheme.surface),
        '--el-fill-color-lighter': hexFromArgb(scheme.surfaceContainerLow),
        '--el-fill-color-light': hexFromArgb(scheme.surfaceContainer),
        '--el-fill-color': hexFromArgb(scheme.surfaceContainerHigh),
        '--el-fill-color-dark': hexFromArgb(scheme.surfaceContainerHighest),
        '--el-fill-color-darker': hexFromArgb(scheme.surfaceDim),
      }
    : {
        '--el-fill-color-blank': hexFromArgb(scheme.surfaceContainer),
        '--el-fill-color-extra-light': hexFromArgb(scheme.surfaceContainerHigh),
        '--el-fill-color-lighter': hexFromArgb(scheme.surfaceContainerHighest),
        '--el-fill-color-light': hexFromArgb(scheme.surfaceBright),
        '--el-fill-color': rgba2Hex(mixLegacy(onSurfaceRgba, surfaceRgba, 14)),
        '--el-fill-color-dark': rgba2Hex(mixLegacy(onSurfaceRgba, surfaceRgba, 18)),
        '--el-fill-color-darker': rgba2Hex(mixLegacy(onSurfaceRgba, surfaceRgba, 22)),
      }

  const borderColors = {
    '--el-border-color-extra-light': rgba2Hex(mixLegacy(outlineVariantRgba, surfaceRgba, 40)),
    '--el-border-color-lighter': rgba2Hex(mixLegacy(outlineVariantRgba, surfaceRgba, 65)),
    '--el-border-color-light': rgba2Hex(mixLegacy(outlineVariantRgba, surfaceRgba, 85)),
    '--el-border-color': hexFromArgb(scheme.outlineVariant),
    '--el-border-color-dark': rgba2Hex(mixLegacy(outlineRgba, outlineVariantRgba, 45)),
    '--el-border-color-darker': rgba2Hex(mixLegacy(outlineRgba, outlineVariantRgba, 75)),
  }

  return {
    '--el-color-primary': pHex,
    '--el-color-primary-light-3': pShades[3],
    '--el-color-primary-light-5': pShades[5],
    '--el-color-primary-light-7': pShades[7],
    '--el-color-primary-light-8': pShades[8],
    '--el-color-primary-light-9': pShades[9],
    '--el-color-primary-dark-2': pShades.dark2,

    '--el-color-success': sHex,
    '--el-color-success-light-3': sShades[3],
    '--el-color-success-light-5': sShades[5],
    '--el-color-success-light-7': sShades[7],
    '--el-color-success-light-8': sShades[8],
    '--el-color-success-light-9': sShades[9],
    '--el-color-success-dark-2': sShades.dark2,

    '--el-color-warning': wHex,
    '--el-color-warning-light-3': wShades[3],
    '--el-color-warning-light-5': wShades[5],
    '--el-color-warning-light-7': wShades[7],
    '--el-color-warning-light-8': wShades[8],
    '--el-color-warning-light-9': wShades[9],
    '--el-color-warning-dark-2': wShades.dark2,

    '--el-color-danger': eHex,
    '--el-color-danger-light-3': eShades[3],
    '--el-color-danger-light-5': eShades[5],
    '--el-color-danger-light-7': eShades[7],
    '--el-color-danger-light-8': eShades[8],
    '--el-color-danger-light-9': eShades[9],
    '--el-color-danger-dark-2': eShades.dark2,

    '--el-color-error': eHex,
    '--el-color-error-light-3': eShades[3],
    '--el-color-error-light-5': eShades[5],
    '--el-color-error-light-7': eShades[7],
    '--el-color-error-light-8': eShades[8],
    '--el-color-error-light-9': eShades[9],
    '--el-color-error-dark-2': eShades.dark2,

    '--el-color-info': iHex,
    '--el-color-info-light-3': iShades[3],
    '--el-color-info-light-5': iShades[5],
    '--el-color-info-light-7': iShades[7],
    '--el-color-info-light-8': iShades[8],
    '--el-color-info-light-9': iShades[9],
    '--el-color-info-dark-2': iShades.dark2,

    // MD 2025 语义前景色：用于深色高亮实心按钮、开关滑块、选中态文字等，确保 >= 6:1 对比度
    '--le-on-primary': hexFromArgb(scheme.onPrimary),
    '--le-on-success': hexFromArgb(scheme.onTertiary),
    '--le-on-warning': isLight ? '#ffffff' : '#3e2800',
    '--le-on-danger': hexFromArgb(scheme.onError),
    '--le-on-info': hexFromArgb(scheme.onSecondary),

    // MD 2025 主题图标配色（类 Android Material You Monet 图标）
    '--le-monet-icon-bg': hexFromArgb(scheme.primaryContainer),
    '--le-monet-icon-fg': hexFromArgb(scheme.onPrimaryContainer),

    // MD 2025 官方表面容器梯级与选中态容器角色
    '--md-surface': hexFromArgb(scheme.surface),
    '--md-surface-container-lowest': hexFromArgb(scheme.surfaceContainerLowest),
    '--md-surface-container-low': hexFromArgb(scheme.surfaceContainerLow),
    '--md-surface-container': hexFromArgb(scheme.surfaceContainer),
    '--md-surface-container-high': hexFromArgb(scheme.surfaceContainerHigh),
    '--md-surface-container-highest': hexFromArgb(scheme.surfaceContainerHighest),
    '--md-secondary-container': hexFromArgb(scheme.secondaryContainer),
    '--md-on-secondary-container': hexFromArgb(scheme.onSecondaryContainer),

    '--el-bg-color': hexFromArgb(surfaceArgb),
    '--el-bg-color-page': hexFromArgb(pageBgArgb),
    '--el-bg-color-overlay': hexFromArgb(overlayBgArgb),

    ...fillColors,
    ...borderColors,

    '--el-text-color-primary': hexFromArgb(scheme.onSurface),
    '--el-text-color-regular': hexFromArgb(scheme.onSurfaceVariant),
    '--el-text-color-secondary': rgba2Hex(mixLegacy(onSurfaceVariantRgba, outlineRgba, 72)),
    '--el-text-color-placeholder': hexFromArgb(scheme.outline),
    '--el-text-color-disabled': rgba2Hex(mixLegacy(outlineRgba, surfaceRgba, 65)),
  }
}

export function buildMonetPalette(
  sourceColorArgb: number,
  scheme: MonetScheme = MonetScheme.TonalSpot,
  darkSourceColorArgb = sourceColorArgb,
): MonetPalette {
  const variant = MONET_VARIANT_MAP[scheme] ?? Variant.TONAL_SPOT
  const light = new DynamicScheme({
    sourceColorHct: Hct.fromInt(sourceColorArgb),
    variant,
    contrastLevel: 0,
    isDark: false,
    specVersion: '2025',
  })
  const dark = new DynamicScheme({
    sourceColorHct: Hct.fromInt(darkSourceColorArgb),
    variant,
    contrastLevel: 0,
    isDark: true,
    specVersion: '2025',
  })
  return {
    cssLight: buildCssVars(light, 'light'),
    cssDark: buildCssVars(dark, 'dark'),
  }
}
