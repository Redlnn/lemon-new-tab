/// <reference lib="webworker" />

import { argbFromHex, sourceColorFromImageBytes } from '@material/material-color-utilities'

import type { MonetScheme } from '@/shared/enums'

import { buildMonetPalette } from './monetScheme'

type MonetWorkerMessage =
  | {
      id: number
      type: 'image'
      imageBitmap: ImageBitmap
      width: number
      height: number
      scheme: MonetScheme
    }
  | {
      id: number
      type: 'source'
      sourceColor: number | string
      darkSourceColor?: number | string
      scheme: MonetScheme
    }

const parseSourceColor = (value: number | string) =>
  typeof value === 'string' ? argbFromHex(value) : value

self.onmessage = (e: MessageEvent<MonetWorkerMessage>) => {
  const data = e.data

  try {
    if (data.type === 'source') {
      const sourceColor = parseSourceColor(data.sourceColor)
      const darkSourceColor =
        data.darkSourceColor !== undefined ? parseSourceColor(data.darkSourceColor) : sourceColor
      const { cssLight, cssDark } = buildMonetPalette(sourceColor, data.scheme, darkSourceColor)
      self.postMessage({ id: data.id, cssLight, cssDark, sourceColor })
      return
    }

    const { id, imageBitmap, width, height, scheme } = data
    try {
      const canvas = new OffscreenCanvas(width, height)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Could not get OffscreenCanvas context')

      ctx.drawImage(imageBitmap, 0, 0)
      const imageData = ctx.getImageData(0, 0, width, height).data

      const sourceColor = sourceColorFromImageBytes(imageData)
      const { cssLight, cssDark } = buildMonetPalette(sourceColor, scheme)

      self.postMessage({ id, cssLight, cssDark, sourceColor })
    } finally {
      imageBitmap.close()
    }
  } catch (error) {
    self.postMessage({ id: data.id, error: String(error) })
  }
}
