import { MonetScheme } from '@/shared/enums'

import {
  canvasViewportSize,
  MAX_FRAME_DELTA_SECONDS,
  setCanvasViewportStyle,
} from '../dynamic/viewport'
import { createSceneContext, createSceneProgram, fullscreenUvVertexShader } from '../dynamic/webgl'

import {
  clamp01,
  getAuraSessionSeed,
  hslToRgb,
  wrapHue,
  type AuraHarmonySeed,
  type Rgb,
} from './auraSession'
import { auraFragmentShader } from './auraShaders'

export interface AuraOptions {
  orbCount: number
  speed: number
}

const MONET_SCHEME_SPEC: Record<
  MonetScheme,
  { offsets: [number, number, number, number]; scales: [number, number, number, number] }
> = {
  [MonetScheme.TonalSpot]: { offsets: [58, 0, -32, 24], scales: [0.78, 1, 0.68, 0.72] },
  [MonetScheme.Neutral]: { offsets: [26, 0, -22, 14], scales: [0.42, 0.52, 0.38, 0.44] },
  [MonetScheme.Vibrant]: { offsets: [68, 0, -36, 28], scales: [0.9, 1.05, 0.82, 0.85] },
  [MonetScheme.Expressive]: { offsets: [135, 0, -48, 52], scales: [0.92, 1.05, 0.85, 0.88] },
}

function deriveMonetHarmony(seed: AuraHarmonySeed, scheme: MonetScheme): AuraHarmonySeed {
  const { offsets, scales } = MONET_SCHEME_SPEC[scheme]
  const h = seed.baseHue
  const c = Math.max(0.18, Math.min(0.95, seed.baseChroma))
  return {
    ...seed,
    hues: [
      wrapHue(h + offsets[0]),
      wrapHue(h + offsets[1]),
      wrapHue(h + offsets[2]),
      wrapHue(h + offsets[3]),
    ],
    chromas: [
      Math.min(1, c * scales[0]),
      Math.min(1, c * scales[1]),
      Math.min(1, c * scales[2]),
      Math.min(1, c * scales[3]),
    ],
  }
}

function buildAuraPalette(
  seed: AuraHarmonySeed,
  night: boolean,
): { base: Rgb; orbs: [Rgb, Rgb, Rgb, Rgb] } {
  const [h0, h1, h2, h3] = seed.hues
  const [c0, c1, c2, c3] = seed.chromas
  if (night) {
    return {
      base: hslToRgb(h1, 0.22, 0.068),
      orbs: [
        hslToRgb(h0, clamp01(0.46 + c0 * 0.22), 0.28),
        hslToRgb(h1, clamp01(0.5 + c1 * 0.24), 0.3),
        hslToRgb(h2, clamp01(0.48 + c2 * 0.2), 0.26),
        hslToRgb(h3, clamp01(0.45 + c3 * 0.22), 0.27),
      ],
    }
  }
  return {
    base: hslToRgb(h1, 0.2, 0.945),
    orbs: [
      hslToRgb(h0, clamp01(0.56 + c0 * 0.2), 0.81),
      hslToRgb(h1, clamp01(0.54 + c1 * 0.22), 0.82),
      hslToRgb(h2, clamp01(0.5 + c2 * 0.18), 0.8),
      hslToRgb(h3, clamp01(0.52 + c3 * 0.2), 0.81),
    ],
  }
}

const toLinear = (v: number) => Math.pow(Math.max(0, v), 2.2)

export function createAuraScene(canvas: HTMLCanvasElement, disableEntrance = false) {
  const gl = createSceneContext(canvas)
  const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
  const { program, uniforms } = createSceneProgram(gl, fullscreenUvVertexShader, auraFragmentShader)
  const vao = gl.createVertexArray()

  const sessionHarmony = getAuraSessionSeed()
  const s0 = Math.random() * 6.283
  const s1 = Math.random() * 6.283
  const s2 = Math.random() * 6.283
  const s3 = Math.random() * 6.283

  let scale = 1
  let lastTime = 0
  let flowTime = 0
  let entranceElapsed = disableEntrance ? 2 : 0
  let nightSmooth = -1
  let prevNight: boolean | null = null
  let prevMonetColor = false
  let prevMonetScheme: MonetScheme | null = null
  let initializedColors = false

  let targetBase: Rgb = [0.06, 0.08, 0.13]
  const curBase: Rgb = [0.06, 0.08, 0.13]
  let targetOrbs: [Rgb, Rgb, Rgb, Rgb] = [
    [0.45, 0.35, 0.18],
    [0.18, 0.28, 0.56],
    [0.12, 0.32, 0.44],
    [0.34, 0.2, 0.46],
  ]
  const curOrbs: [Rgb, Rgb, Rgb, Rgb] = [
    [0.45, 0.35, 0.18],
    [0.18, 0.28, 0.56],
    [0.12, 0.32, 0.44],
    [0.34, 0.2, 0.46],
  ]
  const orbWeights = [1, 1, 1, 0]

  const baseLinBuf = new Float32Array(3)
  const orbLinBuf = new Float32Array(12)
  const orbPosBuf = new Float32Array(16)
  const orbShapeBuf = new Float32Array(16)

  const applyViewport = () => {
    // 弥散低频光晕无需 2x 超采样，1.25x 上限即可丝滑且极低功耗；
    // 光球坐标按整幅画布归一化分布，实时紧贴容器尺寸可避免 256px 缓冲桶导致的缩放回弹。
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25)
    const next = canvasViewportSize(canvas, dpr, scale, true, maxTextureSize)
    const changed =
      canvas.width !== next.width || canvas.height !== next.height || scale !== next.scale
    scale = next.scale
    if (canvas.width !== next.width) canvas.width = next.width
    if (canvas.height !== next.height) canvas.height = next.height
    setCanvasViewportStyle(canvas, scale)
    gl.viewport(0, 0, canvas.width, canvas.height)
    return changed
  }

  applyViewport()

  return {
    isContextLost: () => gl.isContextLost(),
    isEntranceDone: () => entranceElapsed >= 1.4,
    resizeViewport: () => applyViewport(),
    resize() {
      applyViewport()
    },
    draw(
      time: number,
      options: AuraOptions,
      night: boolean,
      monetColor: boolean,
      monetScheme: MonetScheme,
    ) {
      if (gl.isContextLost()) return
      const dt = lastTime ? Math.min(Math.max(time - lastTime, 0), MAX_FRAME_DELTA_SECONDS) : 0
      lastTime = time
      flowTime += dt * options.speed
      entranceElapsed += dt

      const effectiveScheme = monetColor ? monetScheme : null
      if (
        prevNight !== night ||
        prevMonetColor !== monetColor ||
        prevMonetScheme !== effectiveScheme
      ) {
        prevNight = night
        prevMonetColor = monetColor
        prevMonetScheme = effectiveScheme
        const seed = monetColor ? deriveMonetHarmony(sessionHarmony, monetScheme) : sessionHarmony
        const pal = buildAuraPalette(seed, night)
        targetBase = pal.base
        targetOrbs = pal.orbs
        if (!initializedColors) {
          initializedColors = true
          curBase[0] = pal.base[0]
          curBase[1] = pal.base[1]
          curBase[2] = pal.base[2]
          for (let i = 0; i < 4; i++) {
            curOrbs[i]![0] = pal.orbs[i]![0]
            curOrbs[i]![1] = pal.orbs[i]![1]
            curOrbs[i]![2] = pal.orbs[i]![2]
            orbWeights[i] = i < options.orbCount ? 1 : 0
          }
        }
      }

      const targetNight = night ? 1 : 0
      const blend = dt > 0 ? 1 - Math.exp(-dt * 3.2) : 1
      if (nightSmooth < 0) nightSmooth = targetNight
      else nightSmooth += (targetNight - nightSmooth) * blend

      for (let c = 0; c < 3; c++) {
        const nextB = curBase[c]! + (targetBase[c]! - curBase[c]!) * blend
        curBase[c] = nextB
        baseLinBuf[c] = toLinear(nextB)
      }
      for (let i = 0; i < 4; i++) {
        const cur = curOrbs[i]!
        const tgt = targetOrbs[i]!
        const base = i * 3
        for (let c = 0; c < 3; c++) {
          const next = cur[c]! + (tgt[c]! - cur[c]!) * blend
          cur[c] = next
          orbLinBuf[base + c] = toLinear(next)
        }
        const tw = i < options.orbCount ? 1 : 0
        orbWeights[i] = orbWeights[i]! + (tw - orbWeights[i]!) * blend
      }

      const entRaw = Math.min(1, entranceElapsed / 1.4)
      const entrance = 1 - Math.pow(1 - entRaw, 2.6)
      const aspect = canvas.width / Math.max(1, canvas.height)
      const t = flowTime

      // 直接写入类型化数组，避免每帧创建临时对象触发 GC
      orbPosBuf[0] =
        (-0.28 + 0.22 * Math.sin(t * 0.24 + s0) + 0.09 * Math.cos(t * 0.145 + s1)) * aspect
      orbPosBuf[1] = -0.2 + 0.22 * Math.cos(t * 0.205 + s0 * 1.3)
      orbPosBuf[2] = 0.48 + 0.12 * Math.sin(t * 0.31 + s0) + 0.05 * Math.cos(t * 0.19 + s2)
      orbPosBuf[3] = t * 0.18 + s0

      orbPosBuf[4] =
        (0.3 + 0.2 * Math.cos(t * 0.215 + s1) + 0.08 * Math.sin(t * 0.132 + s2)) * aspect
      orbPosBuf[5] = -0.1 + 0.24 * Math.sin(t * 0.185 + s1 * 0.9)
      orbPosBuf[6] = 0.51 + 0.13 * Math.cos(t * 0.26 + s1) + 0.04 * Math.sin(t * 0.17 + s3)
      orbPosBuf[7] = -t * 0.16 + s1

      orbPosBuf[8] =
        (0.06 + 0.3 * Math.sin(t * 0.175 + s2) + 0.09 * Math.cos(t * 0.118 + s0)) * aspect
      orbPosBuf[9] = 0.3 + 0.17 * Math.cos(t * 0.225 + s2 * 1.1)
      orbPosBuf[10] = 0.49 + 0.11 * Math.sin(t * 0.29 + s2) + 0.05 * Math.cos(t * 0.16 + s0)
      orbPosBuf[11] = t * 0.15 + s2

      orbPosBuf[12] =
        (-0.18 + 0.26 * Math.cos(t * 0.195 + s3) + 0.08 * Math.sin(t * 0.125 + s1)) * aspect
      orbPosBuf[13] = 0.24 + 0.2 * Math.sin(t * 0.215 + s3 * 1.2)
      orbPosBuf[14] = 0.45 + 0.12 * Math.cos(t * 0.28 + s3) + 0.04 * Math.sin(t * 0.18 + s1)
      orbPosBuf[15] = -t * 0.19 + s3

      orbShapeBuf[0] = 1.28 + 0.28 * Math.sin(t * 0.27 + s0 * 0.7)
      orbShapeBuf[1] = t * 0.42 + s0
      orbShapeBuf[2] = t * 0.31 + s1
      orbShapeBuf[3] = orbWeights[0]!

      orbShapeBuf[4] = 1.32 + 0.3 * Math.cos(t * 0.23 + s1 * 1.1)
      orbShapeBuf[5] = t * 0.38 + s1
      orbShapeBuf[6] = t * 0.28 + s2
      orbShapeBuf[7] = orbWeights[1]!

      orbShapeBuf[8] = 1.3 + 0.26 * Math.sin(t * 0.25 + s2 * 0.8)
      orbShapeBuf[9] = t * 0.35 + s2
      orbShapeBuf[10] = t * 0.26 + s3
      orbShapeBuf[11] = orbWeights[2]!

      orbShapeBuf[12] = 1.26 + 0.28 * Math.cos(t * 0.29 + s3 * 0.9)
      orbShapeBuf[13] = t * 0.4 + s3
      orbShapeBuf[14] = t * 0.3 + s0
      orbShapeBuf[15] = orbWeights[3]!

      gl.useProgram(program)
      gl.bindVertexArray(vao)
      gl.uniform2f(uniforms.uRes!, canvas.width, canvas.height)
      gl.uniform1f(uniforms.uTime!, t)
      gl.uniform1f(uniforms.uNight!, nightSmooth)
      gl.uniform1f(uniforms.uEntrance!, entrance)
      gl.uniform3fv(uniforms.uBaseLin!, baseLinBuf)
      gl.uniform3fv(uniforms.uOrbLin!, orbLinBuf)
      gl.uniform4fv(uniforms.uOrbPos!, orbPosBuf)
      gl.uniform4fv(uniforms.uOrbShape!, orbShapeBuf)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    dispose(contextLost = false) {
      if (!contextLost && !gl.isContextLost()) {
        gl.deleteVertexArray(vao)
        gl.deleteProgram(program)
      }
    },
  }
}
