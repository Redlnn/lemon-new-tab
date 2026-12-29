import { useMediaQuery } from '@vueuse/core'
import { computed, ref } from 'vue'

export const systemPrefersReducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
export const systemPrefersReducedTransparency = useMediaQuery(
  '(prefers-reduced-transparency: reduce)',
)

const ignoreReducedMotion = ref(false)
const ignoreReducedTransparency = ref(false)

export const prefersReducedMotion = computed(
  () => systemPrefersReducedMotion.value && !ignoreReducedMotion.value,
)
export const prefersReducedTransparency = computed(
  () => systemPrefersReducedTransparency.value && !ignoreReducedTransparency.value,
)

export function setReducedMotionIgnored(ignored: boolean) {
  ignoreReducedMotion.value = ignored
}

export function setReducedTransparencyIgnored(ignored: boolean) {
  ignoreReducedTransparency.value = ignored
}
