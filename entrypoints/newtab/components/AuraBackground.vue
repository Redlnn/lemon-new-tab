<script setup lang="ts">
import { useSettingsStore } from '@/shared/settings'

import { prefersReducedMotion } from '@newtab/shared/motion'
import { createAuraScene } from '@newtab/shared/wallpaper/aura/auraScene'
import { useDynamicWallpaper } from '@newtab/shared/wallpaper/dynamic/useDynamicWallpaper'

const emit = defineEmits<{ error: [] }>()
const settings = useSettingsStore()
const canvas = useTemplateRef('canvas')

const { night, loseContext, restoreContext } = useDynamicWallpaper({
  name: 'aura',
  create: () => {
    if (!canvas.value) throw new Error('Missing canvas')
    return createAuraScene(
      canvas.value,
      settings.background.dynamic.disableEntrance || prefersReducedMotion.value,
    )
  },
  draw: (renderer, time) =>
    renderer.draw(
      time,
      settings.background.aura,
      night.value,
      settings.theme.monetColor,
      settings.theme.monetScheme,
    ),
  fps: () => settings.background.dynamic.fps,
  onError: () => emit('error'),
})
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
