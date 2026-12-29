<script setup lang="ts">
import { useSettingsStore } from '@/shared/settings'

import { prefersReducedMotion } from '@newtab/shared/motion'
import { createCosmosScene } from '@newtab/shared/wallpaper/cosmos/cosmosScene'
import { useDynamicWallpaper } from '@newtab/shared/wallpaper/dynamic/useDynamicWallpaper'

const emit = defineEmits<{ error: [] }>()
const settings = useSettingsStore()
const canvas = useTemplateRef('canvas')
const { running, loseContext, restoreContext, getRenderer, toCanvasPoint } = useDynamicWallpaper({
  name: 'cosmos',
  create: () => {
    if (!canvas.value) throw new Error('Missing canvas')
    return createCosmosScene(
      canvas.value,
      settings.background.dynamic.disableEntrance || prefersReducedMotion.value,
    )
  },
  draw: (renderer, time, bounds, parallax) =>
    renderer.draw(time, bounds, settings.background.cosmos, parallax),
  fps: () => settings.background.dynamic.fps,
  onError: () => emit('error'),
})

function burst(x: number, y: number) {
  if (running.value) getRenderer()?.burst(...toCanvasPoint(x, y))
}
function startConstellation(x: number, y: number) {
  getRenderer()?.startConstellation(...toCanvasPoint(x, y))
}
function moveConstellation(x: number, y: number) {
  if (running.value) getRenderer()?.moveConstellation(...toCanvasPoint(x, y))
}
function endConstellation() {
  getRenderer()?.endConstellation()
}

defineExpose({ burst, startConstellation, moveConstellation, endConstellation })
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
