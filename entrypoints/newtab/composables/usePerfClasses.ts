import { prefersReducedTransparency } from '@newtab/shared/motion'

type Surface = { transparent: boolean; transparency?: number; blur: boolean }
type ClassOptions = { withoutPrefix?: boolean; blurIndependent?: boolean; extra?: string }

export function getPerfClasses(surface: Surface, prefix: string, options?: ClassOptions) {
  const reducedTransparency = prefersReducedTransparency.value
  const transparent = !reducedTransparency && surface.transparent && (surface.transparency ?? 1) > 0
  let classes = options?.withoutPrefix ? '' : prefix
  if (transparent) classes += `${classes ? ' ' : ''}${prefix}--opacity`
  if (!reducedTransparency && surface.blur && (transparent || options?.blurIndependent)) {
    classes += `${classes ? ' ' : ''}${prefix}--blur`
  }
  if (options?.extra) classes += `${classes ? ' ' : ''}${options.extra}`
  return classes
}

export function usePerfClasses(getSurface: () => Surface) {
  return (prefix: string, options?: ClassOptions) =>
    computed(() => getPerfClasses(getSurface(), prefix, options))
}

export default usePerfClasses
