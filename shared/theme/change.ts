import { mixLegacy } from './mix'
import {
  BLACK_COLOR,
  DARK_SELECTOR,
  EL_BG_COLOR_RGBA,
  Levels,
  LIGHT_SELECTOR,
  THEME_STYLE_ELEMENT_ID,
  WHITE_COLOR,
} from './token'
import {
  getOrCreateStyleElement,
  hex2rgba,
  isValidHexColor,
  normalizeTo6Hex,
  rgba2Hex,
} from './utils'

/**
 * 更换主题色
 * @param color HEX 格式的颜色值
 */
export function changeTheme(color: string) {
  const trimmedColor = color.trim()
  if (!isValidHexColor(trimmedColor)) {
    console.warn('[主题] 无效的主题色（需为 #RGB/#RGBA/#RRGGBB/#RRGGBBAA）:', color)
    return
  }

  const normalized = normalizeTo6Hex(color)
  const base = hex2rgba(normalized)
  const rule = (selector: string, light: Rgba, dark: Rgba) => {
    const prefix = '--el-color-primary'
    let css = `${selector} {\n  ${prefix}: ${normalized};\n`
    for (const level of Levels) {
      const mixed = mixLegacy(base, light, 100 - level * 10)
      css += `  ${prefix}-light-${level}: ${rgba2Hex(mixed)};\n`
    }
    return css + `  ${prefix}-dark-2: ${rgba2Hex(mixLegacy(base, dark, 80))};\n}`
  }
  getOrCreateStyleElement(THEME_STYLE_ELEMENT_ID).textContent =
    rule(LIGHT_SELECTOR, WHITE_COLOR, BLACK_COLOR) +
    '\n' +
    rule(DARK_SELECTOR, EL_BG_COLOR_RGBA, WHITE_COLOR)
}
