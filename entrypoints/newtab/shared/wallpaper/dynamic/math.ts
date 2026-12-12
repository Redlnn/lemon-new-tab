export function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t))
  return c * c * (3 - 2 * c)
}

export function smoothstep(a: number, b: number, x: number): number {
  return smoothstep01((x - a) / (b - a))
}

export function easeInOutQuad(t: number): number {
  const c = Math.max(0, Math.min(1, t))
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2
}

export function sampleGrid(
  values: Float32Array,
  cols: number,
  rows: number,
  step: number,
  x: number,
  y: number,
): number {
  const gx = Math.max(0, Math.min(cols - 1, x / step))
  const gy = Math.max(0, Math.min(rows - 1, y / step))
  const x0 = Math.min(cols - 2, Math.max(0, gx | 0))
  const y0 = Math.min(rows - 2, Math.max(0, gy | 0))
  const fx = gx - x0
  const fy = gy - y0
  const i = y0 * cols + x0
  const a = values[i]! * (1 - fx) + values[i + 1]! * fx
  const b = values[i + cols]! * (1 - fx) + values[i + cols + 1]! * fx
  return a * (1 - fy) + b * fy
}

export function sampleBlendedField(
  from: Float32Array,
  to: Float32Array,
  mix: number,
  sample: (field: Float32Array, x: number, y: number) => number,
  x: number,
  y: number,
): number {
  if (mix === 0) return sample(from, x, y)
  if (mix === 1) return sample(to, x, y)
  return sample(from, x, y) * (1 - mix) + sample(to, x, y) * mix
}
