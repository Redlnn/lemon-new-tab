import type { CURRENT_CONFIG_SCHEMA } from '@/shared/settings/current'

import {
  DYNAMIC_PARALLAX_STRENGTH,
  type ParallaxOffset,
} from '@newtab/composables/useBackgroundParallax'
import { beginAsyncProgress } from '@newtab/shared/asyncProgress'

import { createActorTexture } from '../dynamic/actorTexture'
import { createFieldTextures } from '../dynamic/fieldTextures'
import { fieldGridSize, snapshotField, snapshotResizedField } from '../dynamic/fieldTransition'
import { easeInOutQuad, sampleBlendedField } from '../dynamic/math'
import { createTerrain } from '../dynamic/terrain'
import {
  canvasViewportSize,
  getCanvasHostSize,
  MAX_FRAME_DELTA_SECONDS,
  setCanvasViewportStyle,
} from '../dynamic/viewport'
import { createWaterCaustics } from '../dynamic/waterCaustics'
import { createWaterTrail } from '../dynamic/waterTrail'
import {
  createNoiseTexture,
  createSceneContext,
  createSceneProgram,
  fullscreenVertexShader,
  setSceneScissor,
} from '../dynamic/webgl'

import { createBeachFish } from './beachFish'
import {
  beachRegionsSeparate,
  createBeachIslands,
  shouldRepositionBeachIslands,
  type BeachRect,
} from './beachIslands'
import {
  BEACH_PARALLAX,
  beachFishFragment,
  beachFishVertex,
  beachFragmentShader,
} from './beachShaders'

const STEP = 5
const ZERO_PARALLAX: ParallaxOffset = { x: 0, y: 0 }
type BeachOptions = CURRENT_CONFIG_SCHEMA['background']['beach'] & { night: boolean }
type Field = { s: Float32Array }
type Bounds = { left: number; top: number; width: number; height: number }

export function createBeachScene(
  cv: HTMLCanvasElement,
  treesCanvas: HTMLCanvasElement,
  treeUrls: string[],
  disableEntrance = false,
  showMainIsland = true,
) {
  const gl = createSceneContext(cv)
  try {
    return initializeBeachScene(gl, cv, treesCanvas, treeUrls, disableEntrance, showMainIsland)
  } catch (error) {
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    throw error
  }
}

function initializeBeachScene(
  gl: WebGL2RenderingContext,
  cv: HTMLCanvasElement,
  treesCanvas: HTMLCanvasElement,
  treeUrls: string[],
  disableEntrance: boolean,
  showMainIsland: boolean,
) {
  const maxTextureSize: number = gl.getParameter(gl.MAX_TEXTURE_SIZE)
  const P = {
    sigma: 85,
    warp: 34,
    shallow: 260,
    shoal: 110,
    speed: 22,
    runup: 120,
    wave: 1.6,
    spacing: 70,
    waves: 1,
    grain: 1,
    quality: 2,
    palms: 4,
    kayaks: 2,
    birds: 3,
    night: false,
  }
  const treeContext = treesCanvas.getContext('2d')
  if (!treeContext) throw new Error('Canvas 2D unavailable')
  const seed = (Math.random() * 1e6) | 0
  const terrain = createTerrain(
    seed,
    STEP,
    () => P.sigma,
    () => P.warp,
  )
  const { makeNoiseImage, computeField, sampleArr } = terrain
  const initialSize = getCanvasHostSize(cv)
  let W = initialSize.width,
    H = initialSize.height,
    Gw = 1,
    Gh = 1

  const { program, uniforms } = createSceneProgram(gl, fullscreenVertexShader, beachFragmentShader)
  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  const noise = createNoiseTexture(gl, makeNoiseImage())
  const fieldStorage = createFieldTextures(gl)
  const birdTexture = createActorTexture(gl, 8)
  const trailTexture = createActorTexture(gl, 9)
  trailTexture.upload(0)
  let causticsTexture: WebGLTexture | null = null
  const fieldTextures = fieldStorage.textures
  let current: Field | null = null,
    previous: Field | null = null
  let fromIndex = 0,
    toIndex = 1,
    currentMix = 1,
    entranceDone = false,
    transitionStart = 0,
    transitionDuration = 1800,
    sceneTime = 0
  let scale = 1,
    lastBounds = '',
    layoutKey = '',
    lastTime = 0
  let islandViewport: { width: number; height: number } | null = null
  let islands: BeachRect[] = []
  let groups: BeachRect[] = []
  let treesDirty = true
  let px = 0,
    py = 0,
    lastTreePx = 0,
    lastTreePy = 0
  type Tree = { x: number; y: number; variant: number; mirror: number; size: number }
  let trees: Tree[] = [],
    previousTrees: Tree[] = []
  const kay = new Float32Array(16),
    ripples = new Float32Array(24)
  type PalmSprite = {
    image: HTMLImageElement
    nightImage: HTMLImageElement | HTMLCanvasElement
    shadow: HTMLCanvasElement
    shadowPad: number
    footX: number
    footY: number
    extent: number
  }
  const preparePalm = (image: HTMLImageElement): PalmSprite => {
    const rawShadow = document.createElement('canvas')
    rawShadow.width = image.naturalWidth
    rawShadow.height = image.naturalHeight
    const ctx = rawShadow.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Could not prepare palm shadow')
    ctx.drawImage(image, 0, 0)
    const { data, width, height } = ctx.getImageData(0, 0, rawShadow.width, rawShadow.height)
    let left = width,
      right = -1,
      top = height
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3]! < 180) continue
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
      }
    }
    let bottom = -1
    for (let y = height - 1; y >= 0 && bottom < 0; y--) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3]! >= 180) {
          bottom = y
          break
        }
      }
    }
    let sumX = 0,
      count = 0
    for (let y = Math.max(0, bottom - 3); y <= bottom; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3]! >= 180) {
          sumX += x
          count++
        }
      }
    }
    ctx.globalCompositeOperation = 'source-in'
    ctx.fillStyle = '#456759'
    ctx.fillRect(0, 0, width, height)
    const extent =
      bottom < 0 ? Math.max(width, height) : Math.max(right - left + 1, bottom - top + 1)
    // 预烘焙阴影模糊与夜间色调，避免视差逐帧重绘树木时反复执行 2D Canvas 滤镜。
    const shadowPad = Math.ceil(extent * 0.08)
    const shadow = document.createElement('canvas')
    shadow.width = width + shadowPad * 2
    shadow.height = height + shadowPad * 2
    const shadowCtx = shadow.getContext('2d')
    if (shadowCtx) {
      shadowCtx.filter = `blur(${(extent * 0.015).toFixed(1)}px)`
      shadowCtx.drawImage(rawShadow, shadowPad, shadowPad)
    }
    const nightImage = document.createElement('canvas')
    nightImage.width = width
    nightImage.height = height
    const nightCtx = nightImage.getContext('2d')
    if (nightCtx) {
      nightCtx.filter = 'grayscale(1) sepia(1) hue-rotate(182deg) saturate(2.2) brightness(0.31)'
      nightCtx.drawImage(image, 0, 0)
    }
    return {
      image,
      nightImage: nightCtx ? nightImage : image,
      shadow: shadowCtx ? shadow : rawShadow,
      shadowPad: shadowCtx ? shadowPad : 0,
      footX: count ? sumX / count : width / 2,
      footY: bottom < 0 ? height : bottom + 1,
      extent,
    }
  }
  const sprites: (PalmSprite | undefined)[] = []
  const endImageProgress: (() => void)[] = []
  const images = treeUrls.map((url, index) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    const endProgress = beginAsyncProgress()
    endImageProgress.push(endProgress)
    img.onload = () => {
      endProgress()
      sprites[index] = preparePalm(img)
      treesDirty = true
    }
    img.onerror = () => {
      endProgress()
    }
    img.src = url
    return img
  })
  const createAgent = (bird: boolean) => ({
    x: Math.random() * W,
    y: Math.random() * H,
    angle: Math.random() * 6.28,
    phase: Math.random() * 6.28,
    speed: bird ? 40 : 7 + Math.random() * 3,
    bird,
  })
  const kayakCapacity = kay.length / 4
  // Sample every 0.75s for a nine-second trail, independent of frame rate.
  const wake = new Float32Array(kayakCapacity * 12 * 4).fill(-1)
  const avoidance = new Float32Array(kayakCapacity)
  const nextWakeSlot = new Uint8Array(kayakCapacity)
  const lastWake = new Float64Array(kayakCapacity).fill(-Infinity)
  const agents = Array.from({ length: kayakCapacity }, () => createAgent(false))
  const upload = (index: number, field: Field) => {
    fieldStorage.resize(Gw, Gh)
    fieldStorage.upload(index, field.s)
  }
  const randomForLayout = () => {
    let n = seed
    return () => {
      n = Math.imul(n ^ (n >>> 15), 2246822519)
      n = Math.imul(n ^ (n >>> 13), 3266489917)
      return ((n ^= n >>> 16) >>> 0) / 4294967296
    }
  }
  const setLayout = (
    bounds: Bounds | null,
    reset = false,
    startField?: Field,
    showMainIsland = true,
  ) => {
    const main =
      showMainIsland && bounds
        ? {
            x: bounds.left - bounds.width * 0.05,
            y: bounds.top + Math.min(20, bounds.height * 0.1),
            w: bounds.width * 1.1,
            h: bounds.height - Math.min(20, bounds.height * 0.1),
          }
        : null
    const key = `${W},${H},${main?.x},${main?.y},${main?.w},${main?.h}`
    if (!reset && key === layoutKey) return
    layoutKey = key
    const random = randomForLayout()
    const gap = Math.max(300, (P.sigma * 300) / 85)
    const needsIslands =
      !islandViewport ||
      shouldRepositionBeachIslands(islandViewport, W, H) ||
      (main && islands.some((island) => !beachRegionsSeparate(island, main, gap))) ||
      islands.some((island, i) =>
        islands.slice(i + 1).some((other) => !beachRegionsSeparate(island, other, gap)),
      )
    if (needsIslands) {
      islands = createBeachIslands(W, H, main, random, gap)
      islandViewport = { width: W, height: H }
      // Nearby virtual icons create different, irregular coastlines.
      groups = islands.flatMap((island) => {
        const count = 1 + Math.floor(random() * 3)
        if (count === 1) return [island]
        const horizontal = island.w >= island.h
        return Array.from({ length: count }, (_, i) => {
          const offset = i / (count - 1)
          const w = island.w * (horizontal ? 0.4 + random() * 0.25 : 0.65 + random() * 0.25)
          const h = island.h * (horizontal ? 0.65 + random() * 0.25 : 0.4 + random() * 0.25)
          return {
            x: island.x + (island.w - w) * (horizontal ? offset : random()),
            y: island.y + (island.h - h) * (horizontal ? random() : offset),
            w,
            h,
          }
        })
      })
    }
    const all = main ? [main, ...groups] : groups
    const next = computeField(
      all.map((r) => ({ cx: r.x + r.w / 2, cy: r.y + r.h / 2, hw: r.w / 2 - 4, hh: r.h / 2 - 2 })),
    )
    const firstLayout = !previous || !current
    const before =
      startField ??
      (previous && current
        ? { s: snapshotField(previous.s, current.s, currentMix, Gw, Gh, Gw, Gh, 0, STEP) }
        : computeField([]))
    previous = before
    current = next
    fromIndex = 0
    toIndex = 1
    upload(fromIndex, before)
    upload(toIndex, next)
    currentMix = before === next ? 1 : 0
    transitionStart = firstLayout && disableEntrance ? sceneTime - 2600 : sceneTime
    transitionDuration = firstLayout ? 2600 : 1800
    treesDirty = true
    for (let i = 0; i < kayakCapacity; i++) {
      const agent = agents[i]!
      if (sampleArr(next.s, agent.x, agent.y) >= 150) continue
      for (let attempt = 0; attempt < 200; attempt++) {
        const x = random() * W,
          y = random() * H
        if (sampleArr(next.s, x, y) < 170) continue
        wake.fill(-1, i * 48, (i + 1) * 48)
        agent.x = x
        agent.y = y
        break
      }
    }
    previousTrees = currentMix < 1 ? trees : []
    trees = []
    for (let tries = 0; tries < 1800 && trees.length < P.palms; tries++) {
      const x = 30 + random() * (W - 60),
        y = 55 + random() * (H - 90)
      if (sampleArr(next.s, x, y) > -28 || sampleArr(next.s, x, y) < -75) continue
      if (
        main &&
        x > main.x - 50 &&
        x < main.x + main.w + 50 &&
        y > main.y - 50 &&
        y < main.y + main.h + 50
      )
        continue
      if (trees.some((tree) => Math.hypot(tree.x - x, tree.y - y) < 100)) continue
      trees.push({
        x,
        y,
        variant: Math.floor(random() * images.length),
        mirror: random() < 0.5 ? -1 : 1,
        size: 65 + random() * 30,
      })
    }
  }
  const resizeViewport = (trim = false) => {
    const {
      width,
      height,
      scale: nextScale,
    } = canvasViewportSize(
      cv,
      Math.min(window.devicePixelRatio || 1, P.quality),
      scale,
      trim,
      maxTextureSize,
    )
    if (cv.style.width && scale === nextScale && cv.width === width && cv.height === height)
      return false
    scale = nextScale
    if (cv.width !== width) cv.width = width
    if (cv.height !== height) cv.height = height
    treesCanvas.width = width
    treesCanvas.height = height
    setCanvasViewportStyle(cv, scale)
    setCanvasViewportStyle(treesCanvas, scale)
    treesDirty = true
    return true
  }
  const resize = (bounds: Bounds | null) => {
    resizeViewport(true)
    const { width: widthCss, height: heightCss } = getCanvasHostSize(cv)
    if (current && W === widthCss && H === heightCss) return
    const oldWidth = Gw,
      oldHeight = Gh,
      oldFrom = previous,
      oldTo = current,
      oldMix = currentMix
    W = widthCss
    H = heightCss
    ;({ cols: Gw, rows: Gh } = fieldGridSize(W, H, STEP))
    terrain.resize(Gw, Gh)
    const oldField =
      oldFrom && oldTo
        ? {
            s: snapshotResizedField(
              oldFrom.s,
              oldTo.s,
              oldMix,
              oldWidth,
              oldHeight,
              Gw,
              Gh,
              P.sigma,
              STEP,
            ),
          }
        : undefined
    setLayout(bounds, true, oldField, showMainIsland)
    lastBounds = ''
  }
  const drawRegion = (
    x: number,
    y: number,
    left: number,
    top: number,
    right: number,
    bottom: number,
  ) => {
    if (setSceneScissor(gl, scale, x + left, y + top, x + right, y + bottom))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  let pendingField: { sigma: number; warp: number; palms: number; since: number } | undefined
  const activeRipples: { x: number; y: number; start: number }[] = []
  const waterTrail = createWaterTrail()
  const isWaterPoint = (x: number, y: number) =>
    Boolean(
      previous &&
      current &&
      x >= 0 &&
      y >= 0 &&
      x < W &&
      y < H &&
      sampleBlendedField(previous.s, current.s, currentMix, sampleArr, x, y) > 2,
    )
  const fish = createBeachFish()
  const createFishPass = () => {
    const { program, uniforms } = createSceneProgram(gl, beachFishVertex, beachFishFragment)
    const vao = gl.createVertexArray()
    const buffer = gl.createBuffer()
    if (!vao || !buffer) throw new Error('Could not create beach fish buffers')
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, fish.data.byteLength, gl.DYNAMIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0)
    gl.vertexAttribDivisor(0, 1)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16)
    gl.vertexAttribDivisor(1, 1)
    return { program, uniforms, vao, buffer }
  }
  let fishPass: ReturnType<typeof createFishPass> | undefined

  const drawFish = (count: number, time: number, night: boolean) => {
    if (!count) return
    fishPass ??= createFishPass()
    const { program, uniforms: u, vao, buffer } = fishPass
    gl.useProgram(program)
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, fish.data, 0, count * 5)
    gl.uniform1i(u.uFA!, 1)
    gl.uniform1i(u.uFB!, 2)
    gl.uniform2f(u.uRes!, cv.width / scale, cv.height / scale)
    gl.uniform2f(u.uParallax!, px, py)
    gl.uniform2f(u.uGrid!, Gw, Gh)
    gl.uniform1f(u.uStep!, STEP)
    gl.uniform1f(u.uMix!, currentMix)
    gl.uniform1f(u.uTime!, time)
    gl.uniform1f(u.uNight!, night ? 1 : 0)
    gl.uniform1f(u.uShoal!, P.shoal)
    gl.enable(gl.BLEND)
    gl.uniform1i(u.uFishShadow!, 1)
    gl.blendFunc(gl.ZERO, gl.SRC_COLOR)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count)
    gl.uniform1i(u.uFishShadow!, 0)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count)
    gl.disable(gl.BLEND)
  }

  const draw = (
    time: number,
    bounds: Bounds | null,
    options: BeachOptions,
    parallax: ParallaxOffset = ZERO_PARALLAX,
  ) => {
    sceneTime = time * 1000
    px = parallax.x * DYNAMIC_PARALLAX_STRENGTH
    py = parallax.y * DYNAMIC_PARALLAX_STRENGTH
    if (P.night !== options.night) {
      if (!options.night) wake.fill(-1)
      P.night = options.night
      treesDirty = true
    }
    P.shoal = options.shoal
    P.shallow = options.shallow
    const visibleKayaks = options.night && options.restKayaksAtNight ? 0 : options.kayaks
    if (visibleKayaks < P.kayaks) wake.fill(-1, visibleKayaks * 48)
    P.kayaks = visibleKayaks
    P.birds = options.birds
    const mainIslandChanged = showMainIsland !== options.showMainIsland
    showMainIsland = options.showMainIsland
    if (P.sigma !== options.sigma || P.warp !== options.warp || P.palms !== options.palms) {
      if (
        !pendingField ||
        pendingField.sigma !== options.sigma ||
        pendingField.warp !== options.warp ||
        pendingField.palms !== options.palms
      )
        pendingField = {
          sigma: options.sigma,
          warp: options.warp,
          palms: options.palms,
          since: time,
        }
      else if (time - pendingField.since >= 0.18) {
        P.sigma = pendingField.sigma
        P.warp = pendingField.warp
        P.palms = pendingField.palms
        pendingField = undefined
        setLayout(bounds, true, undefined, options.showMainIsland)
      }
    } else pendingField = undefined
    const key = bounds ? `${bounds.left},${bounds.top},${bounds.width},${bounds.height}` : ''
    if (mainIslandChanged || key !== lastBounds) {
      lastBounds = key
      setLayout(bounds, false, undefined, options.showMainIsland)
    }
    if (!current || !previous) return
    currentMix = easeInOutQuad((sceneTime - transitionStart) / transitionDuration)
    const dt = lastTime ? Math.min(time - lastTime, MAX_FRAME_DELTA_SECONDS) : 0
    lastTime = time
    const fromField = previous.s
    const toField = current.s
    const fishCount = fish.update(options.fishSchools, W, H, dt, (x, y) =>
      sampleBlendedField(fromField, toField, currentMix, sampleArr, x, y),
    )
    kay.fill(0)
    while (agents.length < kayakCapacity + P.birds) agents.push(createAgent(true))
    agents.length = kayakCapacity + P.birds
    // Predict closest approach from the same frame for both boats.
    avoidance.fill(0)
    for (let i = 0; i < P.kayaks; i++) {
      const a = agents[i]!
      for (let j = i + 1; j < P.kayaks; j++) {
        const b = agents[j]!
        const dx = b.x - a.x
        const dy = b.y - a.y
        const vx = b.speed * Math.cos(b.angle) - a.speed * Math.cos(a.angle)
        const vy = b.speed * Math.sin(b.angle) - a.speed * Math.sin(a.angle)
        const t = -(dx * vx + dy * vy) / Math.max(0.001, vx * vx + vy * vy)
        if (t < 0) continue
        const risk = Math.max(
          0,
          1 - Math.hypot(dx, dy) / 85,
          (1 - Math.min(1, Math.hypot(dx + t * vx, dy + t * vy) / 76)) * (1 - t / 10),
        )
        if (risk === 0) continue
        // Both turn starboard in a head-on encounter. Only the trailing boat yields when overtaking.
        if (dx * Math.cos(a.angle) + dy * Math.sin(a.angle) >= 0)
          avoidance[i] = Math.max(avoidance[i]!, risk)
        if (dx * Math.cos(b.angle) + dy * Math.sin(b.angle) <= 0)
          avoidance[j] = Math.max(avoidance[j]!, risk)
      }
    }
    const birds = birdTexture.reserve(P.birds)
    agents.forEach((agent, i) => {
      if (!agent.bird && i >= P.kayaks) return
      const margin = 70
      const aheadX = agent.x + Math.cos(agent.angle) * 100,
        aheadY = agent.y + Math.sin(agent.angle) * 100
      if (
        aheadX < margin ||
        aheadX > W - margin ||
        aheadY < margin ||
        aheadY > H - margin ||
        (!agent.bird && sampleArr(current!.s, aheadX, aheadY) < 150)
      ) {
        const gx = agent.bird
          ? W / 2 - agent.x
          : sampleArr(current!.s, agent.x + 12, agent.y) -
            sampleArr(current!.s, agent.x - 12, agent.y) +
            (W / 2 - agent.x) * 0.015
        const gy = agent.bird
          ? H / 2 - agent.y
          : sampleArr(current!.s, agent.x, agent.y + 12) -
            sampleArr(current!.s, agent.x, agent.y - 12) +
            (H / 2 - agent.y) * 0.015
        const delta = Math.atan2(
          Math.sin(Math.atan2(gy, gx) - agent.angle),
          Math.cos(Math.atan2(gy, gx) - agent.angle),
        )
        agent.angle += Math.sign(delta) * Math.min(Math.abs(delta), dt)
      } else if (!agent.bird) agent.angle += avoidance[i]! * dt
      agent.phase += dt * (agent.bird ? 4 : 2.4)
      const distance = agent.speed * dt * (agent.bird ? 1 : 1 - avoidance[i]! * 0.75)
      agent.x += Math.cos(agent.angle) * distance
      agent.y += Math.sin(agent.angle) * distance
      if (!agent.bird && options.night && time - lastWake[i]! >= 0.75) {
        const slot = nextWakeSlot[i]!
        const offset = (i * 12 + slot) * 4
        wake[offset] = agent.x - 17 * Math.cos(agent.angle)
        wake[offset + 1] = agent.y - 17 * Math.sin(agent.angle)
        wake[offset + 2] = agent.angle
        wake[offset + 3] = time
        nextWakeSlot[i] = (slot + 1) % 12
        lastWake[i] = time
      }
      const data = agent.bird ? birds : kay
      const offset = (agent.bird ? i - kayakCapacity : i) * 4
      data[offset] = agent.x
      data[offset + 1] = agent.y
      data[offset + 2] = agent.angle
      data[offset + 3] = agent.bird ? 0.68 + 0.32 * Math.cos(agent.phase) : agent.phase
    })
    ripples.fill(0)
    for (let i = activeRipples.length - 1; i >= 0; i--) {
      const ripple = activeRipples[i]!
      const age = time - ripple.start
      if (age >= 4) activeRipples.splice(i, 1)
      else {
        const offset = i * 4
        ripples[offset] = ripple.x
        ripples[offset + 1] = ripple.y
        ripples[offset + 2] = age
        ripples[offset + 3] = 1
      }
    }
    const trail = waterTrail.pack(time, trailTexture)
    const causticsOpacity = options.waterCaustics ? 1 - options.waterTransparency / 100 : 0
    if (causticsOpacity > 0 && !causticsTexture) causticsTexture = createWaterCaustics(gl)
    birdTexture.upload(P.birds)
    gl.viewport(0, 0, cv.width, cv.height)
    gl.useProgram(program)
    gl.bindVertexArray(vao)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, noise)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, fieldTextures[fromIndex]!)
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, fieldTextures[toIndex]!)
    const u = uniforms
    gl.uniform1i(u.uNoise!, 0)
    gl.uniform1i(u.uFA!, 1)
    gl.uniform1i(u.uFB!, 2)
    gl.uniform2f(u.uRes!, cv.width / scale, cv.height / scale)
    gl.uniform2f(u.uParallax!, px, py)
    gl.uniform2f(u.uGrid!, Gw, Gh)
    gl.activeTexture(gl.TEXTURE7)
    gl.bindTexture(gl.TEXTURE_2D, causticsTexture ?? noise)
    gl.uniform1i(u.uWaterCaustics!, 7)
    gl.uniform1f(u.uWaterCausticsScale!, options.waterDensity / 100)
    gl.uniform1f(u.uWaterCausticsOpacity!, causticsOpacity)
    gl.uniform1f(u.uScale!, scale)
    gl.uniform1f(u.uSeed!, (seed % 997) * 0.37)
    gl.uniform1f(u.uStep!, STEP)
    gl.uniform1f(u.uMix!, currentMix)
    gl.uniform1f(u.uTime!, time)
    gl.uniform1f(u.uSpeed!, P.speed)
    gl.uniform1f(u.uRunup!, P.runup)
    gl.uniform1f(u.uShallow!, P.shallow)
    gl.uniform1f(u.uShoal!, P.shoal)
    gl.uniform1f(u.uGrain!, P.grain)
    gl.uniform1f(u.uWave!, P.wave)
    gl.uniform1f(u.uSigma!, P.sigma)
    gl.uniform1f(u.uSpacing!, P.spacing)
    gl.uniform1f(u.uWaves!, P.waves)
    gl.uniform1f(u.uNight!, options.night ? 1 : 0)
    gl.uniform1f(u.uKayN!, 0)
    gl.uniform1i(u.uBirdN!, 0)
    gl.uniform4fv(u.uKay!, kay)
    birdTexture.bind()
    gl.uniform1i(u.uBird!, 8)
    trailTexture.bind()
    gl.uniform1i(u.uTrail!, 9)
    gl.uniform1i(u.uTrailN!, trail.count)
    gl.uniform4f(u.uTrailBounds!, ...trail.bounds)
    gl.uniform4fv(u.uRip!, ripples)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    // Only shade boats, birds and their shadows where they can affect the image.
    // Align to 2px so derivatives use the same pixel groups as the full-screen pass.
    gl.uniform1f(u.uKayN!, P.kayaks)
    if (options.night) gl.uniform4fv(u.uWake!, wake)
    gl.uniform1i(u.uBirdN!, P.birds)
    const surfaceOffX = px * BEACH_PARALLAX.surface,
      surfaceOffY = py * BEACH_PARALLAX.surface
    const birdOffX = px * BEACH_PARALLAX.bird,
      birdOffY = py * BEACH_PARALLAX.bird
    gl.enable(gl.SCISSOR_TEST)
    try {
      for (let i = 0; i < agents.length; i++) {
        const agent = agents[i]!
        if (!agent.bird && i >= P.kayaks) continue
        if (agent.bird) {
          drawRegion(agent.x + birdOffX, agent.y + birdOffY, -22, -22, 22, 22)
          drawRegion(agent.x + 34 + surfaceOffX, agent.y + 55 + surfaceOffY, -22, -22, 22, 22)
        } else if (options.night)
          drawRegion(agent.x + surfaceOffX, agent.y + surfaceOffY, -135, -135, 135, 135)
        else drawRegion(agent.x + surfaceOffX, agent.y + surfaceOffY, -44, -44, 56, 60)
      }
    } finally {
      gl.disable(gl.SCISSOR_TEST)
    }
    drawFish(fishCount, time, options.night)
    if (!entranceDone && currentMix >= 1) entranceDone = true
    const treeParallaxMoved = Math.abs(px - lastTreePx) > 1e-3 || Math.abs(py - lastTreePy) > 1e-3
    if (!treesDirty && currentMix >= 1 && !treeParallaxMoved) return
    treesDirty = false
    lastTreePx = px
    lastTreePy = py
    const canopyDeltaX = px * (BEACH_PARALLAX.canopy - BEACH_PARALLAX.surface)
    const canopyDeltaY = py * (BEACH_PARALLAX.canopy - BEACH_PARALLAX.surface)
    const hasCanopyShift = canopyDeltaX !== 0 || canopyDeltaY !== 0
    treeContext.setTransform(scale, 0, 0, scale, 0, 0)
    treeContext.clearRect(0, 0, treesCanvas.width / scale, treesCanvas.height / scale)
    for (let i = 0; i < previousTrees.length + trees.length; i++) {
      const old = i < previousTrees.length
      const tree = old ? previousTrees[i]! : trees[i - previousTrees.length]!
      const opacity = old ? 1 - currentMix : currentMix
      const fieldAtFoot = sampleBlendedField(
        previous.s,
        current.s,
        currentMix,
        sampleArr,
        tree.x,
        tree.y,
      )
      const visibleOpacity = opacity * Math.max(0, Math.min(1, -fieldAtFoot / 8))
      if (visibleOpacity <= 0) continue
      const sprite = sprites[tree.variant]
      if (!sprite) continue
      const { image, nightImage, shadow, shadowPad, footX, footY, extent } = sprite
      const factor = tree.size / extent
      const x = -footX * factor,
        y = -footY * factor
      const width = image.naturalWidth * factor
      const height = image.naturalHeight * factor
      const baseX = tree.x + surfaceOffX
      const baseY = tree.y + surfaceOffY
      treeContext.save()
      treeContext.translate(baseX, baseY)
      treeContext.scale(tree.mirror, 1)
      treeContext.globalAlpha = 0.2 * visibleOpacity
      // Project around the actual opaque foot so the shadow starts at the trunk.
      treeContext.transform(0.85, 0.08, 0, -0.5, 0, 0)
      treeContext.drawImage(
        shadow,
        x - shadowPad * factor,
        y - shadowPad * factor,
        shadow.width * factor,
        shadow.height * factor,
      )
      treeContext.restore()
      treeContext.save()
      treeContext.translate(baseX, baseY)
      treeContext.globalAlpha = visibleOpacity
      treeContext.fillStyle = options.night ? 'rgba(8, 17, 30, 0.34)' : 'rgba(69, 103, 89, 0.25)'
      treeContext.beginPath()
      treeContext.ellipse(
        0,
        0,
        options.night ? 3.5 : 2.5,
        options.night ? 1.7 : 1.2,
        0,
        0,
        Math.PI * 2,
      )
      treeContext.fill()
      if (hasCanopyShift) {
        const crownHeight = Math.max(20, footY * factor)
        const shearX = Math.max(-0.1, Math.min(0.1, -canopyDeltaX / crownHeight))
        const scaleY = Math.max(0.92, Math.min(1.08, 1 - (canopyDeltaY * 0.5) / crownHeight))
        treeContext.transform(1, 0, shearX, scaleY, 0, 0)
      }
      treeContext.scale(tree.mirror, 1)
      treeContext.drawImage(options.night ? nightImage : image, x, y, width, height)
      treeContext.restore()
    }
    if (currentMix >= 1) previousTrees = []
  }
  return {
    isContextLost: () => gl.isContextLost(),
    isEntranceDone: () => entranceDone,
    resize,
    resizeViewport,
    draw,
    ripple(x: number, y: number) {
      const wx = x - px * BEACH_PARALLAX.surface,
        wy = y - py * BEACH_PARALLAX.surface
      if (!isWaterPoint(wx, wy)) return
      if (activeRipples.length === 6) activeRipples.shift()
      activeRipples.push({ x: wx, y: wy, start: sceneTime / 1000 })
    },
    startWaveTrail(x: number, y: number) {
      waterTrail.start(
        x - px * BEACH_PARALLAX.surface,
        y - py * BEACH_PARALLAX.surface,
        sceneTime / 1000,
        isWaterPoint,
      )
    },
    moveWaveTrail(x: number, y: number) {
      waterTrail.move(
        x - px * BEACH_PARALLAX.surface,
        y - py * BEACH_PARALLAX.surface,
        sceneTime / 1000,
        isWaterPoint,
      )
    },
    endWaveTrail() {
      waterTrail.end()
    },
    dispose(contextLost = false) {
      for (const img of images) {
        img.onload = null
        img.onerror = null
        img.src = ''
      }
      for (const end of endImageProgress) end()
      if (!contextLost) gl.getExtension('WEBGL_lose_context')?.loseContext()
      treesCanvas.width = treesCanvas.height = 1
    },
  }
}
