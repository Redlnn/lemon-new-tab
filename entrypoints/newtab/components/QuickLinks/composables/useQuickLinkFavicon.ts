import { getFaviconDisplay } from '@/shared/media'
import type { QuickLink } from '@/shared/quickLinks'
import { useSettingsStore } from '@/shared/settings'

type FaviconItem = Pick<QuickLink, 'url' | 'icon' | 'favicon'> & { title?: string }

export function useQuickLinkFavicon(getItem: () => FaviconItem) {
  const settings = useSettingsStore()
  // 用户保存的图标不需要解析；移除后再恢复对链接 favicon 的获取。
  const displayUrl = computed(() => {
    const item = getItem()
    return item.favicon || item.icon ? null : item.url
  })
  const faviconDisplay = getFaviconDisplay(
    displayUrl,
    computed(() => !settings.quickLinks.fallbackToTitleInitial),
  )
  const src = computed(() => getItem().favicon || faviconDisplay.value.src || undefined)
  const pending = computed(
    () => !getItem().favicon && !getItem().icon && faviconDisplay.value.state === 'pending',
  )
  const fallbackInitial = computed(() => {
    const title = getItem().title?.trim()
    return title ? String.fromCodePoint(title.codePointAt(0)!) : ''
  })
  const showTitleInitialFallback = computed(
    () =>
      settings.quickLinks.fallbackToTitleInitial &&
      !getItem().favicon &&
      !getItem().icon &&
      faviconDisplay.value.state === 'fallback' &&
      Boolean(fallbackInitial.value),
  )
  return { src, pending, fallbackInitial, showTitleInitialFallback }
}
