import {
  buildAutoTextIconPresentation,
  getFaviconDisplay,
  resolveDisplayImageUrl,
  type AutoTextIconPresentation,
} from '@/shared/media'
import type { QuickLink } from '@/shared/quickLinks'

import { readTextIcon } from '../utils/textIcon'

type FaviconItem = Pick<QuickLink, 'url' | 'icon' | 'favicon'> & { title?: string }

export function useQuickLinkFavicon(getItem: () => FaviconItem) {
  const parsedTextIcon = computed(() => readTextIcon(getItem().favicon))
  const isAutoColorSavedText = computed(() => parsedTextIcon.value?.colorMode === 'auto')
  const resolvedFavicon = computed(() =>
    isAutoColorSavedText.value ? null : resolveDisplayImageUrl(getItem().favicon),
  )
  // 自动配色文字图标由运行期动态渲染；常规无图条目走本地/远端 favicon 解析。
  const displayUrl = computed(() => {
    const item = getItem()
    return isAutoColorSavedText.value || resolvedFavicon.value || item.icon ? null : item.url
  })
  const faviconDisplay = getFaviconDisplay(displayUrl)
  const src = computed(() => resolvedFavicon.value || faviconDisplay.value.src || undefined)
  const pending = computed(
    () =>
      !isAutoColorSavedText.value &&
      !resolvedFavicon.value &&
      !getItem().icon &&
      faviconDisplay.value.state === 'pending',
  )
  const autoTextIcon = computed<AutoTextIconPresentation | null>(() => {
    const item = getItem()
    if (item.icon) return null
    if (isAutoColorSavedText.value) {
      return buildAutoTextIconPresentation(item.url, item.title, parsedTextIcon.value?.text)
    }
    if (!resolvedFavicon.value && faviconDisplay.value.state === 'fallback') {
      return buildAutoTextIconPresentation(item.url, item.title)
    }
    return null
  })
  const isShapedTextIcon = computed(
    () => !autoTextIcon.value && Boolean(parsedTextIcon.value?.background),
  )
  const isPlainTextIcon = computed(
    () => !autoTextIcon.value && Boolean(parsedTextIcon.value && !parsedTextIcon.value.background),
  )
  return { src, pending, autoTextIcon, isShapedTextIcon, isPlainTextIcon }
}
