<script setup lang="ts">
import { MeadowCharacter } from '@/shared/enums'
import { useSettingsStore } from '@/shared/settings'

import { prefersReducedMotion } from '@newtab/shared/motion'
import { useDynamicWallpaper } from '@newtab/shared/wallpaper/dynamic/useDynamicWallpaper'
import { createMeadowRenderer } from '@newtab/shared/wallpaper/meadow'

const emit = defineEmits<{ error: [] }>()
const settings = useSettingsStore()
const canvas = useTemplateRef('canvas')
const { running, night, loseContext, restoreContext, getRenderer, toCanvasPoint } =
  useDynamicWallpaper({
    name: 'meadow',
    create: () => {
      if (!canvas.value) throw new Error('Missing canvas')
      return createMeadowRenderer(
        canvas.value,
        settings.background.dynamic.disableEntrance || prefersReducedMotion.value,
      )
    },
    draw: (renderer, time, bounds, parallax) =>
      renderer.draw(
        time,
        bounds,
        {
          ...settings.background.meadow,
          navigationCloudSize: settings.background.dynamic.navigationCloudSize,
          night: night.value,
        },
        settings.quickLinks.enabled && !settings.quickLinks.useScroll,
        parallax,
      ),
    fps: () => settings.background.dynamic.fps,
    onError: () => emit('error'),
  })
function moveCharacter(x: number, y: number) {
  if (
    running.value &&
    !night.value &&
    settings.background.meadow.clickToMove &&
    settings.background.meadow.character !== MeadowCharacter.None
  )
    getRenderer()?.moveCharacter(...toCanvasPoint(x, y))
}
defineExpose({ moveCharacter })
</script>

<template>
  <div class="dynamic-background" aria-hidden="true">
    <canvas
      ref="canvas"
      class="dynamic-background__canvas"
      @webglcontextlost.prevent="loseContext"
      @webglcontextrestored="restoreContext"
    ></canvas>
  </div>
</template>
