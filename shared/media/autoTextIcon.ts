import { normalizeUrlForDedup } from '@/shared/url'

interface AutoTextIconColorPair {
  readonly light: string
  readonly dark: string
}

export interface AutoTextIconPresentation {
  text: string
  lightColor: string
  darkColor: string
  scale: number
}

/** 12 组去脏色精选色盘：浅色模式采用高对比宝石色调，深色与暗色毛玻璃底采用高明度柔和色。 */
const AUTO_TEXT_ICON_PALETTE: readonly AutoTextIconColorPair[] = [
  { light: '#dc4c4c', dark: '#ff7a7a' },
  { light: '#d96b27', dark: '#ffa057' },
  { light: '#c27803', dark: '#fbbf24' },
  { light: '#168a5c', dark: '#4ade80' },
  { light: '#0d8a8a', dark: '#2dd4bf' },
  { light: '#0284c7', dark: '#38bdf8' },
  { light: '#2563eb', dark: '#60a5fa' },
  { light: '#4f46e5', dark: '#818cf8' },
  { light: '#7c3aed', dark: '#a78bfa' },
  { light: '#a21caf', dark: '#e879f9' },
  { light: '#db2777', dark: '#f472b6' },
  { light: '#be123c', dark: '#fb7185' },
] as const

const LEADING_INVISIBLE_RE = /^[\s\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]+/u

/** 清理开头空白与零宽方向符等不可见控制字符（如 U+200E）及尾部空白。 */
function cleanIconText(input?: string): string {
  return input ? input.replace(LEADING_INVISIBLE_RE, '').trimEnd() : ''
}

export function extractTextIconInitial(title?: string): string {
  const cleaned = cleanIconText(title)
  return cleaned ? (Array.from(cleaned)[0] ?? '') : ''
}

function hashSeed(input: string): number {
  let hash = 2166136261
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/** 按站点规范化域名（无域名时回落标题）稳定映射到精选色盘，保证跨刷新、多视图颜色一致。 */
export function pickAutoTextIconColor(url?: string, title?: string): AutoTextIconColorPair {
  const normalizedUrl = url ? normalizeUrlForDedup(url) : ''
  const host = normalizedUrl.split('/')[0] ?? ''
  const seed = host || cleanIconText(title).toLowerCase() || 'lemon'
  const index = hashSeed(seed) % AUTO_TEXT_ICON_PALETTE.length
  return AUTO_TEXT_ICON_PALETTE[index]!
}

export const MAX_TEXT_ICON_LENGTH = 8

/** 相对单字符基准字号的缩放因子，确保 1–8 字符均适配不同尺寸容器。 */
function getAutoTextIconScale(text: string): number {
  const len = Math.max(1, Array.from(text).length)
  if (len === 1) return 1
  if (len === 2) return 0.72
  if (len === 3) return 0.56
  return Math.max(0.34, Math.round((1.65 / len) * 100) / 100)
}

export function buildAutoTextIconPresentation(
  url?: string,
  title?: string,
  explicitText?: string,
): AutoTextIconPresentation | null {
  const text =
    cleanIconText(explicitText) ||
    extractTextIconInitial(title) ||
    extractTextIconInitial(url ? normalizeUrlForDedup(url) : '')
  if (!text) return null
  const palette = pickAutoTextIconColor(url, title)
  return {
    text,
    lightColor: palette.light,
    darkColor: palette.dark,
    scale: getAutoTextIconScale(text),
  }
}

export function autoTextIconCssVars(
  data: AutoTextIconPresentation | null | undefined,
): Record<string, string> | undefined {
  if (!data) return undefined
  return {
    '--auto-icon-light': data.lightColor,
    '--auto-icon-dark': data.darkColor,
    '--auto-text-scale': String(data.scale),
  }
}
