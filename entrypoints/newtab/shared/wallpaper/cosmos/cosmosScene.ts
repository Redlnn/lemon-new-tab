import type { ParallaxOffset } from '@newtab/composables/useBackgroundParallax'

import {
  canvasViewportSize,
  getCanvasHostSize,
  MAX_FRAME_DELTA_SECONDS,
  setCanvasViewportStyle,
} from '../dynamic/viewport'
import {
  createNoiseTexture,
  createSceneContext,
  createSceneProgram,
  fullscreenUvVertexShader,
} from '../dynamic/webgl'

import { cosmosFragmentShader } from './cosmosShaders'

export interface CosmosOptions {
  showZodiac: boolean
  galaxyBrightness: number
  meteorRate: number
}

interface Meteor {
  startX: number
  startY: number
  dirX: number
  dirY: number
  speed: number
  trailLen: number
  age: number
  flightDuration: number
  afterglowDuration: number
  peakAlpha: number
  width: number
}

interface Starburst {
  x: number
  y: number
  age: number
  duration: number
  alpha: number
}

interface TrailNode {
  x: number
  y: number
  vx: number
  vy: number
  energy: number
  starSeed: number
}

const NEBULA_SIZE = 256
let cachedNebulaImage: { S: number; d: Uint8Array<ArrayBuffer> } | null = null

function getNebulaImage(): { S: number; d: Uint8Array<ArrayBuffer> } {
  if (cachedNebulaImage) return cachedNebulaImage

  const data = new Uint8Array(NEBULA_SIZE * NEBULA_SIZE * 4)
  const perm = new Uint8Array(256)
  for (let i = 0; i < 256; i++) perm[i] = i
  let seed = 20261227
  for (let i = 255; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0
    const j = seed % (i + 1)
    const tmp = perm[i]!
    perm[i] = perm[j]!
    perm[j] = tmp
  }

  const gradX = new Float32Array(16)
  const gradY = new Float32Array(16)
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8
    gradX[i] = Math.cos(angle)
    gradY[i] = Math.sin(angle)
  }

  const gradNoisePeriodic = (x: number, y: number, period: number) => {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const xf = x - xi
    const yf = y - yi
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10)
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10)

    const x0 = ((xi % period) + period) % period
    const y0 = ((yi % period) + period) % period
    const x1 = (x0 + 1) % period
    const y1 = (y0 + 1) % period

    const pY0 = perm[y0 & 255]!
    const pY1 = perm[y1 & 255]!
    const g00 = perm[(pY0 + x0) & 255]! & 15
    const g10 = perm[(pY0 + x1) & 255]! & 15
    const g01 = perm[(pY1 + x0) & 255]! & 15
    const g11 = perm[(pY1 + x1) & 255]! & 15

    const n00 = gradX[g00]! * xf + gradY[g00]! * yf
    const n10 = gradX[g10]! * (xf - 1) + gradY[g10]! * yf
    const n01 = gradX[g01]! * xf + gradY[g01]! * (yf - 1)
    const n11 = gradX[g11]! * (xf - 1) + gradY[g11]! * (yf - 1)

    const nx0 = n00 + (n10 - n00) * u
    return nx0 + (n01 + (n11 - n01) * u - nx0) * v
  }

  const fbmPeriodic = (
    u: number,
    v: number,
    baseFreq: number,
    octaves: number,
    persistence: number,
  ) => {
    let sum = 0
    let amp = 0.5
    let norm = 0
    let freq = baseFreq
    for (let o = 0; o < octaves; o++) {
      const n = gradNoisePeriodic(u * freq, v * freq, freq) * 0.5 + 0.5
      sum += n * amp
      norm += amp
      amp *= persistence
      freq *= 2
    }
    return sum / norm
  }

  for (let y = 0; y < NEBULA_SIZE; y++) {
    const v = y / NEBULA_SIZE
    for (let x = 0; x < NEBULA_SIZE; x++) {
      const u = x / NEBULA_SIZE
      const starCloud = fbmPeriodic(u, v, 4, 5, 0.56)
      const dustBase = fbmPeriodic(u + 0.31, v + 0.17, 6, 5, 0.58)
      const dustFine = fbmPeriodic(u + 0.67, v + 0.43, 12, 3, 0.56)
      const dustColumn = dustBase * 0.62 + dustFine * 0.38
      const knot = fbmPeriodic(u + 0.53, v + 0.81, 8, 4, 0.55)
      const powder = fbmPeriodic(u + 0.11, v + 0.29, 32, 2, 0.62)

      const idx = (y * NEBULA_SIZE + x) * 4
      data[idx] = Math.max(0, Math.min(255, Math.round(starCloud * 255)))
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(dustColumn * 255)))
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(knot * 255)))
      data[idx + 3] = Math.max(0, Math.min(255, Math.round(powder * 255)))
    }
  }

  cachedNebulaImage = { S: NEBULA_SIZE, d: data }
  return cachedNebulaImage
}

export function createCosmosScene(canvas: HTMLCanvasElement, disableEntrance = false) {
  const gl = createSceneContext(canvas)
  const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
  const { program, uniforms } = createSceneProgram(
    gl,
    fullscreenUvVertexShader,
    cosmosFragmentShader,
  )
  const vao = gl.createVertexArray()
  const nebulaTex = createNoiseTexture(gl, getNebulaImage())
  if (!nebulaTex) throw new Error('Could not create cosmos nebula texture')

  const tiltSign = Math.random() < 0.5 ? -1 : 1
  const mwAngle = tiltSign * (0.26 + Math.random() * 0.46)
  const mwOriginX = tiltSign * (0.04 + Math.random() * 0.14)
  const mwOriginY = 0.36 + Math.random() * 0.12
  const mwNoiseShiftX = Math.random()
  const mwNoiseShiftY = Math.random()
  const starSeed = Math.random() * 500
  const zodiacSide = -tiltSign

  gl.useProgram(program)
  gl.uniform1i(uniforms.uNebulaTex!, 0)
  gl.uniform4f(uniforms.uMwConfig!, mwOriginX, mwOriginY, mwAngle, zodiacSide)

  let scale = 1
  let cssWidth = 1
  let cssHeight = 1
  let lastTime = 0
  let zodiacSmooth = 1
  let entranceElapsed = disableEntrance ? 4 : 0
  let entranceMeteorFired = disableEntrance
  let nextAutoMeteorCountdown = disableEntrance ? 6.5 : 8.5

  const boundsTarget = [0.5, 0.42, 0.24, 0.24]
  const boundsSmooth = [0.5, 0.42, 0.24, 0.24]
  let boundsStrengthTarget = 0
  let boundsStrength = 0

  const meteors: Meteor[] = []
  const bursts: Starburst[] = Array.from({ length: 4 }, () => ({
    x: 0,
    y: 0,
    age: 1,
    duration: 0.78,
    alpha: 0,
  }))
  let burstCursor = 0

  const trailNodes: TrailNode[] = []
  let nextNodeSpacingLogical = 36

  const meteorBufA = new Float32Array(16)
  const meteorBufB = new Float32Array(16)
  const burstBuf = new Float32Array(16)
  const trailBuf = new Float32Array(80)

  const sampleSpacing = () =>
    Math.random() < 0.35 ? 18 + Math.random() * 18 : 46 + Math.random() * 54

  const pushTrailNode = (px: number, py: number, isStart: boolean, dirX = 0, dirY = 0) => {
    if (trailNodes.length >= 20) trailNodes.shift()
    const jitter = isStart ? 0 : (Math.random() - 0.5) * 11 * scale
    const rawSeed = 0.08 + Math.random() * 0.92
    trailNodes.push({
      x: px - dirY * jitter,
      y: py + dirX * jitter,
      vx: (Math.random() - 0.5) * 3.5,
      vy: -1.8 - Math.random() * 2.5,
      energy: 1,
      starSeed: isStart ? -rawSeed : rawSeed,
    })
    nextNodeSpacingLogical = sampleSpacing()
  }

  const spawnMeteor = (targetX: number, targetY: number, isUserTriggered: boolean) => {
    if (meteors.length >= 4) meteors.shift()
    const w = canvas.width
    const h = canvas.height
    const angle = 0.56 + (Math.random() - 0.5) * 0.16
    const dirX = -Math.cos(angle)
    const dirY = Math.sin(angle)
    const speed = (960 + Math.random() * 520) * scale
    const duration = 0.52 + Math.random() * 0.34
    const trailLen = (170 + Math.random() * 140) * scale

    let startX: number
    let startY: number
    if (isUserTriggered) {
      const lead = speed * duration * 0.38
      startX = targetX * scale - dirX * lead
      startY = targetY * scale - dirY * lead
    } else {
      startX = (0.22 + Math.random() * 0.75) * w
      startY = (0.04 + Math.random() * 0.44) * h
    }

    meteors.push({
      startX,
      startY,
      dirX,
      dirY,
      speed,
      trailLen,
      age: 0,
      flightDuration: duration,
      afterglowDuration: 0.95,
      peakAlpha: isUserTriggered ? 0.95 : 0.72 + Math.random() * 0.25,
      width: isUserTriggered ? 1.55 : 1.15 + Math.random() * 0.45,
    })
  }

  const updateBounds = (bounds: DOMRect | null) => {
    if (!bounds || bounds.width <= 0 || bounds.height <= 0 || cssWidth <= 0 || cssHeight <= 0) {
      boundsStrengthTarget = 0
      return
    }
    boundsStrengthTarget = 1
    const padX = 48
    const padY = 44
    boundsTarget[0] = (bounds.left + bounds.width * 0.5) / cssWidth
    boundsTarget[1] = (bounds.top + bounds.height * 0.5) / cssHeight
    boundsTarget[2] = Math.max(0.1, (bounds.width * 0.5 + padX) / cssWidth)
    boundsTarget[3] = Math.max(0.08, (bounds.height * 0.5 + padY) / cssHeight)
  }

  const applyViewport = () => {
    const host = getCanvasHostSize(canvas)
    cssWidth = host.width
    cssHeight = host.height
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    // 银河、黄道光与星场均按整幅画布归一化坐标渲染，
    // 实时紧贴容器尺寸可避免 256px 缓冲桶导致的缩放跳变与防抖回弹。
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
    isEntranceDone: () => entranceElapsed >= 2.4,
    resizeViewport: () => applyViewport(),
    resize(bounds: DOMRect | null) {
      applyViewport()
      updateBounds(bounds)
    },
    burst(x: number, y: number) {
      spawnMeteor(x, y, true)
      const b = bursts[burstCursor]!
      burstCursor = (burstCursor + 1) % bursts.length
      b.x = x * scale
      b.y = y * scale
      b.age = 0
      b.duration = 0.78 + Math.random() * 0.22
      b.alpha = 1
    },
    startConstellation(x: number, y: number) {
      pushTrailNode(x * scale, y * scale, true)
    },
    moveConstellation(x: number, y: number) {
      const px = x * scale
      const py = y * scale
      const last = trailNodes[trailNodes.length - 1]
      if (!last) {
        pushTrailNode(px, py, true)
        return
      }
      const dx = px - last.x
      const dy = py - last.y
      const dist = Math.hypot(dx, dy)
      if (dist >= nextNodeSpacingLogical * scale) {
        pushTrailNode(px, py, false, dx / dist, dy / dist)
      }
    },
    endConstellation() {
      // 笔画自然衰减，无须额外操作。
    },
    draw(time: number, bounds: DOMRect | null, options: CosmosOptions, parallax: ParallaxOffset) {
      if (gl.isContextLost()) return
      const dt = lastTime ? Math.min(Math.max(time - lastTime, 0), MAX_FRAME_DELTA_SECONDS) : 0
      lastTime = time
      entranceElapsed += dt

      updateBounds(bounds)

      const zTarget = options.showZodiac ? 1 : 0
      zodiacSmooth += (zTarget - zodiacSmooth) * (dt > 0 ? 1 - Math.exp(-dt * 3.2) : 1)

      const bBlend = dt > 0 ? 1 - Math.exp(-dt * 5) : 1
      for (let i = 0; i < 4; i++) {
        boundsSmooth[i] = boundsSmooth[i]! + (boundsTarget[i]! - boundsSmooth[i]!) * bBlend
      }
      boundsStrength += (boundsStrengthTarget - boundsStrength) * bBlend

      if (!entranceMeteorFired && entranceElapsed >= 1.85 && options.meteorRate > 0.05) {
        entranceMeteorFired = true
        spawnMeteor(0, 0, false)
        nextAutoMeteorCountdown = 8.5 + Math.random() * 7.5
      }

      if (options.meteorRate > 0.05 && entranceElapsed >= 2.2) {
        nextAutoMeteorCountdown -= dt * options.meteorRate
        if (nextAutoMeteorCountdown <= 0) {
          spawnMeteor(0, 0, false)
          nextAutoMeteorCountdown = 8 + Math.random() * 8
        }
      }

      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i]!
        m.age += dt
        if (m.age >= m.flightDuration + m.afterglowDuration) {
          meteors.splice(i, 1)
        }
      }
      for (let i = 0; i < meteors.length; i++) {
        const m = meteors[i]!
        const travelT = Math.min(m.age, m.flightDuration)
        const headDist = m.speed * travelT
        const hx = m.startX + m.dirX * headDist
        const hy = m.startY + m.dirY * headDist
        let alpha = 0
        let afterglowPhase = 0
        let tailShrink = 1
        if (m.age <= m.flightDuration) {
          const p = m.age / m.flightDuration
          alpha = Math.sin(Math.min(1, p * 3.2) * Math.PI * 0.5) * (1 - Math.pow(p, 2.4) * 0.55)
        } else {
          afterglowPhase = (m.age - m.flightDuration) / m.afterglowDuration
          alpha = 0.45 * Math.pow(1 - afterglowPhase, 2.1)
          tailShrink = 1 - afterglowPhase * 0.35
        }
        const curLen = Math.min(headDist, m.trailLen * tailShrink)
        const base = i * 4
        meteorBufA[base] = hx
        meteorBufA[base + 1] = hy
        meteorBufA[base + 2] = hx - m.dirX * curLen
        meteorBufA[base + 3] = hy - m.dirY * curLen
        meteorBufB[base] = alpha * m.peakAlpha
        meteorBufB[base + 1] = m.width * (1 - afterglowPhase * 0.35)
        meteorBufB[base + 2] = 1
        meteorBufB[base + 3] = afterglowPhase
      }

      let activeBursts = 0
      for (let i = 0; i < bursts.length; i++) {
        const b = bursts[i]!
        if (b.alpha <= 0.001) continue
        b.age += dt
        if (b.age >= b.duration) {
          b.alpha = 0
          continue
        }
        const base = activeBursts * 4
        burstBuf[base] = b.x
        burstBuf[base + 1] = b.y
        burstBuf[base + 2] = Math.min(1, b.age / b.duration)
        burstBuf[base + 3] = b.alpha
        activeBursts++
      }

      for (let i = trailNodes.length - 1; i >= 0; i--) {
        const n = trailNodes[i]!
        n.x += n.vx * dt * scale
        n.y += n.vy * dt * scale
        n.energy -= dt * 0.36
        if (n.energy <= 0.01) trailNodes.splice(i, 1)
      }
      for (let i = 0; i < trailNodes.length; i++) {
        const n = trailNodes[i]!
        const base = i * 4
        trailBuf[base] = n.x
        trailBuf[base + 1] = n.y
        trailBuf[base + 2] = Math.max(0, n.energy)
        trailBuf[base + 3] = n.starSeed
      }

      gl.useProgram(program)
      gl.bindVertexArray(vao)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, nebulaTex)

      gl.uniform2f(uniforms.uRes!, canvas.width, canvas.height)
      gl.uniform1f(uniforms.uScale!, scale)
      gl.uniform1f(uniforms.uTime!, time)
      gl.uniform1f(uniforms.uZodiac!, zodiacSmooth)
      gl.uniform1f(uniforms.uGalaxyStrength!, options.galaxyBrightness)
      gl.uniform2f(uniforms.uParallax!, parallax.x, parallax.y)
      gl.uniform4f(
        uniforms.uAvoidBounds!,
        boundsSmooth[0]!,
        boundsSmooth[1]!,
        boundsSmooth[2]!,
        boundsSmooth[3]!,
      )
      gl.uniform1f(uniforms.uAvoidStrength!, boundsStrength)
      gl.uniform4f(uniforms.uSkyVariety!, mwNoiseShiftX, mwNoiseShiftY, starSeed, entranceElapsed)
      gl.uniform1i(uniforms.uMeteorCount!, meteors.length)
      if (meteors.length > 0) {
        gl.uniform4fv(uniforms.uMeteorsA!, meteorBufA)
        gl.uniform4fv(uniforms.uMeteorsB!, meteorBufB)
      }
      gl.uniform1i(uniforms.uBurstCount!, activeBursts)
      if (activeBursts > 0) gl.uniform4fv(uniforms.uBursts!, burstBuf)
      gl.uniform1i(uniforms.uTrailCount!, trailNodes.length)
      if (trailNodes.length > 0) gl.uniform4fv(uniforms.uTrail!, trailBuf)

      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    dispose(contextLost = false) {
      if (!contextLost && !gl.isContextLost()) {
        gl.deleteTexture(nebulaTex)
        gl.deleteVertexArray(vao)
        gl.deleteProgram(program)
      }
    },
  }
}
