import { beginAsyncProgress } from '@newtab/shared/asyncProgress'

const pendingImageProgress = new WeakMap<HTMLImageElement, () => void>()

export function cancelPendingImages(pendingImages: Set<HTMLImageElement>) {
  for (const image of pendingImages) {
    image.onload = null
    image.onerror = null
    image.src = ''
    pendingImageProgress.get(image)?.()
    pendingImageProgress.delete(image)
  }
  pendingImages.clear()
}

export const fullscreenVertexShader = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

export const fullscreenUvVertexShader = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

export function createSceneContext(canvas: HTMLCanvasElement): WebGL2RenderingContext {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    alpha: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
  })
  if (!gl) throw new Error('WebGL2 unavailable')
  return gl
}

// Scene coordinates start at the top left. Align to fragment quads so derivatives
// at a clipped edge match the full-screen pass, including on odd-sized canvases.
export function setSceneScissor(
  gl: WebGL2RenderingContext,
  scale: number,
  left: number,
  top: number,
  right: number,
  bottom: number,
) {
  const height = gl.drawingBufferHeight
  const x0 = Math.max(0, 2 * Math.floor((left * scale) / 2))
  const x1 = Math.min(gl.drawingBufferWidth, 2 * Math.ceil((right * scale) / 2))
  const y0 = Math.max(0, 2 * Math.floor((height - bottom * scale) / 2))
  const y1 = Math.min(height, 2 * Math.ceil((height - top * scale) / 2))
  if (x1 <= x0 || y1 <= y0) return false
  gl.scissor(x0, y0, x1 - x0, y1 - y0)
  return true
}

interface PendingProgramLink {
  program: WebGLProgram
  vertex: WebGLShader
  fragment: WebGLShader
}

function startProgramLink(
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
): PendingProgramLink {
  const program = gl.createProgram()
  if (!program) throw new Error('Could not create program')

  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)
    if (!shader) throw new Error('Could not create shader')
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    return shader
  }
  let vertex: WebGLShader | null = null
  let fragment: WebGLShader | null = null
  try {
    vertex = compile(gl.VERTEX_SHADER, vertexSource)
    fragment = compile(gl.FRAGMENT_SHADER, fragmentSource)
    gl.linkProgram(program)
    return { program, vertex, fragment }
  } catch (error) {
    if (vertex) gl.deleteShader(vertex)
    if (fragment) gl.deleteShader(fragment)
    gl.deleteProgram(program)
    throw error
  }
}

function finalizeProgramLink(gl: WebGL2RenderingContext, pending: PendingProgramLink) {
  const { program, vertex, fragment } = pending
  try {
    // 延迟到 linkProgram 之后再统一检查状态，避免每次 compileShader 都触发同步驱动阻塞。
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const reason =
        (!gl.getShaderParameter(vertex, gl.COMPILE_STATUS) && gl.getShaderInfoLog(vertex)) ||
        (!gl.getShaderParameter(fragment, gl.COMPILE_STATUS) && gl.getShaderInfoLog(fragment)) ||
        gl.getProgramInfoLog(program) ||
        'Shader linking failed'
      throw new Error(reason)
    }
    gl.detachShader(program, vertex)
    gl.detachShader(program, fragment)
    gl.deleteShader(vertex)
    gl.deleteShader(fragment)
    return program
  } catch (error) {
    gl.deleteShader(vertex)
    gl.deleteShader(fragment)
    gl.deleteProgram(program)
    throw error
  }
}

function collectProgramUniforms(gl: WebGL2RenderingContext, program: WebGLProgram) {
  const uniforms: Record<string, WebGLUniformLocation> = {}
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS)
  for (let i = 0; i < count; i++) {
    const name = gl.getActiveUniform(program, i)!.name.replace(/\[0\]$/, '')
    uniforms[name] = gl.getUniformLocation(program, name)!
  }
  return { program, uniforms }
}

export function linkSceneProgram(
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
) {
  return finalizeProgramLink(gl, startProgramLink(gl, vertexSource, fragmentSource))
}

export function createSceneProgram(
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
) {
  return collectProgramUniforms(gl, linkSceneProgram(gl, vertexSource, fragmentSource))
}

/**
 * 批量提交着色器编译与链接后再统一检查状态，允许驱动并行编译多个 program。
 */
export function createScenePrograms(
  gl: WebGL2RenderingContext,
  specs: ReadonlyArray<{ vertexSource: string; fragmentSource: string }>,
) {
  const pending: PendingProgramLink[] = []
  const finalized: WebGLProgram[] = []
  try {
    for (const spec of specs) {
      pending.push(startProgramLink(gl, spec.vertexSource, spec.fragmentSource))
    }
    while (pending.length > 0) {
      const next = pending.shift()!
      finalized.push(finalizeProgramLink(gl, next))
    }
    return finalized.map((program) => collectProgramUniforms(gl, program))
  } catch (error) {
    for (const item of pending) {
      gl.deleteShader(item.vertex)
      gl.deleteShader(item.fragment)
      gl.deleteProgram(item.program)
    }
    for (const program of finalized) {
      gl.deleteProgram(program)
    }
    throw error
  }
}

export function createNoiseTexture(
  gl: WebGL2RenderingContext,
  image: { S: number; d: Uint8Array<ArrayBuffer> },
) {
  const noise = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, noise)
  const { S, d } = image
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, d)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT)
  return noise
}

export function loadWebGLImageTexture(
  gl: WebGL2RenderingContext,
  options: {
    url: string
    texture: WebGLTexture | null
    pendingImages: Set<HTMLImageElement>
    isDisposed: () => boolean
    unit?: number
    size?: { width: number; height: number }
    clampToMaxTextureSize?: boolean
    minFilter?: number
    restoreBinding?: boolean
    onLoad?: () => void
    onError?: () => void
  },
) {
  const image = new Image()
  // WXT serves these assets from the dev server rather than the extension origin.
  image.crossOrigin = 'anonymous'
  const endProgress = beginAsyncProgress()
  pendingImageProgress.set(image, endProgress)
  options.pendingImages.add(image)
  image.onload = () => {
    options.pendingImages.delete(image)
    pendingImageProgress.delete(image)
    endProgress()
    image.onload = null
    image.onerror = null
    if (options.isDisposed()) return

    let targetWidth = image.naturalWidth
    let targetHeight = image.naturalHeight
    if (options.size) {
      targetWidth = options.size.width
      targetHeight = options.size.height
    } else if (options.clampToMaxTextureSize) {
      const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
      if (targetWidth > limit || targetHeight > limit) {
        const scale = Math.min(limit / targetWidth, limit / targetHeight)
        targetWidth = Math.max(1, Math.floor(targetWidth * scale))
        targetHeight = Math.max(1, Math.floor(targetHeight * scale))
      }
    }

    let source: TexImageSource = image
    if (targetWidth !== image.naturalWidth || targetHeight !== image.naturalHeight) {
      const canvas = document.createElement('canvas')
      canvas.width = targetWidth
      canvas.height = targetHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Could not resize texture image')
      ctx.drawImage(image, 0, 0, targetWidth, targetHeight)
      source = canvas
    }

    const previousUnit =
      options.restoreBinding && options.unit !== undefined
        ? (gl.getParameter(gl.ACTIVE_TEXTURE) as number)
        : undefined
    if (options.unit !== undefined) gl.activeTexture(options.unit)
    const previousTexture = options.restoreBinding
      ? (gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null)
      : null
    gl.bindTexture(gl.TEXTURE_2D, options.texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      options.minFilter ?? gl.LINEAR_MIPMAP_LINEAR,
    )
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    if (options.restoreBinding) {
      gl.bindTexture(gl.TEXTURE_2D, previousTexture)
      if (previousUnit !== undefined) gl.activeTexture(previousUnit)
    }
    options.onLoad?.()
  }
  image.onerror = () => {
    options.pendingImages.delete(image)
    pendingImageProgress.delete(image)
    endProgress()
    image.onload = null
    image.onerror = null
    if (!options.isDisposed()) options.onError?.()
  }
  image.src = options.url
}
