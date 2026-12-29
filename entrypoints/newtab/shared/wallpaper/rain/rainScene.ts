import { RainPendant } from '@/shared/enums'

import type { ParallaxOffset } from '@newtab/composables/useBackgroundParallax'

import {
  canvasViewportSize,
  getCanvasHostSize,
  MAX_FRAME_DELTA_SECONDS,
  setCanvasViewportStyle,
} from '../dynamic/viewport'
import {
  createSceneContext,
  createSceneProgram,
  createScenePrograms,
  fullscreenUvVertexShader,
} from '../dynamic/webgl'

import {
  rainGlassCompositeFragmentShader,
  rainMistBlurFragmentShader,
  rainOutsideWorldFragmentShader,
  rainStreakFragmentShader,
  rainStreakVertexShader,
  rainTeruFragmentShader,
  rainWindChimeFragmentShader,
} from './rainShaders'

export interface RainOptions {
  fogLevel: number
  intensity: number
  lightCount: number
  pendant: RainPendant
  showDrops: boolean
}

interface GlassDrop {
  nx: number
  ny: number
  vx: number
  vy: number
  r: number
  stretch: number
  slipping: boolean
  restTimer: number
  meanderSeed: number
  shapePhase: number
  trailTimer: number
}

interface OutdoorRainParticle {
  x: number
  y: number
  depth: number
  speedJitter: number
  alphaJitter: number
}

interface RenderTarget {
  fbo: WebGLFramebuffer
  tex: WebGLTexture
  w: number
  h: number
}

const MAX_BOKEH = 48
const MAX_DROPS = 44
const MAX_OUTDOOR_RAIN = 180
const FAR_RAIN_COUNT = 140
const FOG_W = 192
const FOG_H = 108

type SceneProgram = ReturnType<typeof createSceneProgram>

export function createRainScene(
  canvas: HTMLCanvasElement,
  initialShowDrops = true,
  initialPendant: RainPendant = RainPendant.TeruBozu,
) {
  const gl = createSceneContext(canvas)
  const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
  const hasHalfFloatFbo = Boolean(
    gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float'),
  )

  const initialSpecs = [
    { vertexSource: fullscreenUvVertexShader, fragmentSource: rainOutsideWorldFragmentShader },
    { vertexSource: rainStreakVertexShader, fragmentSource: rainStreakFragmentShader },
    { vertexSource: fullscreenUvVertexShader, fragmentSource: rainMistBlurFragmentShader },
    { vertexSource: fullscreenUvVertexShader, fragmentSource: rainGlassCompositeFragmentShader },
  ]
  if (initialPendant === RainPendant.TeruBozu) {
    initialSpecs.push({
      vertexSource: fullscreenUvVertexShader,
      fragmentSource: rainTeruFragmentShader,
    })
  } else if (initialPendant === RainPendant.WindChime) {
    initialSpecs.push({
      vertexSource: fullscreenUvVertexShader,
      fragmentSource: rainWindChimeFragmentShader,
    })
  }

  const compiled = createScenePrograms(gl, initialSpecs)
  const worldProg = compiled[0]!
  const streakProg = compiled[1]!
  const blurProg = compiled[2]!
  const glassProg = compiled[3]!
  let teruProg: SceneProgram | null = initialPendant === RainPendant.TeruBozu ? compiled[4]! : null
  let windChimeProg: SceneProgram | null =
    initialPendant === RainPendant.WindChime ? compiled[4]! : null

  const getTeruProg = () => {
    teruProg ??= createSceneProgram(gl, fullscreenUvVertexShader, rainTeruFragmentShader)
    return teruProg
  }
  const getWindChimeProg = () => {
    windChimeProg ??= createSceneProgram(gl, fullscreenUvVertexShader, rainWindChimeFragmentShader)
    return windChimeProg
  }

  const fullscreenVao = gl.createVertexArray()
  const outdoorRainBuf = new Float32Array(MAX_OUTDOOR_RAIN * 4)
  const rainVao = gl.createVertexArray()
  const rainVbo = gl.createBuffer()
  gl.bindVertexArray(rainVao)
  gl.bindBuffer(gl.ARRAY_BUFFER, rainVbo)
  gl.bufferData(gl.ARRAY_BUFFER, outdoorRainBuf.byteLength, gl.DYNAMIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0)
  gl.vertexAttribDivisor(0, 1)
  gl.bindVertexArray(null)

  const fogGrid = new Float32Array(FOG_W * FOG_H)
  const wetGrid = new Float32Array(FOG_W * FOG_H)
  const fogUploadBytes = new Uint8Array(FOG_W * FOG_H * 2)
  fogGrid.fill(1)
  for (let i = 0; i < FOG_W * FOG_H; i++) {
    fogUploadBytes[i * 2] = 255
  }
  let fogDirty = false

  const fogTrailTex = gl.createTexture()
  if (!fogTrailTex) throw new Error('Could not create fog trail texture')
  gl.bindTexture(gl.TEXTURE_2D, fogTrailTex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, FOG_W, FOG_H, 0, gl.RG, gl.UNSIGNED_BYTE, fogUploadBytes)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

  const createFbo = (w: number, h: number): RenderTarget => {
    const tex = gl.createTexture()
    const fbo = gl.createFramebuffer()
    if (!tex || !fbo) throw new Error('Could not create rain render target')
    gl.bindTexture(gl.TEXTURE_2D, tex)
    if (hasHalfFloatFbo) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null)
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    if (hasHalfFloatFbo && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    return { fbo, tex, w, h }
  }

  // 随机生成每次启动的远山种子、48 盏黄金分割准随机灯光与晴天娃娃挂点
  const landscapeSeed = Math.random() * 100
  const bokehPosBuf = new Float32Array(MAX_BOKEH * 4)
  const bokehColBuf = new Float32Array(MAX_BOKEH * 4)
  {
    const palettes: readonly [number, number, number][] = [
      [1.0, 0.73, 0.42],
      [1.0, 0.85, 0.65],
      [0.98, 0.64, 0.35],
      [0.38, 0.82, 0.71],
      [0.94, 0.43, 0.46],
      [0.74, 0.86, 1.0],
    ]
    const baseOffset = Math.random()
    const golden = 0.61803398875
    for (let i = 0; i < MAX_BOKEH; i++) {
      const quasiX = (baseOffset + i * golden) % 1
      const xNorm = (quasiX - 0.5) * 2.08 + (Math.random() - 0.5) * 0.08
      const yRand = (baseOffset * 1.7 + i * 0.381966) % 1
      const yUv = 0.44 + yRand * 0.41 + (Math.random() - 0.5) * 0.04
      const radius = 0.018 + Math.pow(Math.random(), 1.95) * 0.066
      const intensity = 0.13 + Math.random() * 0.21
      const rPick = Math.random()
      const pal =
        rPick < 0.4
          ? palettes[0]!
          : rPick < 0.6
            ? palettes[1]!
            : rPick < 0.73
              ? palettes[2]!
              : rPick < 0.83
                ? palettes[3]!
                : rPick < 0.92
                  ? palettes[4]!
                  : palettes[5]!
      const base = i * 4
      bokehPosBuf[base] = xNorm
      bokehPosBuf[base + 1] = Math.max(0.42, Math.min(0.88, yUv))
      bokehPosBuf[base + 2] = radius
      bokehPosBuf[base + 3] = intensity
      bokehColBuf[base] = pal[0]
      bokehColBuf[base + 1] = pal[1]
      bokehColBuf[base + 2] = pal[2]
      bokehColBuf[base + 3] = Math.random() * Math.PI * 2
    }
  }

  // 静态 uniform 与纹理采样单元在初始化时一次性绑定
  gl.useProgram(worldProg.program)
  gl.uniform1f(worldProg.uniforms.uSeed!, landscapeSeed)
  gl.uniform4fv(worldProg.uniforms.uBokehPos!, bokehPosBuf)
  gl.uniform4fv(worldProg.uniforms.uBokehCol!, bokehColBuf)

  gl.useProgram(blurProg.program)
  gl.uniform1i(blurProg.uniforms.uWorldTex!, 0)

  gl.useProgram(glassProg.program)
  gl.uniform1i(glassProg.uniforms.uWorldClearTex!, 0)
  gl.uniform1i(glassProg.uniforms.uWorldMistTex!, 1)
  gl.uniform1i(glassProg.uniforms.uFogTrailTex!, 2)

  const onLeft = Math.random() < 0.5
  const teru = {
    anchorNormX: onLeft ? 0.11 + Math.random() * 0.12 : 0.77 + Math.random() * 0.12,
    ropeLen: 0.072 + Math.random() * 0.032,
    bowSide: onLeft ? 1 : -1,
    headAngle: 0,
    headVel: 0,
    skirtBend: 0,
    skirtBendVel: 0,
    flutterPhase: 0,
    windShiftPhase1: Math.random() * Math.PI * 2,
    windShiftPhase2: Math.random() * Math.PI * 2,
    gustPhase1: Math.random() * Math.PI * 2,
    gustPhase2: Math.random() * Math.PI * 2,
    currentWindAngle: 0,
    // 风铃链式耦合摆状态
    chimeBellAngle: 0,
    chimeBellVel: 0,
    chimeClapperAngle: 0,
    chimeClapperVel: 0,
    chimeStripAngle: 0,
    chimeStripVel: 0,
    chimeStripBend: 0,
    chimeStripBendVel: 0,
    chimeTwistPhase: Math.random() * Math.PI * 2,
    chimeAccentSeed: Math.random(),
  }

  const outdoorRain: OutdoorRainParticle[] = []
  const resetRainParticle = (p: OutdoorRainParticle, randomY: boolean) => {
    p.x = -0.18 + Math.random() * 1.36
    p.y = randomY ? -0.1 + Math.random() * 1.2 : -0.02 - Math.random() * 0.22
    p.speedJitter = 0.8 + Math.random() * 0.45
    p.alphaJitter = 0.55 + Math.random() * 0.55
  }
  for (let i = 0; i < MAX_OUTDOOR_RAIN; i++) {
    const depth = i >= FAR_RAIN_COUNT ? 0.78 + Math.random() * 0.22 : 0.16 + Math.random() * 0.62
    const p: OutdoorRainParticle = { x: 0, y: 0, depth, speedJitter: 1, alphaJitter: 1 }
    resetRainParticle(p, true)
    outdoorRain.push(p)
  }

  let scale = 1
  let cssWidth = 1
  let cssHeight = 1
  let worldClearTarget: RenderTarget | null = null
  let worldMistTarget: RenderTarget | null = null
  let lastTime = 0
  let nightSmooth = -1
  let dropsEnabled = initialShowDrops
  let dropsSmooth = initialShowDrops ? 1 : 0
  let spawnTimer = 0.55

  const boundsTarget = [0.5, 0.42, 0.24, 0.24]
  const boundsSmooth = [0.5, 0.42, 0.24, 0.24]
  let boundsStrengthTarget = 0
  let boundsStrength = 0

  const drops: GlassDrop[] = []
  const dropUniformBuf = new Float32Array(MAX_DROPS * 4)
  const dropPhaseBuf = new Float32Array(MAX_DROPS)

  let lastWipeX = 0
  let lastWipeY = 0
  let wipeAccumDist = 0

  const isInsideUiCore = (nx: number, ny: number, margin = 0.92) => {
    if (boundsStrength < 0.1) return false
    const dx = (nx - boundsSmooth[0]!) / (boundsSmooth[2]! * margin)
    const dy = (ny - boundsSmooth[1]!) / (boundsSmooth[3]! * margin)
    return dx * dx + dy * dy < 1
  }

  const spawnRaindrop = (nx: number, ny: number, radiusLogical: number, forceSlip = false) => {
    if (drops.length >= MAX_DROPS) {
      let victim = 0
      let bestScore = -Infinity
      for (let i = 0; i < drops.length; i++) {
        const score = drops[i]!.ny - drops[i]!.r * 0.02
        if (score > bestScore) {
          bestScore = score
          victim = i
        }
      }
      drops.splice(victim, 1)
    }
    drops.push({
      nx,
      ny,
      vx: 0,
      vy: forceSlip ? 0.05 + Math.random() * 0.04 : 0,
      r: radiusLogical,
      stretch: 0,
      slipping: forceSlip || radiusLogical > 12.8,
      restTimer: 2 + Math.random() * 5.5,
      meanderSeed: Math.random() * 100,
      shapePhase: Math.random() * Math.PI * 2,
      trailTimer: 0,
    })
  }

  const carveFogCapsule = (
    x0Norm: number,
    y0Norm: number,
    x1Norm: number,
    y1Norm: number,
    radiusNorm: number,
    clearFloor: number,
    wetBoost: number,
  ) => {
    const aspect = Math.max(1, cssWidth) / Math.max(1, cssHeight)
    const rx = radiusNorm / aspect
    const ry = radiusNorm
    const padX = rx * 1.45
    const padY = ry * 1.45
    const minX = Math.max(0, Math.floor((Math.min(x0Norm, x1Norm) - padX) * FOG_W))
    const maxX = Math.min(FOG_W - 1, Math.ceil((Math.max(x0Norm, x1Norm) + padX) * FOG_W))
    const minY = Math.max(0, Math.floor((Math.min(y0Norm, y1Norm) - padY) * FOG_H))
    const maxY = Math.min(FOG_H - 1, Math.ceil((Math.max(y0Norm, y1Norm) + padY) * FOG_H))

    const ax = x0Norm * aspect
    const ay = y0Norm
    const bx = x1Norm * aspect
    const by = y1Norm
    const bax = bx - ax
    const bay = by - ay
    const baLen2 = bax * bax + bay * bay

    for (let gy = minY; gy <= maxY; gy++) {
      const py = (gy + 0.5) / FOG_H
      for (let gx = minX; gx <= maxX; gx++) {
        const px = ((gx + 0.5) / FOG_W) * aspect
        const h =
          baLen2 > 1e-8 ? Math.max(0, Math.min(1, ((px - ax) * bax + (py - ay) * bay) / baLen2)) : 0
        const dist = Math.hypot(px - (ax + bax * h), py - (ay + bay * h))
        if (dist >= radiusNorm * 1.35) continue
        const t = Math.max(0, Math.min(1, (dist - radiusNorm * 0.55) / (radiusNorm * 0.8)))
        const smooth = 1 - t * t * (3 - 2 * t)
        const idx = gy * FOG_W + gx
        const target = 1 - smooth * (1 - clearFloor)
        if (target < fogGrid[idx]!) {
          fogGrid[idx] = target
          fogDirty = true
        }
        const nextWet = Math.min(1, Math.max(wetGrid[idx]!, smooth * wetBoost))
        if (nextWet !== wetGrid[idx]!) {
          wetGrid[idx] = nextWet
          fogDirty = true
        }
      }
    }
  }

  const updateBounds = (bounds: DOMRect | null) => {
    if (!bounds || bounds.width <= 0 || bounds.height <= 0 || cssWidth <= 0 || cssHeight <= 0) {
      boundsStrengthTarget = 0
      return
    }
    boundsStrengthTarget = 1
    const padX = 44
    const padY = 40
    boundsTarget[0] = (bounds.left + bounds.width * 0.5) / cssWidth
    boundsTarget[1] = (bounds.top + bounds.height * 0.5) / cssHeight
    boundsTarget[2] = Math.max(0.1, (bounds.width * 0.5 + padX) / cssWidth)
    boundsTarget[3] = Math.max(0.08, (bounds.height * 0.5 + padY) / cssHeight)
  }

  const applyViewport = (rebuildTargets = false) => {
    const host = getCanvasHostSize(canvas)
    cssWidth = host.width
    cssHeight = host.height
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    // 听雨壁纸的窗外山景、挂件与雨滴均按整幅画布归一化坐标渲染，
    // 实时紧贴容器尺寸可避免 256px 缓冲桶导致的缩放跳变与防抖回弹。
    const next = canvasViewportSize(canvas, dpr, scale, true, maxTextureSize)
    const changed =
      canvas.width !== next.width || canvas.height !== next.height || scale !== next.scale
    scale = next.scale
    if (canvas.width !== next.width) canvas.width = next.width
    if (canvas.height !== next.height) canvas.height = next.height
    setCanvasViewportStyle(canvas, scale)

    const clearW = Math.max(360, Math.min(920, Math.round(cssWidth * 0.48)))
    const clearH = Math.max(210, Math.min(540, Math.round(cssHeight * 0.48)))
    const mistW = Math.max(180, Math.round(clearW * 0.5))
    const mistH = Math.max(100, Math.round(clearH * 0.5))
    // 拖拽途中复用现有离屏目标，避免每拖 2px 就销毁重建 RGBA16F FBO；缩放稳定后再重建到目标分辨率。
    const needsTargets =
      !worldClearTarget ||
      !worldMistTarget ||
      (rebuildTargets && (worldClearTarget.w !== clearW || worldClearTarget.h !== clearH))
    if (needsTargets) {
      if (worldClearTarget) {
        gl.deleteFramebuffer(worldClearTarget.fbo)
        gl.deleteTexture(worldClearTarget.tex)
      }
      if (worldMistTarget) {
        gl.deleteFramebuffer(worldMistTarget.fbo)
        gl.deleteTexture(worldMistTarget.tex)
      }
      worldClearTarget = createFbo(clearW, clearH)
      worldMistTarget = createFbo(mistW, mistH)
    }
    return changed
  }

  applyViewport(true)

  const seedInitialDrops = (withPresetTrails: boolean) => {
    for (let i = 0; i < 24; i++) {
      let nx = 0.04 + Math.random() * 0.92
      const ny = 0.06 + Math.random() * 0.88
      if (Math.abs(nx - 0.5) < 0.2 && ny > 0.2 && ny < 0.65) {
        nx = nx < 0.5 ? Math.max(0.04, nx - 0.24) : Math.min(0.96, nx + 0.24)
      }
      spawnRaindrop(nx, ny, 6.2 + Math.pow(Math.random(), 1.65) * 8.8, i < 3)
    }
    if (!withPresetTrails) return
    const nearTeruX = Math.max(
      0.06,
      Math.min(0.94, teru.anchorNormX + (teru.anchorNormX < 0.5 ? 0.03 : -0.03)),
    )
    const presetX = [
      nearTeruX,
      teru.anchorNormX < 0.5 ? 0.82 : 0.18,
      teru.anchorNormX < 0.5 ? 0.89 : 0.11,
    ]
    for (const px of presetX) {
      const topY = 0.07 + Math.random() * 0.12
      const botY = topY + 0.26 + Math.random() * 0.22
      carveFogCapsule(px, topY, px + 0.004, botY, 0.011, 0.08, 0.7)
      spawnRaindrop(px + 0.004, botY, 11.4, true)
    }
  }

  // 初始化首屏窗面自然水珠与微透雨痕
  if (initialShowDrops) seedInitialDrops(true)

  const stepTeruPhysics = (dt: number, rain: number, pendant: RainPendant) => {
    const rainNorm = Math.min(1, Math.max(0, (rain - 0.2) / 1.8))
    teru.windShiftPhase1 += dt * (0.24 + rain * 0.09)
    teru.windShiftPhase2 += dt * (0.11 + rain * 0.04)
    const windDir =
      Math.sin(teru.windShiftPhase1) * 0.65 + Math.sin(teru.windShiftPhase2 + 1.3) * 0.35

    const freqScale = 0.72 + rain * 0.78
    teru.gustPhase1 += dt * 1.65 * freqScale
    teru.gustPhase2 += dt * 2.85 * freqScale
    teru.flutterPhase += dt * (2.6 + rain * 4.4)

    const steadyWind = windDir * (0.045 + rainNorm * 0.125)
    const gust =
      (Math.sin(teru.gustPhase1) * 0.58 +
        Math.sin(teru.gustPhase2 * 0.77 + 1.1) * 0.28 +
        Math.cos(teru.gustPhase1 * 1.65) * 0.14) *
      (0.025 + rainNorm * 0.095)

    const targetRainWind = windDir * (0.04 + rainNorm * 0.14) + gust * 0.35
    teru.currentWindAngle += (targetRainWind - teru.currentWindAngle) * Math.min(1, dt * 2.2)

    if (pendant === RainPendant.TeruBozu) {
      const softTargetAngle = 0.34 * Math.tanh((steadyWind + gust) / 0.34)
      const headAcc =
        -(10.5 + rain * 3.5) * (teru.headAngle - softTargetAngle) - 2.85 * teru.headVel
      teru.headVel += headAcc * dt
      teru.headAngle += teru.headVel * dt

      const rawBend =
        steadyWind * 0.055 +
        gust * 0.062 -
        teru.headVel * 0.014 +
        Math.sin(teru.flutterPhase * 0.75) * (0.0014 + rainNorm * 0.0032)
      const softTargetBend = 0.024 * Math.tanh(rawBend / 0.024)
      const bendAcc = -(18 + rain * 5) * (teru.skirtBend - softTargetBend) - 4.2 * teru.skirtBendVel
      teru.skirtBendVel += bendAcc * dt
      teru.skirtBend += teru.skirtBendVel * dt
    } else if (pendant === RainPendant.WindChime) {
      // 风铃物理：玻璃铃体惯性更大摆幅柔和，铃舌在铃口内轻撞摆动，短冊纸签随风大幅舒展飘动
      const bellTarget = 0.22 * Math.tanh((steadyWind * 0.72 + gust * 0.55) / 0.22)
      const bellAcc =
        -(8.2 + rain * 2.4) * (teru.chimeBellAngle - bellTarget) - 2.6 * teru.chimeBellVel
      teru.chimeBellVel += bellAcc * dt
      teru.chimeBellAngle += teru.chimeBellVel * dt

      const clapperRelTarget =
        0.22 * Math.tanh((steadyWind * 0.65 + gust * 1.15 - teru.chimeBellVel * 0.18) / 0.22)
      const clapperTarget = teru.chimeBellAngle + clapperRelTarget
      const clapperAcc =
        -(15.5 + rain * 4.2) * (teru.chimeClapperAngle - clapperTarget) - 3.1 * teru.chimeClapperVel
      teru.chimeClapperVel += clapperAcc * dt
      teru.chimeClapperAngle += teru.chimeClapperVel * dt
      const relClapper = teru.chimeClapperAngle - teru.chimeBellAngle
      teru.chimeClapperAngle = teru.chimeBellAngle + 0.24 * Math.tanh(relClapper / 0.24)

      const stripTarget =
        0.54 *
        Math.tanh(
          (steadyWind * 2.15 +
            gust * 2.35 +
            Math.sin(teru.flutterPhase * 0.62) * (0.018 + rainNorm * 0.045)) /
            0.54,
        )
      const stripAcc =
        -(7.6 + rain * 2.8) * (teru.chimeStripAngle - stripTarget) - 2.35 * teru.chimeStripVel
      teru.chimeStripVel += stripAcc * dt
      teru.chimeStripAngle += teru.chimeStripVel * dt

      const rawStripBend =
        steadyWind * 0.13 +
        gust * 0.15 -
        teru.chimeStripVel * 0.022 +
        Math.sin(teru.flutterPhase * 0.85) * (0.004 + rainNorm * 0.008)
      const stripBendTarget = 0.052 * Math.tanh(rawStripBend / 0.052)
      const stripBendAcc =
        -(14 + rain * 4.5) * (teru.chimeStripBend - stripBendTarget) - 3.6 * teru.chimeStripBendVel
      teru.chimeStripBendVel += stripBendAcc * dt
      teru.chimeStripBend += teru.chimeStripBendVel * dt

      teru.chimeTwistPhase += dt * (0.85 + Math.abs(steadyWind + gust) * 6.2 + rainNorm * 1.35)
    }
  }

  return {
    isContextLost: () => gl.isContextLost(),
    isEntranceDone: () => true,
    resizeViewport: () => applyViewport(false),
    resize(bounds: DOMRect | null) {
      applyViewport(true)
      updateBounds(bounds)
    },
    tap(x: number, y: number) {
      const nx = x / Math.max(1, cssWidth)
      const ny = y / Math.max(1, cssHeight)
      carveFogCapsule(nx, ny, nx, ny, 0.013, 0.12, 0.65)
      if (!dropsEnabled) return
      spawnRaindrop(nx, ny, 12 + Math.random() * 2.4, true)
      for (const d of drops) {
        if (Math.hypot((d.nx - nx) * cssWidth, (d.ny - ny) * cssHeight) < 92 && d.r > 8.2) {
          d.slipping = true
          d.vy = Math.max(d.vy, 0.04)
        }
      }
    },
    startWipe(x: number, y: number) {
      wipeAccumDist = 0
      lastWipeX = x / Math.max(1, cssWidth)
      lastWipeY = y / Math.max(1, cssHeight)
    },
    moveWipe(x: number, y: number) {
      const vw = Math.max(1, cssWidth)
      const vh = Math.max(1, cssHeight)
      const nx = x / vw
      const ny = y / vh
      carveFogCapsule(lastWipeX, lastWipeY, nx, ny, 0.034, 0.03, 0.85)
      if (dropsEnabled) {
        for (let i = drops.length - 1; i >= 0; i--) {
          const d = drops[i]!
          if (Math.hypot((d.nx - nx) * vw, (d.ny - ny) * vh) < 34) drops.splice(i, 1)
        }
        wipeAccumDist += Math.hypot((nx - lastWipeX) * vw, (ny - lastWipeY) * vh)
        if (wipeAccumDist > 135) {
          wipeAccumDist = 0
          spawnRaindrop(
            nx + (Math.random() - 0.5) * 0.014,
            Math.min(0.96, ny + 0.028),
            10.6 + Math.random() * 3,
            true,
          )
        }
      }
      lastWipeX = nx
      lastWipeY = ny
    },
    endWipe() {
      wipeAccumDist = 0
    },
    draw(
      time: number,
      bounds: DOMRect | null,
      options: RainOptions,
      night: boolean,
      parallax: ParallaxOffset,
    ) {
      if (gl.isContextLost() || !worldClearTarget || !worldMistTarget) return
      const dt = lastTime ? Math.min(Math.max(time - lastTime, 0), MAX_FRAME_DELTA_SECONDS) : 0
      lastTime = time
      updateBounds(bounds)

      const targetNight = night ? 1 : 0
      if (nightSmooth < 0) nightSmooth = targetNight
      else nightSmooth += (targetNight - nightSmooth) * (dt > 0 ? 1 - Math.exp(-dt * 2.4) : 1)

      if (options.showDrops && !dropsEnabled && drops.length === 0) {
        seedInitialDrops(false)
      }
      dropsEnabled = options.showDrops
      const targetDrops = options.showDrops ? 1 : 0
      dropsSmooth += (targetDrops - dropsSmooth) * (dt > 0 ? 1 - Math.exp(-dt * 4.5) : 1)
      if (!options.showDrops && dropsSmooth < 0.002) {
        dropsSmooth = 0
        drops.length = 0
      } else if (options.showDrops && dropsSmooth > 0.998) {
        dropsSmooth = 1
      }

      const bBlend = dt > 0 ? 1 - Math.exp(-dt * 5) : 1
      for (let i = 0; i < 4; i++) {
        boundsSmooth[i] = boundsSmooth[i]! + (boundsTarget[i]! - boundsSmooth[i]!) * bBlend
      }
      boundsStrength += (boundsStrengthTarget - boundsStrength) * bBlend

      const cw = canvas.width
      const ch = canvas.height
      const aspect = cw / Math.max(1, ch)
      const rain = options.intensity

      stepTeruPhysics(dt, rain, options.pendant)

      // 更新独立实例化窗外雨丝粒子
      const tanWind = Math.tan(teru.currentWindAngle)
      for (let i = 0; i < MAX_OUTDOOR_RAIN; i++) {
        const p = outdoorRain[i]!
        const vy = (0.95 + p.depth * 1.65) * (0.72 + 0.42 * rain) * p.speedJitter
        p.x += ((vy * tanWind) / Math.max(0.5, aspect)) * dt
        p.y += vy * dt
        if (p.y > 1.14 || p.x > 1.22 || p.x < -0.22) resetRainParticle(p, false)
        const base = i * 4
        outdoorRainBuf[base] = p.x
        outdoorRainBuf[base + 1] = p.y
        outdoorRainBuf[base + 2] = p.depth
        outdoorRainBuf[base + 3] = p.alphaJitter
      }

      // 更新玻璃表面水珠与水雾回凝
      if (options.showDrops) {
        spawnTimer -= dt * rain
        if (spawnTimer <= 0) {
          spawnTimer = 0.52 + Math.random() * 0.8
          const nx = 0.03 + Math.random() * 0.94
          const ny = 0.02 + Math.random() * 0.84
          const inUi = isInsideUiCore(nx, ny, 0.92)
          if (!inUi || Math.random() < 0.14) {
            const isBig = !inUi && Math.random() < 0.24
            const r = isBig
              ? 11.4 + Math.random() * 3.8
              : inUi
                ? 5.5 + Math.random() * 2.4
                : 6.2 + Math.random() * 5
            spawnRaindrop(nx, ny, r, isBig && Math.random() < 0.55)
          }
        }

        const windDriftX = Math.sin(teru.currentWindAngle) * 0.018
        for (let i = drops.length - 1; i >= 0; i--) {
          const d = drops[i]!
          const prevNx = d.nx
          const prevNy = d.ny
          if (!d.slipping) {
            d.r += dt * 0.18 * rain
            d.restTimer -= dt * rain
            if (d.r > 12.6 || (d.r > 10.2 && d.restTimer <= 0)) {
              d.slipping = true
              d.vy = 0.024
            }
            d.stretch += -d.stretch * Math.min(1, dt * 6)
          } else {
            const meander =
              Math.sin(d.ny * 28 + d.meanderSeed) * 0.55 +
              Math.cos(d.ny * 64 + d.meanderSeed * 1.7) * 0.45
            const pulseGrip = 0.52 + 0.48 * Math.sin(d.ny * 36 + d.meanderSeed * 2.3)
            const gravity = (d.r - 7.1) * 0.027 * (0.55 + 0.75 * pulseGrip)
            d.vy = Math.min((d.vy + Math.max(0.01, gravity) * dt) * Math.exp(-dt * 2.6), 0.35)
            const targetVx = (meander * 0.008 + windDriftX) * Math.min(1, d.vy * 8)
            d.vx += (targetVx - d.vx) * Math.min(1, dt * 9)
            d.nx += d.vx * dt
            d.ny += d.vy * dt

            const movedY = d.ny - prevNy
            if (movedY > 0.0002) {
              carveFogCapsule(
                prevNx,
                prevNy,
                d.nx,
                d.ny,
                (d.r / Math.max(1, cssHeight)) * 0.9,
                0.07,
                0.75,
              )
              d.r -= movedY * 3
              d.trailTimer += movedY
              if (d.trailTimer > 0.085 && drops.length < MAX_DROPS - 2 && d.r > 9.2) {
                d.trailTimer = 0
                if (Math.random() < 0.42) {
                  spawnRaindrop(prevNx, prevNy - 0.006, 4.8 + Math.random() * 2, false)
                }
              }
              if (d.r < 8.3 && Math.random() < dt * 2.5) {
                d.slipping = false
                d.vy = 0
                d.vx = 0
                d.restTimer = 3.5 + Math.random() * 6
              }
            }
            d.stretch += (Math.min(0.48, d.vy * 1.65) - d.stretch) * Math.min(1, dt * 10)
          }
          if (d.ny > 1.06 || d.nx < -0.05 || d.nx > 1.05) drops.splice(i, 1)
        }

        for (let i = 0; i < drops.length; i++) {
          const a = drops[i]!
          for (let j = drops.length - 1; j > i; j--) {
            const b = drops[j]!
            const dxPx = (a.nx - b.nx) * cssWidth
            const dyPx = (a.ny - b.ny) * cssHeight
            const mergeDist = (a.r + b.r) * 0.85
            if (dxPx * dxPx + dyPx * dyPx < mergeDist * mergeDist) {
              const volA = a.r * a.r * a.r
              const volB = b.r * b.r * b.r
              const wB = volB / (volA + volB)
              a.nx += (b.nx - a.nx) * wB
              a.ny += (b.ny - a.ny) * wB
              a.r = Math.min(17.5, Math.cbrt(volA + volB))
              if (a.r > 10.6 || b.slipping) {
                a.slipping = true
                a.vy = Math.max(a.vy, b.vy, 0.055)
              }
              drops.splice(j, 1)
            }
          }
        }
      }

      if (fogDirty) {
        const fogRecover = dt * 0.034
        const wetDecay = Math.exp(-dt * 0.11)
        let anyActive = false
        for (let k = 0; k < fogGrid.length; k++) {
          let f = fogGrid[k]!
          if (f < 1) {
            f = Math.min(1, f + fogRecover * (1.05 - f * 0.45))
            fogGrid[k] = f
            if (f < 1) anyActive = true
          }
          let w = wetGrid[k]!
          if (w > 0) {
            w *= wetDecay
            if (w < 0.002) w = 0
            else anyActive = true
            wetGrid[k] = w
          }
          const byteIdx = k * 2
          fogUploadBytes[byteIdx] = Math.round(f * 255)
          fogUploadBytes[byteIdx + 1] = Math.round(w * 255)
        }
        fogDirty = anyActive

        gl.bindTexture(gl.TEXTURE_2D, fogTrailTex)
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          0,
          0,
          FOG_W,
          FOG_H,
          gl.RG,
          gl.UNSIGNED_BYTE,
          fogUploadBytes,
        )
      }

      const activeDropCount = dropsSmooth > 0.002 ? Math.min(MAX_DROPS, drops.length) : 0
      for (let i = 0; i < activeDropCount; i++) {
        const d = drops[i]!
        const base = i * 4
        dropUniformBuf[base] = d.nx * cw
        dropUniformBuf[base + 1] = d.ny * ch
        dropUniformBuf[base + 2] = d.r * scale
        dropUniformBuf[base + 3] = d.stretch
        dropPhaseBuf[i] = d.shapePhase
      }

      gl.bindBuffer(gl.ARRAY_BUFFER, rainVbo)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, outdoorRainBuf)

      const farDrawCount = Math.max(
        16,
        Math.min(FAR_RAIN_COUNT, Math.round(FAR_RAIN_COUNT * (0.28 + 0.42 * rain))),
      )
      const nearMax = MAX_OUTDOOR_RAIN - FAR_RAIN_COUNT
      const nearDrawCount = Math.max(
        4,
        Math.min(nearMax, Math.round(nearMax * (0.25 + 0.45 * rain))),
      )

      // Pass 1a: 远山与散景底图
      gl.disable(gl.BLEND)
      gl.bindFramebuffer(gl.FRAMEBUFFER, worldClearTarget.fbo)
      gl.viewport(0, 0, worldClearTarget.w, worldClearTarget.h)
      gl.bindVertexArray(fullscreenVao)
      gl.useProgram(worldProg.program)
      gl.uniform1f(worldProg.uniforms.uTime!, time)
      gl.uniform1f(worldProg.uniforms.uNight!, nightSmooth)
      gl.uniform1f(worldProg.uniforms.uAspect!, aspect)
      gl.uniform2f(worldProg.uniforms.uParallax!, parallax.x, parallax.y)
      gl.uniform1f(worldProg.uniforms.uRainRate!, rain)
      gl.uniform1i(worldProg.uniforms.uBokehCount!, options.lightCount)
      gl.drawArrays(gl.TRIANGLES, 0, 3)

      // Pass 1b: 远/中景独立雨丝
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE)
      gl.bindVertexArray(rainVao)
      gl.useProgram(streakProg.program)
      gl.uniform1f(streakProg.uniforms.uAspect!, aspect)
      gl.uniform1f(streakProg.uniforms.uWindAngle!, teru.currentWindAngle)
      gl.uniform1f(streakProg.uniforms.uRainRate!, rain)
      gl.uniform1f(streakProg.uniforms.uNight!, nightSmooth)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, farDrawCount)

      // Pass 1c: 可选窗檐挂件（晴天娃娃 / 风铃，使用 Scissor 裁剪避免全屏空跑片元）
      if (options.pendant !== RainPendant.None) {
        const isTeru = options.pendant === RainPendant.TeruBozu
        const halfNormX = (isTeru ? 0.27 : 0.37) / Math.max(0.5, aspect)
        const maxNormY = isTeru ? 0.45 : 0.63
        const sx0 = Math.max(0, Math.floor((teru.anchorNormX - halfNormX) * worldClearTarget.w))
        const sx1 = Math.min(
          worldClearTarget.w,
          Math.ceil((teru.anchorNormX + halfNormX) * worldClearTarget.w),
        )
        const sy0 = Math.max(0, Math.floor((1 - maxNormY) * worldClearTarget.h))
        const sy1 = worldClearTarget.h
        if (sx1 > sx0 && sy1 > sy0) {
          gl.enable(gl.SCISSOR_TEST)
          gl.scissor(sx0, sy0, sx1 - sx0, sy1 - sy0)
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
          gl.bindVertexArray(fullscreenVao)
          if (isTeru) {
            const prog = getTeruProg()
            gl.useProgram(prog.program)
            gl.uniform1f(prog.uniforms.uNight!, nightSmooth)
            gl.uniform1f(prog.uniforms.uAspect!, aspect)
            gl.uniform1f(prog.uniforms.uRainRate!, rain)
            gl.uniform4f(
              prog.uniforms.uTeruPose!,
              teru.headAngle,
              teru.skirtBend,
              teru.flutterPhase,
              teru.ropeLen,
            )
            gl.uniform2f(prog.uniforms.uTeruAnchor!, teru.anchorNormX, teru.bowSide)
          } else {
            const prog = getWindChimeProg()
            gl.useProgram(prog.program)
            gl.uniform1f(prog.uniforms.uNight!, nightSmooth)
            gl.uniform1f(prog.uniforms.uAspect!, aspect)
            gl.uniform4f(
              prog.uniforms.uChimePoseA!,
              teru.chimeBellAngle,
              teru.chimeClapperAngle,
              teru.chimeStripAngle,
              teru.ropeLen,
            )
            gl.uniform4f(
              prog.uniforms.uChimePoseB!,
              teru.chimeStripBend,
              teru.flutterPhase,
              teru.chimeTwistPhase,
              teru.chimeAccentSeed,
            )
            gl.uniform2f(prog.uniforms.uChimeAnchor!, teru.anchorNormX, rain)
          }
          gl.drawArrays(gl.TRIANGLES, 0, 3)
          gl.disable(gl.SCISSOR_TEST)
        }
      }

      // Pass 1d: 近景雨丝
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE)
      gl.bindVertexArray(rainVao)
      gl.bindBuffer(gl.ARRAY_BUFFER, rainVbo)
      gl.useProgram(streakProg.program)
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, FAR_RAIN_COUNT * 16)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nearDrawCount)
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0)

      // Pass 2: 毛玻璃水雾漫射
      gl.disable(gl.BLEND)
      gl.bindFramebuffer(gl.FRAMEBUFFER, worldMistTarget.fbo)
      gl.viewport(0, 0, worldMistTarget.w, worldMistTarget.h)
      gl.bindVertexArray(fullscreenVao)
      gl.useProgram(blurProg.program)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, worldClearTarget.tex)
      gl.uniform2f(blurProg.uniforms.uTexel!, 1 / worldClearTarget.w, 1 / worldClearTarget.h)
      gl.uniform1f(blurProg.uniforms.uNight!, nightSmooth)
      gl.uniform1f(blurProg.uniforms.uTime!, time)
      gl.drawArrays(gl.TRIANGLES, 0, 3)

      // Pass 3: 全分辨率液态玻璃水滴合成
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, cw, ch)
      gl.useProgram(glassProg.program)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, worldClearTarget.tex)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, worldMistTarget.tex)
      gl.activeTexture(gl.TEXTURE2)
      gl.bindTexture(gl.TEXTURE_2D, fogTrailTex)

      gl.uniform2f(glassProg.uniforms.uRes!, cw, ch)
      gl.uniform1f(glassProg.uniforms.uScale!, scale)
      gl.uniform1f(glassProg.uniforms.uTime!, time)
      gl.uniform1f(glassProg.uniforms.uNight!, nightSmooth)
      gl.uniform1f(glassProg.uniforms.uBaseFog!, options.fogLevel)
      gl.uniform1f(glassProg.uniforms.uShowDrops!, dropsSmooth)
      gl.uniform2f(glassProg.uniforms.uParallax!, parallax.x, parallax.y)
      gl.uniform4f(
        glassProg.uniforms.uAvoidBounds!,
        boundsSmooth[0]!,
        boundsSmooth[1]!,
        boundsSmooth[2]!,
        boundsSmooth[3]!,
      )
      gl.uniform1f(glassProg.uniforms.uAvoidStrength!, boundsStrength)
      gl.uniform1i(glassProg.uniforms.uDropCount!, activeDropCount)
      if (activeDropCount > 0) {
        gl.uniform4fv(glassProg.uniforms.uDrops!, dropUniformBuf)
        gl.uniform1fv(glassProg.uniforms.uDropPhase!, dropPhaseBuf)
      }

      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    dispose(contextLost = false) {
      if (!contextLost && !gl.isContextLost()) {
        if (worldClearTarget) {
          gl.deleteFramebuffer(worldClearTarget.fbo)
          gl.deleteTexture(worldClearTarget.tex)
        }
        if (worldMistTarget) {
          gl.deleteFramebuffer(worldMistTarget.fbo)
          gl.deleteTexture(worldMistTarget.tex)
        }
        gl.deleteTexture(fogTrailTex)
        gl.deleteBuffer(rainVbo)
        gl.deleteVertexArray(rainVao)
        gl.deleteVertexArray(fullscreenVao)
        gl.deleteProgram(worldProg.program)
        gl.deleteProgram(streakProg.program)
        if (teruProg) gl.deleteProgram(teruProg.program)
        if (windChimeProg) gl.deleteProgram(windChimeProg.program)
        gl.deleteProgram(blurProg.program)
        gl.deleteProgram(glassProg.program)
      }
    },
  }
}
