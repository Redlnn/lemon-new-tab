import { utf8Decoder, utf8Encoder } from '@/shared/json'

const prefix = 'data:image/svg+xml;base64,'
const marker = '<!--lemon-text-icon-->'
const encodedMarker = prefix + btoa(marker.slice(0, 18))
const hexColor = /^#[0-9a-f]{6}$/i

export type TextIconShape = 'rounded' | 'squircle'
export type TextIconColorMode = 'auto' | 'custom'

export const DEFAULT_TEXT_ICON_SHAPE: TextIconShape = 'rounded'
export const DEFAULT_TEXT_ICON_RADIUS = 24
export const MIN_TEXT_ICON_RADIUS = 0
export const MAX_TEXT_ICON_RADIUS = 50

/** Samsung One UI 风格的鹅卵石（超椭圆）路径，基于 0..100 坐标系。 */
export const SQUIRCLE_SVG_PATH =
  'M 50,0 C 10,0 0,10 0,50 C 0,90 10,100 50,100 C 90,100 100,90 100,50 C 100,10 90,0 50,0 Z'

export interface TextIconBackgroundOptions {
  color: string
  shape: TextIconShape
  /** 仅 shape === 'rounded' 时生效：0 为方形、1–49 为圆角矩形、50 为圆形。 */
  radius?: number
}

export interface TextIconData {
  text: string
  color?: string
  colorMode: TextIconColorMode
  background?: TextIconBackgroundOptions
}

export function clampTextIconRadius(radius?: number): number {
  if (typeof radius !== 'number' || !Number.isFinite(radius)) return DEFAULT_TEXT_ICON_RADIUS
  return Math.max(MIN_TEXT_ICON_RADIUS, Math.min(MAX_TEXT_ICON_RADIUS, Math.round(radius)))
}

/** 按 WCAG 相对亮度为背景色选择高对比度前景色。 */
export function pickContrastTextColor(bgHex: string): string {
  if (!hexColor.test(bgHex)) return '#ffffff'
  const r = Number.parseInt(bgHex.slice(1, 3), 16) / 255
  const g = Number.parseInt(bgHex.slice(3, 5), 16) / 255
  const b = Number.parseInt(bgHex.slice(5, 7), 16) / 255
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
  return luminance > 0.42 ? '#1f2329' : '#ffffff'
}

export function isTextIcon(icon?: string): boolean {
  return icon?.startsWith(encodedMarker) ?? false
}

export function hasTextIconBackground(icon?: string): boolean {
  if (!icon || !isTextIcon(icon)) return false
  try {
    return atob(icon.slice(prefix.length)).includes('data-role="bg"')
  } catch {
    return false
  }
}

function createBackgroundElement(
  ns: string | null,
  background: TextIconBackgroundOptions,
): Element {
  const { color, shape } = background
  if (shape === 'squircle') {
    const path = document.createElementNS(ns, 'path')
    path.setAttribute('d', SQUIRCLE_SVG_PATH)
    path.setAttribute('fill', color)
    path.setAttribute('data-role', 'bg')
    path.setAttribute('data-shape', 'squircle')
    return path
  }
  const radius = clampTextIconRadius(background.radius)
  const rect = document.createElementNS(ns, 'rect')
  rect.setAttribute('width', '100')
  rect.setAttribute('height', '100')
  rect.setAttribute('fill', color)
  rect.setAttribute('data-role', 'bg')
  rect.setAttribute('data-shape', 'rounded')
  if (radius > 0) {
    rect.setAttribute('rx', String(radius))
    rect.setAttribute('ry', String(radius))
  }
  rect.setAttribute('data-radius', String(radius))
  return rect
}

function computeFontSize(text: string, background?: TextIconBackgroundOptions): number {
  const len = Math.max(1, Array.from(text).length)
  if (!background) {
    return Math.min(78, 150 / len)
  }
  if (background.shape === 'squircle') {
    return Math.min(54, Math.round(76 / len))
  }
  const radius = clampTextIconRadius(background.radius)
  const t = Math.max(
    0,
    (radius - DEFAULT_TEXT_ICON_RADIUS) / (MAX_TEXT_ICON_RADIUS - DEFAULT_TEXT_ICON_RADIUS),
  )
  const maxSize = 58 - 4 * t
  const scale = 82 - 6 * t
  return Math.round(Math.min(maxSize, scale / len))
}

export function makeTextIcon(
  text: string,
  color: string,
  background?: TextIconBackgroundOptions,
  options?: { colorMode?: TextIconColorMode },
): string {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 100 100')
  const isAuto = options?.colorMode === 'auto'
  if (isAuto) {
    svg.setAttribute('data-color-mode', 'auto')
  }
  if (!isAuto && background && hexColor.test(background.color)) {
    svg.append(createBackgroundElement(svg.namespaceURI, background))
  }
  const label = document.createElementNS(svg.namespaceURI, 'text')
  label.setAttribute('x', '50')
  label.setAttribute('y', '50')
  label.setAttribute('dy', '.35em')
  label.setAttribute('text-anchor', 'middle')
  label.setAttribute('font-family', 'system-ui, sans-serif')
  label.setAttribute('font-weight', '600')
  label.setAttribute('font-size', String(computeFontSize(text, isAuto ? undefined : background)))
  label.setAttribute('fill', color)
  label.textContent = text
  svg.append(label)
  const bytes = utf8Encoder.encode(marker + new XMLSerializer().serializeToString(svg))
  return prefix + btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
}

function parseBackgroundElement(doc: Document): TextIconBackgroundOptions | undefined {
  const bg = doc.querySelector('[data-role="bg"]')
  if (!bg) return undefined
  const color = bg.getAttribute('fill')
  if (!color || !hexColor.test(color)) return undefined

  if (bg.getAttribute('data-shape') === 'squircle') {
    return { color, shape: 'squircle' }
  }
  const rawRadius = bg.getAttribute('data-radius')
  return {
    color,
    shape: 'rounded',
    radius: rawRadius !== null ? clampTextIconRadius(Number(rawRadius)) : DEFAULT_TEXT_ICON_RADIUS,
  }
}

export function readTextIcon(icon?: string): TextIconData | undefined {
  if (!icon || !isTextIcon(icon)) return
  try {
    const bytes = Uint8Array.from(atob(icon.slice(prefix.length)), (c) => c.charCodeAt(0))
    const source = utf8Decoder.decode(bytes)
    if (!source.startsWith(marker)) return
    const doc = new DOMParser().parseFromString(source, 'image/svg+xml')
    const svg = doc.documentElement
    const label = doc.querySelector('text')
    const color = label?.getAttribute('fill')
    const colorMode: TextIconColorMode =
      svg?.getAttribute('data-color-mode') === 'auto' ? 'auto' : 'custom'
    if (label?.textContent) {
      return {
        text: label.textContent,
        color: color && hexColor.test(color) ? color : undefined,
        colorMode,
        background: colorMode === 'auto' ? undefined : parseBackgroundElement(doc),
      }
    }
  } catch {
    return
  }
}
