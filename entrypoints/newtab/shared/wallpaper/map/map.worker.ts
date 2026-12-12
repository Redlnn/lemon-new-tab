import { generateMap } from './generate'
import type { MapData, MapRequest, MapField } from './model'
import { paintMapDetails, paintTerrain, type MotionData } from './paint'
import { paperTexture } from './paper'
import { createTerrain, sampleMapField } from './terrain'

export type MapFrame = {
  night: boolean
  id: number
  scale: number
  bitmap: ImageBitmap
  details?: ImageBitmap
  paper?: ImageBitmap
  field: MapField
  motion: MotionData
}
export type MapPreview = {
  id: number
  scale: number
  bitmap: ImageBitmap
  preview: true
}
export type MapError = { id: number; error: string }
let previous:
  | {
      key: string
      map: MapData
      field: MapField
      islandLimit: MapRequest['islandLimit']
      lakeKey: string
    }
  | undefined
self.onmessage = (event: MessageEvent<MapRequest>) => {
  const request = event.data
  try {
    if (request.preview) {
      const scale = 0.5
      const canvas = new OffscreenCanvas(
        Math.ceil(request.width * scale),
        Math.ceil(request.height * scale),
      )
      const ctx = canvas.getContext('2d', { alpha: false })!
      const texture = paperTexture(request.seed, request.width, request.height, request.night)
      ctx.drawImage(texture, 0, 0, canvas.width, canvas.height)
      const bitmap = canvas.transferToImageBitmap()
      const preview: MapPreview = {
        id: request.id,
        preview: true,
        scale,
        bitmap,
      }
      self.postMessage(preview, { transfer: [bitmap] })
    }
    const geometryKey = JSON.stringify([
      request.seed,
      request.width,
      request.height,
      request.viewWidth,
      request.viewHeight,
      request.anchorWidth,
      request.anchorHeight,
      request.navigation,
      request.quiet,
      request.compassCandidates,
      request.islandLimit,
      request.showNavigationLake,
      request.navigationLakeSize,
    ])
    const cached = previous?.key === geometryKey ? previous : undefined
    const lakeKey = `${request.showNavigationLake},${request.navigationLakeSize}`
    const terrain = cached ? undefined : createTerrain(request)
    const map =
      cached?.map ??
      generateMap(
        request,
        previous?.islandLimit === request.islandLimit && previous?.lakeKey === lakeKey
          ? previous.map
          : undefined,
        terrain,
      )
    const canvas = new OffscreenCanvas(
      Math.ceil(request.width * request.scale),
      Math.ceil(request.height * request.scale),
    )
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('Map canvas unavailable')
    paintTerrain(ctx, map, request)
    let details: ImageBitmap | undefined
    let paper: ImageBitmap | undefined
    if (request.shoreline) {
      paintMapDetails(ctx, map, request)
    } else {
      const detailCanvas = new OffscreenCanvas(canvas.width, canvas.height)
      paintMapDetails(detailCanvas.getContext('2d')!, map, request)
      details = detailCanvas.transferToImageBitmap()
      const texture = paperTexture(request.seed, request.width, request.height, request.night)
      const paperCanvas = new OffscreenCanvas(texture.width, texture.height)
      paperCanvas.getContext('2d')!.drawImage(texture, 0, 0)
      paper = paperCanvas.transferToImageBitmap()
    }
    const bitmap = canvas.transferToImageBitmap()
    const { seed, navigation, compass, places, rails, waves, ships } = map
    const field = cached?.field ?? sampleMapField(request, terrain)
    const fieldValues = field.values.slice()
    const frame: MapFrame = {
      night: request.night,
      id: request.id,
      scale: request.scale,
      bitmap,
      details,
      paper,
      field: { ...field, values: fieldValues },
      motion: {
        seed,
        navigation,
        navigationLakeCenter: map.navigationLakeCenter,
        compass,
        places,
        rails,
        waves,
        ships,
      },
    }
    self.postMessage(frame, {
      transfer: [bitmap, ...(paper && details ? [paper, details] : []), fieldValues.buffer],
    })
    previous = { key: geometryKey, map, field, islandLimit: request.islandLimit, lakeKey }
  } catch (error) {
    self.postMessage({ id: request.id, error: String(error) })
  }
}
