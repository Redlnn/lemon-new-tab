/**
 * 校验是否为支持的 HEX 颜色格式：#RGB/#RGBA/#RRGGBB/#RRGGBBAA
 */
export function isValidHexColor(input: string): boolean {
  // 支持 #RGB, #RGBA, #RRGGBB, #RRGGBBAA
  return /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/.test(input)
}

/**
 * 将 #RGB/#RGBA 规范化为 #RRGGBB/#RRGGBBAA
 */
export function normalizeTo6Hex(color: string): string {
  if (color.length !== 4 && color.length !== 5) return color
  let expanded = '#'
  for (let i = 1; i < color.length; i++) expanded += color[i]! + color[i]!
  return expanded
}

export function hex2rgba(color: string): Rgba {
  const hex = normalizeTo6Hex(color).slice(1)
  return {
    r: Number.parseInt(hex.slice(0, 2), 16),
    g: Number.parseInt(hex.slice(2, 4), 16),
    b: Number.parseInt(hex.slice(4, 6), 16),
    a: hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) : 255,
  }
}

/**
 * 将 0-255 的数值转为 2 位 16 进制字符串
 */
function toHex(n: number): string {
  return Math.round(n).toString(16).padStart(2, '0')
}

export function rgba2Hex({ r, g, b, a }: Rgba): string {
  const hex = `#${toHex(r)}${toHex(g)}${toHex(b)}`

  // 如果 alpha 不是 255,添加 alpha 通道
  return a !== 255 ? `${hex}${toHex(a)}` : hex
}

export function getOrCreateStyleElement(id: string): HTMLStyleElement {
  let style = document.getElementById(id) as HTMLStyleElement | null
  if (!style) {
    style = document.createElement('style')
    style.id = id
    document.head.appendChild(style)
  }
  return style
}

const BOOT_PRIMARY_COLOR_KEYS = {
  light: 'lemon-primary-color:light',
  dark: 'lemon-primary-color:dark',
} as const

function writeBootPrimaryColor(key: string, color: string) {
  const trimmed = color.trim()
  if (!isValidHexColor(trimmed)) return
  const normalized = normalizeTo6Hex(trimmed)
  try {
    if (localStorage.getItem(key) !== normalized) {
      localStorage.setItem(key, normalized)
    }
  } catch {
    // 忽略存储写入失败。
  }
}

/**
 * 缓存浅/深色模式当前生效的主色，供 theme-init.js 首帧直接写入 --el-color-primary，
 * 避免启动进度条在加载主样式期间先显示默认黄再闪过 Element Plus 默认蓝。
 */
export function cacheBootPrimaryColors(light: string, dark = light) {
  if (typeof localStorage === 'undefined') return
  writeBootPrimaryColor(BOOT_PRIMARY_COLOR_KEYS.light, light)
  writeBootPrimaryColor(BOOT_PRIMARY_COLOR_KEYS.dark, dark)
}
