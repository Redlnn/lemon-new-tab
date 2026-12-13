import boyBackFrames from '@newtab/assets/meadow/boy-back-frames.avif'
import boyFrontFrames from '@newtab/assets/meadow/boy-front-frames.avif'
import boyRun from '@newtab/assets/meadow/boy-run.avif'
import boy from '@newtab/assets/meadow/boy.avif'
import catCalico from '@newtab/assets/meadow/cat-calico.avif'
import catRagdoll from '@newtab/assets/meadow/cat-ragdoll.avif'
import catWhite from '@newtab/assets/meadow/cat-white.avif'
import cat from '@newtab/assets/meadow/cat.avif'
import girlBackFrames from '@newtab/assets/meadow/girl-back-frames.avif'
import girlFrontFrames from '@newtab/assets/meadow/girl-front-frames.avif'
import girl from '@newtab/assets/meadow/girl.avif'

import { createMeadowCharacters } from './meadowCharacters'
import { createDynamicScene } from './meadowScene'

export function createMeadowRenderer(canvas: HTMLCanvasElement, disableEntrance = false) {
  return createDynamicScene(
    canvas,
    {
      characters: {
        createCharacters: createMeadowCharacters,
        assets: {
          characters: {
            boy: {
              standing: boy,
              run: boyRun,
              frontFrames: boyFrontFrames,
              backFrames: boyBackFrames,
            },
            girl: {
              standing: girl,
              frontFrames: girlFrontFrames,
              backFrames: girlBackFrames,
            },
          },
          cats: [cat, catWhite, catCalico, catRagdoll],
        },
      },
    },
    disableEntrance,
  )
}
