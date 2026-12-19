import { computed } from 'vue'

import { BgType } from '../enums.ts'
import { platformCapabilities } from '../platform/capabilities.ts'
import type { SearchSuggestionProviderId } from '../searchSuggestionProviders.ts'

import { useSettingsStore } from './settingsStore.ts'

export function resolveEffectiveBgType(bgType: BgType): BgType {
  if (bgType === BgType.Bing && !platformCapabilities.bingWallpaper) {
    return BgType.None
  }
  if (bgType === BgType.Online && !platformCapabilities.onlineWallpaper) {
    return BgType.None
  }
  return bgType
}

export function isSuggestionProviderAvailable(id: SearchSuggestionProviderId): boolean {
  if (id === 'browser-history') return platformCapabilities.browserHistory
  if (id === 'top-sites') return platformCapabilities.topSites
  if (id === 'remote') return platformCapabilities.remoteSearchSuggestions
  return true
}

export function resolveEffectiveQuickLinksShowCustomLinks(quickLinks: {
  grouping: boolean
  topSites: boolean
  showCustomLinks: boolean
}): boolean {
  if (quickLinks.grouping) return true
  if (!platformCapabilities.topSites && quickLinks.topSites && !quickLinks.showCustomLinks) {
    return true
  }
  return quickLinks.showCustomLinks
}

export function resolveEffectiveDockShowCustomLinks(
  dock: {
    topSites: boolean
    showCustomLinks: boolean
    launchpad: { enabled: boolean }
  },
  grouping = false,
): boolean {
  if (grouping) return true
  if (
    !platformCapabilities.topSites &&
    dock.topSites &&
    !dock.showCustomLinks &&
    !dock.launchpad.enabled
  ) {
    return true
  }
  return dock.showCustomLinks
}

export function useEffectiveSettings() {
  const settings = useSettingsStore()

  const bgType = computed(() => resolveEffectiveBgType(settings.background.bgType))
  const quickLinksTopSites = computed(
    () => platformCapabilities.topSites && settings.quickLinks.topSites,
  )
  const quickLinksShowCustomLinks = computed(() =>
    resolveEffectiveQuickLinksShowCustomLinks(settings.quickLinks),
  )
  const dockTopSites = computed(() => platformCapabilities.topSites && settings.dock.topSites)
  const dockShowCustomLinks = computed(() =>
    resolveEffectiveDockShowCustomLinks(settings.dock, settings.quickLinks.grouping),
  )
  const launchpadTopSites = computed(
    () => platformCapabilities.topSites && settings.dock.launchpad.topSites,
  )
  const bookmarkShowBtn = computed(
    () => platformCapabilities.bookmarks && settings.bookmark.showBtn,
  )
  const bookmarkRightClickToOpen = computed(
    () => platformCapabilities.bookmarks && settings.bookmark.rightClickToOpen,
  )
  const yiyanEnabled = computed(() => platformCapabilities.yiyan && settings.yiyan.enabled)
  const faviconCacheEnabled = computed(
    () => platformCapabilities.remoteFavicons && settings.faviconCacheEnabled,
  )
  const suggestionProviders = computed(() =>
    settings.search.suggestionProviders.filter(isSuggestionProviderAvailable),
  )

  return {
    bgType,
    quickLinksTopSites,
    quickLinksShowCustomLinks,
    dockTopSites,
    dockShowCustomLinks,
    launchpadTopSites,
    bookmarkShowBtn,
    bookmarkRightClickToOpen,
    yiyanEnabled,
    faviconCacheEnabled,
    suggestionProviders,
  }
}
