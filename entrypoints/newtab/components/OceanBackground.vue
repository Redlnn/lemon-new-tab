<script setup lang="ts">
import { useSettingsStore } from '@/shared/settings'

import { prefersReducedMotion } from '@newtab/shared/motion'
import { useDynamicWallpaper } from '@newtab/shared/wallpaper/dynamic/useDynamicWallpaper'
import { createOceanRenderer } from '@newtab/shared/wallpaper/ocean'

const emit = defineEmits<{ error: [] }>()
const settings = useSettingsStore()
const canvas = useTemplateRef('canvas')
const { running, night, loseContext, restoreContext, getRenderer, toCanvasPoint } =
  useDynamicWallpaper({
    name: 'ocean',
    create: () => {
      if (!canvas.value) throw new Error('Missing canvas')
      return createOceanRenderer(
        canvas.value,
        settings.background.dynamic.disableEntrance || prefersReducedMotion.value,
      )
    },
    draw: (renderer, time, bounds, parallax) =>
      renderer.draw(
        time,
        bounds,
        {
          ...settings.background.ocean,
          navigationCloudSize: settings.background.dynamic.navigationCloudSize,
          night: night.value,
          showCat: false,
        },
        settings.quickLinks.enabled && !settings.quickLinks.useScroll,
        parallax,
      ),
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
  </div>
</template>
