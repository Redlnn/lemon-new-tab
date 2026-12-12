import { loadWebGLImageTexture } from '../dynamic/webgl'

export function createOceanWhaleTexture(
  gl: WebGL2RenderingContext,
  url: string,
  pendingImages: Set<HTMLImageElement>,
  isDisposed: () => boolean,
) {
  const texture = gl.createTexture()
  if (!texture) throw new Error('Could not create whale texture')
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

  loadWebGLImageTexture(gl, {
    url,
    texture,
    pendingImages,
    isDisposed,
    clampToMaxTextureSize: true,
    restoreBinding: true,
    minFilter: gl.LINEAR_MIPMAP_LINEAR,
    onError: () => console.error('[ocean] Could not load whale image'),
  })
  return texture
}
