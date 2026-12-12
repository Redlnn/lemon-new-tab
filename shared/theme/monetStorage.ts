import { storage } from '#imports'

import { getOrCreateStyleElement } from './utils'

export interface MonetColors {
  cssLight: Record<string, string>
  cssDark: Record<string, string>
  timestamp: number
  sourceKey?: string
}

// 使用 wxt storage 存储莫奈颜色
const monetColorsStorage = storage.defineItem<MonetColors | null>('local:monetColors', {
  fallback: null,
})

/**
 * 保存莫奈颜色到 storage
 */
export async function saveMonetColors(
  cssLight: Record<string, string>,
  cssDark: Record<string, string>,
  sourceKey?: string,
) {
  await monetColorsStorage.setValue({
    cssLight,
    cssDark,
    timestamp: Date.now(),
    sourceKey,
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

  if (!colors) {
    // 如果没有颜色数据，移除 monet 样式
    const styleTag = document.getElementById(STYLE_ID)
    if (styleTag) styleTag.textContent = ''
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

  styleTag.textContent = `html.monet{${toCssText(colors.cssLight)}}html.dark.monet{${toCssText(colors.cssDark)}}`
}
