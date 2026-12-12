import boyBackFrames from '@newtab/assets/meadow/boy-back-frames.webp'
import boyFrontFrames from '@newtab/assets/meadow/boy-front-frames.webp'
import boyRun from '@newtab/assets/meadow/boy-run.webp'
import boy from '@newtab/assets/meadow/boy.webp'
import catCalico from '@newtab/assets/meadow/cat-calico.webp'
import catRagdoll from '@newtab/assets/meadow/cat-ragdoll.webp'
import catWhite from '@newtab/assets/meadow/cat-white.webp'
import cat from '@newtab/assets/meadow/cat.webp'
import girlBackFrames from '@newtab/assets/meadow/girl-back-frames.webp'
import girlFrontFrames from '@newtab/assets/meadow/girl-front-frames.webp'
import girl from '@newtab/assets/meadow/girl.webp'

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
