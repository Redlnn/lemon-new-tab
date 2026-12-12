const EMPTY_FIELD_FACTOR = Math.sqrt(30) - Math.sqrt(-Math.log(0.35))

export function fieldGridSize(width: number, height: number, step: number) {
  return { cols: Math.ceil(width / step) + 2, rows: Math.ceil(height / step) + 2 }
}

/** Capture the visible field in screen coordinates. Field arrays are treated as read-only. */
export function snapshotField(
  from: Float32Array,
  to: Float32Array,
  mix: number,
  oldWidth: number,
  oldHeight: number,
  width: number,
  height: number,
  empty: number,
  step: number,
): Float32Array {
  if (oldWidth === width && oldHeight === height) {
    if (mix === 0) return from
    if (mix === 1) return to
  }
  const result = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const oldX = Math.min(x, oldWidth - 1),
        oldY = Math.min(y, oldHeight - 1)
      const oldIndex = oldY * oldWidth + oldX
      const value = from[oldIndex]! * (1 - mix) + to[oldIndex]! * mix
      const outside = Math.hypot(x - oldX, y - oldY) * step
      result[y * width + x] = outside ? Math.min(empty, value + outside) : value
    }
  }
  return result
}

export function snapshotResizedField(
  from: Float32Array,
  to: Float32Array,
  mix: number,
  oldWidth: number,
  oldHeight: number,
  width: number,
  height: number,
  sigma: number,
  step: number,
): Float32Array {
  return snapshotField(
    from,
    to,
    mix,
    oldWidth,
    oldHeight,
    width,
    height,
    sigma * EMPTY_FIELD_FACTOR,
    step,
  )
}
