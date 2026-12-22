import { defineStorageItem } from '@platform/storage'

import type { MonetScheme } from '@/shared/enums'

import { cacheBootPrimaryColors, getOrCreateStyleElement } from './utils'

export const MONET_SPEC_VERSION = '2025' as const
export const MONET_PALETTE_VERSION = 2 as const

export interface MonetColors {
  cssLight: Record<string, string>
  cssDark: Record<string, string>
  timestamp: number
  sourceKey?: string
  sourceColor?: number
  scheme?: MonetScheme
  specVersion?: typeof MONET_SPEC_VERSION
  paletteVersion?: number
}

export interface MonetColorsMeta {
  sourceKey?: string
  sourceColor?: number
  scheme?: MonetScheme
  specVersion?: typeof MONET_SPEC_VERSION
  paletteVersion?: number
}

export interface MonetPageBgColors {
  light: string
  dark: string
}

let currentMonetPageBg: MonetPageBgColors | null = null
const monetPageBgListeners = new Set<(colors: MonetPageBgColors | null) => void>()

export function getAppliedMonetPageBg(): MonetPageBgColors | null {
  return currentMonetPageBg
}

export function subscribeMonetPageBg(listener: (colors: MonetPageBgColors | null) => void) {
  monetPageBgListeners.add(listener)
  return () => {
    monetPageBgListeners.delete(listener)
  }
}

function updateAppliedMonetPageBg(colors: MonetColors | null) {
  const light = colors?.cssLight['--el-bg-color-page']
  const dark = colors?.cssDark['--el-bg-color-page']
  const next = light && dark ? { light, dark } : null
  if (currentMonetPageBg?.light === next?.light && currentMonetPageBg?.dark === next?.dark) return
  currentMonetPageBg = next
  for (const listener of monetPageBgListeners) listener(next)
}

// 使用 wxt storage 存储莫奈颜色
const monetColorsStorage = defineStorageItem<MonetColors | null>('local:monetColors', {
  fallback: null,
})

/**
 * 保存莫奈颜色到 storage
 */
export async function saveMonetColors(
  cssLight: Record<string, string>,
  cssDark: Record<string, string>,
  meta: MonetColorsMeta = {},
) {
  await monetColorsStorage.setValue({
    cssLight,
    cssDark,
    timestamp: Date.now(),
    ...meta,
  })
}

/**
 * 从 storage 读取莫奈颜色
 */
export async function getMonetColors(): Promise<MonetColors | null> {
  return await monetColorsStorage.getValue()
}

/**
 * 应用已存储的莫奈颜色到当前页面
 * 适用于 popup 等无法直接从图片提取颜色的场景
 */
export function applyStoredMonetColors(colors: MonetColors | null) {
  const STYLE_ID = 'monet'
  updateAppliedMonetPageBg(colors)

  if (!colors) {
    // 如果没有颜色数据，移除 monet 样式
    const styleTag = document.getElementById(STYLE_ID)
    if (styleTag && styleTag.textContent) styleTag.textContent = ''
    return
  }

  const styleTag = getOrCreateStyleElement(STYLE_ID)

  const toCssText = (vars: Record<string, string>) => {
    let result = ''
    for (const k in vars) {
      result += `${k}: ${vars[k]};`
    }
    return result
  }

  const cssText = `html.monet,html.light.monet{${toCssText(colors.cssLight)}}html.dark.monet{${toCssText(colors.cssDark)}}`
  if (styleTag.textContent !== cssText) {
    styleTag.textContent = cssText
  }

  const primaryLight = colors.cssLight['--el-color-primary']
  const primaryDark = colors.cssDark['--el-color-primary']
  if (primaryLight && primaryDark) {
    cacheBootPrimaryColors(primaryLight, primaryDark)
  }
}
