export type Rgb = [number, number, number]

export interface AuraHarmonySeed {
  baseHue: number
  baseChroma: number
  hues: [number, number, number, number]
  chromas: [number, number, number, number]
  seedHex: string
}

export function clamp01(v: number) {
  return Math.max(0, Math.min(1, v))
}

export function wrapHue(h: number) {
  return ((h % 360) + 360) % 360
}

export function hslToRgb(h: number, s: number, l: number): Rgb {
  const hn = wrapHue(h) / 360
  const sn = clamp01(s)
  const ln = clamp01(l)
  if (sn === 0) return [ln, ln, ln]
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn
  const p = 2 * ln - q
  const hue2rgb = (t: number) => {
    const v = t < 0 ? t + 1 : t > 1 ? t - 1 : t
    if (v < 1 / 6) return p + (q - p) * 6 * v
    if (v < 0.5) return q
    if (v < 2 / 3) return p + (q - p) * (2 / 3 - v) * 6
    return p
  }
  return [hue2rgb(hn + 1 / 3), hue2rgb(hn), hue2rgb(hn - 1 / 3)]
}

function rgbToHex([r, g, b]: Rgb): string {
  const toByte = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * 255)))
      .toString(16)
      .padStart(2, '0')
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`
}

function createRandomAuraHarmony(): AuraHarmonySeed {
  const baseHue = Math.random() * 360
  const roll = Math.random()
  const dir = Math.random() < 0.5 ? 1 : -1
  let hues: [number, number, number, number]
  if (roll < 0.45) {
    hues = [
      wrapHue(baseHue + dir * (145 + Math.random() * 30)),
      wrapHue(baseHue),
      wrapHue(baseHue - dir * (28 + Math.random() * 22)),
      wrapHue(baseHue + dir * (36 + Math.random() * 24)),
    ]
  } else if (roll < 0.78) {
    hues = [
      wrapHue(baseHue - dir * (36 + Math.random() * 20)),
      wrapHue(baseHue),
      wrapHue(baseHue + dir * (42 + Math.random() * 24)),
      wrapHue(baseHue + dir * (96 + Math.random() * 28)),
    ]
  } else {
    hues = [
      wrapHue(baseHue),
      wrapHue(baseHue + 92 + Math.random() * 22),
      wrapHue(baseHue + 185 + Math.random() * 22),
      wrapHue(baseHue + 275 + Math.random() * 22),
    ]
  }
  const chromas: [number, number, number, number] = [
    0.35 + Math.random() * 0.55,
    0.45 + Math.random() * 0.45,
    0.35 + Math.random() * 0.5,
    0.35 + Math.random() * 0.5,
  ]
  const baseChroma = clamp01(0.45 + chromas[1] * 0.45)
  return {
    baseHue,
    baseChroma,
    hues,
    chromas,
    seedHex: rgbToHex(hslToRgb(baseHue, baseChroma, 0.52)),
  }
}

let sessionSeed: AuraHarmonySeed | null = null

/** 每个标签页会话生成一次随机协调色板，供流光渲染与 UI 莫奈取色共用，不引入着色器分包。 */
export function getAuraSessionSeed(): AuraHarmonySeed {
  sessionSeed ??= createRandomAuraHarmony()
  return sessionSeed
}
