<script setup lang="ts">
import { useSettingsStore } from '@/shared/settings'

import { useDynamicWallpaper } from '@newtab/shared/wallpaper/dynamic/useDynamicWallpaper'
import { createRainScene } from '@newtab/shared/wallpaper/rain/rainScene'

const emit = defineEmits<{ error: [] }>()
const settings = useSettingsStore()
const canvas = useTemplateRef('canvas')
const { running, night, loseContext, restoreContext, getRenderer, toCanvasPoint } =
  useDynamicWallpaper({
    name: 'rain',
    create: () => {
      if (!canvas.value) throw new Error('Missing canvas')
      return createRainScene(
        canvas.value,
        settings.background.rain.showDrops,
        settings.background.rain.pendant,
      )
    },
    draw: (renderer, time, bounds, parallax) =>
      renderer.draw(time, bounds, settings.background.rain, night.value, parallax),
    fps: () => settings.background.dynamic.fps,
    onError: () => emit('error'),
  })

function tap(x: number, y: number) {
  if (running.value) getRenderer()?.tap(...toCanvasPoint(x, y))
}
function startWipe(x: number, y: number) {
  getRenderer()?.startWipe(...toCanvasPoint(x, y))
}
function moveWipe(x: number, y: number) {
  if (running.value) getRenderer()?.moveWipe(...toCanvasPoint(x, y))
}
function endWipe() {
  getRenderer()?.endWipe()
}

defineExpose({ tap, startWipe, moveWipe, endWipe })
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
