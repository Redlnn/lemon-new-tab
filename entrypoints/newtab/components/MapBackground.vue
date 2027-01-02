<script setup lang="ts">
import { useSettingsStore } from '@/shared/settings'

import { prefersReducedMotion } from '@newtab/shared/motion'
import { useDynamicWallpaper } from '@newtab/shared/wallpaper/dynamic/useDynamicWallpaper'
import { createMapScene } from '@newtab/shared/wallpaper/map/mapScene'

const emit = defineEmits<{ error: [] }>()
const props = defineProps<{ quickLinksReady: boolean }>()
const canvas = useTemplateRef('canvas')
const background = useTemplateRef('background')
const coast = useTemplateRef('coast')
const details = useTemplateRef('details')
const settings = useSettingsStore()
const disableEntrance = settings.background.dynamic.disableEntrance || prefersReducedMotion.value
const firstFrameReady = ref(false)
const { running, night, getRenderer, fail, getParallaxInset } = useDynamicWallpaper({
  name: 'map',
  create: (): ReturnType<typeof createMapScene> => {
    if (!canvas.value || !background.value || !coast.value || !details.value)
      throw new Error('Missing canvas')
    return createMapScene(
      background.value,
      canvas.value,
      coast.value,
      details.value,
      () => settings.background.map,
      () => night.value,
      fail,
      disableEntrance,
      () => (firstFrameReady.value = true),
      getParallaxInset,
    )
  },
  draw: (renderer, time, bounds) => renderer.draw(time, bounds),
  ready: () =>
    !settings.quickLinks.enabled || settings.quickLinks.useScroll || props.quickLinksReady,
  fps: () => settings.background.dynamic.fps,
  freezeBoundsOnSearchLift: true,
  onError: () => emit('error'),
})
watch(
  () => [settings.layout, settings.clock, settings.search, settings.dock],
  () => getRenderer()?.invalidateLayout(running.value),
  { deep: true, flush: 'post' },
)
watch(
  () => [
    night.value,
    settings.background.map.islands,
    settings.background.map.showNavigationLake,
    settings.background.map.navigationLakeSize,
  ],
  () => getRenderer()?.invalidateLayout(running.value),
)
</script>

<template>
  <div
    class="dynamic-background map-background"
    :class="{
      'map-background--waiting': disableEntrance && !firstFrameReady,
      'map-background--fade':
        disableEntrance && settings.perf.bgSwitchAnim && !prefersReducedMotion,
      'map-background--night': night,
    }"
    aria-hidden="true"
  >
    <canvas ref="background" class="dynamic-background__canvas map-background__paper"></canvas>
    <canvas
      ref="coast"
      class="dynamic-background__canvas map-background__coast"
      @webglcontextlost="getRenderer()?.loseCoastContext()"
    ></canvas>
    <canvas ref="details" class="dynamic-background__canvas"></canvas>
    <canvas ref="canvas" class="dynamic-background__canvas"></canvas>
  </div>
</template>

<style>
.map-background {
  background: #efdcae;
}

.map-background--night {
  background: #202a3b;
}

.map-background--waiting {
  opacity: 0;
}

.map-background--fade {
  transition: opacity var(--bg-opacity-duration);
}

html.reduced-motion .map-background--fade {
  transition: none;
}
</style>
