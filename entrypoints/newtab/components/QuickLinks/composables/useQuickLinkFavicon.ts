import { getFaviconDisplay, resolveDisplayImageUrl } from '@/shared/media'
import type { QuickLink } from '@/shared/quickLinks'
import { useSettingsStore } from '@/shared/settings'

type FaviconItem = Pick<QuickLink, 'url' | 'icon' | 'favicon'> & { title?: string }

export function useQuickLinkFavicon(getItem: () => FaviconItem) {
  const settings = useSettingsStore()
  const resolvedFavicon = computed(() => resolveDisplayImageUrl(getItem().favicon))
  // 用户保存的图标不需要解析；移除或远端图标不可用时恢复本地 favicon 解析。
  const displayUrl = computed(() => {
    const item = getItem()
    return resolvedFavicon.value || item.icon ? null : item.url
  })
  const faviconDisplay = getFaviconDisplay(
    displayUrl,
    computed(() => !settings.quickLinks.fallbackToTitleInitial),
  )
  const src = computed(() => resolvedFavicon.value || faviconDisplay.value.src || undefined)
  const pending = computed(
    () => !resolvedFavicon.value && !getItem().icon && faviconDisplay.value.state === 'pending',
  )
  const fallbackInitial = computed(() => {
    const title = getItem().title?.trim()
    return title ? String.fromCodePoint(title.codePointAt(0)!) : ''
  })
  const showTitleInitialFallback = computed(
    () =>
      settings.quickLinks.fallbackToTitleInitial &&
      !resolvedFavicon.value &&
      !getItem().icon &&
      faviconDisplay.value.state === 'fallback' &&
      Boolean(fallbackInitial.value),
  )
  return { src, pending, fallbackInitial, showTitleInitialFallback }
}
