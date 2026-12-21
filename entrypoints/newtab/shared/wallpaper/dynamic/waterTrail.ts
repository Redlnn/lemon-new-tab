import type { createActorTexture } from './actorTexture'

type ActorTexture = ReturnType<typeof createActorTexture>

export type WaterTrailScissorRect = {
  left: number
  top: number
  right: number
  bottom: number
}

export type WaterTrailFrame = {
  count: number
  bounds: readonly [number, number, number, number]
  scissorRects: readonly WaterTrailScissorRect[]
}

type TrailSegment = {
  x0: number
  y0: number
  x1: number
  y1: number
  start0: number
  start1: number
  strokeId: number
}

const MAX_SEGMENTS = 64
const MAX_AGE = 2.8
const WAVE_SPEED = 28
const MIN_FIRST_STEP = 4
const MIN_STEP = 10
const MAX_STEP = 22
const PAUSE_BREAK_AGE = 0.35
const TAIL_FADE_SEGMENTS = 6
const SCISSOR_CHUNK_SIZE = 6
const EMPTY_BOUNDS = [0, 0, 0, 0] as const
const EMPTY_RECTS: readonly WaterTrailScissorRect[] = []

/**
 * Shared GLSL wave-trail evaluator matching `doubleRingRipple`'s crisp double-line aesthetic.
 * Segments are stored as two texels each in an RGBA32F actor texture:
 * - texel `i * 2`:     (x0, y0, x1, y1)
 * - texel `i * 2 + 1`: (age0, age1, strokeId, tailFade)
 */
export const glslWaterTrailWave = `
float waterTrailWave(vec2 p, highp sampler2D trail, int count) {
  float wave = 0.0;
  float curStroke = -1.0;
  float minD1 = 1e6, age1 = 0.0, fade1 = 0.0;
  float minD2 = 1e6, age2 = 0.0, fade2 = 0.0;

  for (int i = 0; i < count; i++) {
    vec4 seg = texelFetch(trail, ivec2(i * 2, 0), 0);
    vec4 meta = texelFetch(trail, ivec2(i * 2 + 1, 0), 0);

    if (curStroke >= 0.0 && meta.z != curStroke) {
      float w1 = (1.0 - ss(0.8, 2.0, abs(minD1))) * exp(-age1 * 1.65) * fade1;
      float w2 = (1.0 - ss(0.6, 1.6, abs(minD2))) * exp(-age2 * 2.05) * 0.6 * fade2;
      wave = max(wave, max(w1, w2));
      minD1 = 1e6;
      minD2 = 1e6;
      fade1 = 0.0;
      fade2 = 0.0;
    }
    curStroke = meta.z;

    float rA1 = meta.x * ${WAVE_SPEED.toFixed(1)};
    float rB1 = meta.y * ${WAVE_SPEED.toFixed(1)};
    float margin = max(rA1, rB1) + 3.0;
    vec2 lo = min(seg.xy, seg.zw) - margin;
    vec2 hi = max(seg.xy, seg.zw) + margin;
    if (p.x < lo.x || p.x > hi.x || p.y < lo.y || p.y > hi.y) continue;

    vec2 pa = p - seg.xy;
    vec2 ba = seg.zw - seg.xy;
    float len = length(ba);
    if (len < 0.001) {
      float dist = length(pa);
      float d1 = dist - rA1;
      if (d1 < minD1) { minD1 = d1; age1 = meta.x; fade1 = meta.w; }
      float d2 = dist - rA1 * 0.6;
      if (d2 < minD2) { minD2 = d2; age2 = meta.x; fade2 = meta.w; }
      continue;
    }

    vec2 dir = ba / len;
    float along = dot(pa, dir);
    float across = abs(pa.x * dir.y - pa.y * dir.x);

    // Exact minimizing u in [0, 1] for f(u) = |p - mix(A, B, u)| - mix(rA, rB, u).
    float k1 = (rA1 - rB1) / len;
    float u1 = k1 >= 1.0 ? 0.0
      : k1 <= -1.0 ? 1.0
      : clamp((along - across * k1 * inversesqrt(max(1.0 - k1 * k1, 1e-4))) / len, 0.0, 1.0);
    float d1 = length(pa - ba * u1) - mix(rA1, rB1, u1);
    if (d1 < minD1) {
      minD1 = d1;
      age1 = mix(meta.x, meta.y, u1);
      fade1 = meta.w;
    }

    float rA2 = rA1 * 0.6;
    float rB2 = rB1 * 0.6;
    float k2 = k1 * 0.6;
    float u2 = k2 >= 1.0 ? 0.0
      : k2 <= -1.0 ? 1.0
      : clamp((along - across * k2 * inversesqrt(max(1.0 - k2 * k2, 1e-4))) / len, 0.0, 1.0);
    float d2 = length(pa - ba * u2) - mix(rA2, rB2, u2);
    if (d2 < minD2) {
      minD2 = d2;
      age2 = mix(meta.x, meta.y, u2);
      fade2 = meta.w;
    }
  }

  if (curStroke >= 0.0) {
    float w1 = (1.0 - ss(0.8, 2.0, abs(minD1))) * exp(-age1 * 1.65) * fade1;
    float w2 = (1.0 - ss(0.6, 1.6, abs(minD2))) * exp(-age2 * 2.05) * 0.6 * fade2;
    wave = max(wave, max(w1, w2));
  }
  return wave;
}`

export function createWaterTrail() {
  const segments: TrailSegment[] = []
  const bounds: [number, number, number, number] = [0, 0, 0, 0]
  const scissorRects: WaterTrailScissorRect[] = []
  let nextStrokeId = 0
  let activeStrokeId = 0
  let hasLast = false
  let strokeHasSegment = false
  let lastX = 0
  let lastY = 0
  let lastTime = 0
  let trimmedStrokeId = 0

  const beginStrokePoint = (x: number, y: number, time: number) => {
    activeStrokeId = ++nextStrokeId
    lastX = x
    lastY = y
    lastTime = time
    hasLast = true
    strokeHasSegment = false
  }

  const pushSegment = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    start0: number,
    start1: number,
    strokeId: number,
  ) => {
    segments.push({ x0, y0, x1, y1, start0, start1, strokeId })
    strokeHasSegment = true
    if (segments.length > MAX_SEGMENTS) {
      segments.splice(0, segments.length - MAX_SEGMENTS)
      trimmedStrokeId = segments[0]!.strokeId
    }
  }

  const startStroke = (
    x: number,
    y: number,
    time: number,
    isWater: (px: number, py: number) => boolean,
  ) => {
    activeStrokeId = ++nextStrokeId
    strokeHasSegment = false
    if (isWater(x, y)) {
      lastX = x
      lastY = y
      lastTime = time
      hasLast = true
    } else {
      hasLast = false
    }
  }

  return {
    start: startStroke,

    move(x: number, y: number, time: number, isWater: (px: number, py: number) => boolean) {
      if (!activeStrokeId) {
        startStroke(x, y, time, isWater)
        return
      }
      if (!hasLast) {
        if (isWater(x, y)) beginStrokePoint(x, y, time)
        return
      }
      const dx = x - lastX
      const dy = y - lastY
      const dist = Math.hypot(dx, dy)
      const minStep = strokeHasSegment ? MIN_STEP : MIN_FIRST_STEP
      if (dist < minStep) return

      // Pausing mid-drag lets the previous wake expand naturally, then starts a fresh bow wave.
      if (time - lastTime > PAUSE_BREAK_AGE) {
        activeStrokeId = ++nextStrokeId
        strokeHasSegment = false
        lastTime = time
      }

      const steps = Math.max(1, Math.ceil(dist / MAX_STEP))
      const startX = lastX
      const startY = lastY
      const startTime = lastTime

      for (let step = 1; step <= steps; step++) {
        const frac = step / steps
        const nx = startX + dx * frac
        const ny = startY + dy * frac
        const nt = startTime + (time - startTime) * frac
        if (!isWater(nx, ny)) {
          hasLast = false
          continue
        }
        if (!hasLast) {
          beginStrokePoint(nx, ny, nt)
          continue
        }
        pushSegment(lastX, lastY, nx, ny, lastTime, nt, activeStrokeId)
        lastX = nx
        lastY = ny
        lastTime = nt
      }
    },

    end() {
      activeStrokeId = 0
      hasLast = false
      strokeHasSegment = false
    },

    pack(now: number, texture: ActorTexture, buildScissorRects = false): WaterTrailFrame {
      let write = 0
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i]!
        if (now - seg.start1 < MAX_AGE) segments[write++] = seg
      }
      segments.length = write
      if (!write) return { count: 0, bounds: EMPTY_BOUNDS, scissorRects: EMPTY_RECTS }

      const data = texture.reserve(write * 2)
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      scissorRects.length = 0
      let chunkStroke = -1
      let chunkCount = 0
      let chunkRect: WaterTrailScissorRect | null = null

      let trimmedIndex = 0
      for (let i = 0; i < write; i++) {
        const seg = segments[i]!
        const age0 = Math.max(0, now - seg.start0)
        const age1 = Math.max(0, now - seg.start1)
        let fade = 1
        if (seg.strokeId === trimmedStrokeId) {
          if (trimmedIndex < TAIL_FADE_SEGMENTS) {
            fade = (trimmedIndex + 1) / (TAIL_FADE_SEGMENTS + 1)
          }
          trimmedIndex++
        }
        const offset = i * 8
        data[offset] = seg.x0
        data[offset + 1] = seg.y0
        data[offset + 2] = seg.x1
        data[offset + 3] = seg.y1
        data[offset + 4] = age0
        data[offset + 5] = age1
        data[offset + 6] = seg.strokeId
        data[offset + 7] = fade

        const margin = Math.max(age0, age1) * WAVE_SPEED + 4
        const left = Math.min(seg.x0, seg.x1) - margin
        const top = Math.min(seg.y0, seg.y1) - margin
        const right = Math.max(seg.x0, seg.x1) + margin
        const bottom = Math.max(seg.y0, seg.y1) + margin
        if (left < minX) minX = left
        if (top < minY) minY = top
        if (right > maxX) maxX = right
        if (bottom > maxY) maxY = bottom

        if (buildScissorRects) {
          if (!chunkRect || seg.strokeId !== chunkStroke || chunkCount >= SCISSOR_CHUNK_SIZE) {
            chunkRect = { left, top, right, bottom }
            scissorRects.push(chunkRect)
            chunkStroke = seg.strokeId
            chunkCount = 1
          } else {
            if (left < chunkRect.left) chunkRect.left = left
            if (top < chunkRect.top) chunkRect.top = top
            if (right > chunkRect.right) chunkRect.right = right
            if (bottom > chunkRect.bottom) chunkRect.bottom = bottom
            chunkCount++
          }
        }
      }

      texture.upload(write * 2)
      bounds[0] = minX
      bounds[1] = minY
      bounds[2] = maxX
      bounds[3] = maxY
      return { count: write, bounds, scissorRects: buildScissorRects ? scissorRects : EMPTY_RECTS }
    },
  }
}
