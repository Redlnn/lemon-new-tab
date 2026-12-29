<script setup lang="ts">
import { useSettingsStore } from '@/shared/settings'

import palm1 from '@newtab/assets/beach/palm-1.avif'
import palm2 from '@newtab/assets/beach/palm-2.avif'
import palm3 from '@newtab/assets/beach/palm-3.avif'
import { prefersReducedMotion } from '@newtab/shared/motion'
import { createBeachScene } from '@newtab/shared/wallpaper/beach/beachScene'
import { useDynamicWallpaper } from '@newtab/shared/wallpaper/dynamic/useDynamicWallpaper'

const emit = defineEmits<{ error: [] }>()
const settings = useSettingsStore()
const canvas = useTemplateRef('canvas')
const treeCanvas = useTemplateRef('trees')
const { running, night, loseContext, restoreContext, getRenderer, toCanvasPoint } =
  useDynamicWallpaper({
    name: 'beach',
    create: () => {
      if (!canvas.value || !treeCanvas.value) throw new Error('Missing canvas')
      return createBeachScene(
        canvas.value,
        treeCanvas.value,
        [palm1, palm2, palm3],
        settings.background.dynamic.disableEntrance || prefersReducedMotion.value,
        settings.background.beach.showMainIsland,
      )
    },
    draw: (renderer, time, bounds, parallax) =>
      renderer.draw(time, bounds, { ...settings.background.beach, night: night.value }, parallax),
    fps: () => settings.background.dynamic.fps,
    onError: () => emit('error'),
  })
function ripple(x: number, y: number) {
  if (running.value) getRenderer()?.ripple(...toCanvasPoint(x, y))
}
function startWaveTrail(x: number, y: number) {
  getRenderer()?.startWaveTrail(...toCanvasPoint(x, y))
}
function moveWaveTrail(x: number, y: number) {
  if (running.value) getRenderer()?.moveWaveTrail(...toCanvasPoint(x, y))
}
function endWaveTrail() {
  getRenderer()?.endWaveTrail()
}
defineExpose({ ripple, startWaveTrail, moveWaveTrail, endWaveTrail })
</script>

<template>
  <div class="dynamic-background" aria-hidden="true">
    <canvas
      ref="canvas"
      class="dynamic-background__canvas"
      @webglcontextlost.prevent="loseContext"
      @webglcontextrestored="restoreContext"
    ></canvas>
    <canvas ref="trees" class="dynamic-background__canvas"></canvas>
  </div>
</template>
