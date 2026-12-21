import whale from '@newtab/assets/ocean/whale.avif'

import { createDynamicScene } from '../meadow/meadowScene'

import { createOceanMotion } from './oceanMotion'
import { OCEAN_PARALLAX, oceanShader } from './oceanShader'
import { createOceanWake } from './oceanWake'
import { createOceanWhaleTexture } from './oceanWhale'

export function createOceanRenderer(canvas: HTMLCanvasElement, disableEntrance = false) {
  return createDynamicScene(
    canvas,
    {
      ocean: {
        whale,
        shader: oceanShader,
        parallax: OCEAN_PARALLAX,
        createMotion: createOceanMotion,
        createWake: createOceanWake,
        createWhaleTexture: createOceanWhaleTexture,
      },
    },
    disableEntrance,
  )
}
