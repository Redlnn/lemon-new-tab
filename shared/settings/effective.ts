import { defineStore, storeToRefs } from 'pinia'
import { computed, readonly, shallowRef, type Ref } from 'vue'

import {
  CAP_BOOKMARKS,
  CAP_BROWSER_HISTORY,
  CAP_TOP_SITES,
  CAP_YIYAN,
} from '../platform/capabilities.ts'
import type { SearchSuggestionProviderId } from '../searchSuggestionProviders.ts'

import { useSettingsStore } from './settingsStore.ts'

const ALWAYS_FALSE = readonly(shallowRef(false))

export function isSuggestionProviderAvailable(id: SearchSuggestionProviderId): boolean {
  if (id === 'bookmarks') return CAP_BOOKMARKS
  if (id === 'browser-history') return CAP_BROWSER_HISTORY
  if (id === 'top-sites') return CAP_TOP_SITES
  return true
}

export function resolveEffectiveQuickLinksShowCustomLinks(quickLinks: {
  grouping: boolean
  topSites: boolean
  showCustomLinks: boolean
}): boolean {
  if (quickLinks.grouping) return true
  if (!CAP_TOP_SITES && quickLinks.topSites && !quickLinks.showCustomLinks) {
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
  if (!CAP_TOP_SITES && dock.topSites && !dock.showCustomLinks && !dock.launchpad.enabled) {
    return true
  }
  return dock.showCustomLinks
}

export interface EffectiveSettingsRefs {
  readonly quickLinksTopSites: Readonly<Ref<boolean>>
  readonly quickLinksShowCustomLinks: Readonly<Ref<boolean>>
  readonly dockTopSites: Readonly<Ref<boolean>>
  readonly dockShowCustomLinks: Readonly<Ref<boolean>>
  readonly launchpadTopSites: Readonly<Ref<boolean>>
  readonly bookmarkShowBtn: Readonly<Ref<boolean>>
  readonly bookmarkRightClickToOpen: Readonly<Ref<boolean>>
  readonly yiyanEnabled: Readonly<Ref<boolean>>
  readonly suggestionProviders: Readonly<Ref<SearchSuggestionProviderId[]>>
}

const useEffectiveSettingsStore = defineStore('effectiveSettings', () => {
  const settings = useSettingsStore()

  const quickLinksTopSites = CAP_TOP_SITES
    ? computed(() => settings.quickLinks.topSites)
    : ALWAYS_FALSE
  const quickLinksShowCustomLinks = computed(() =>
    resolveEffectiveQuickLinksShowCustomLinks(settings.quickLinks),
  )
  const dockTopSites = CAP_TOP_SITES ? computed(() => settings.dock.topSites) : ALWAYS_FALSE
  const dockShowCustomLinks = computed(() =>
    resolveEffectiveDockShowCustomLinks(settings.dock, settings.quickLinks.grouping),
  )
  const launchpadTopSites = CAP_TOP_SITES
    ? computed(() => settings.dock.launchpad.topSites)
    : ALWAYS_FALSE
  const bookmarkShowBtn = CAP_BOOKMARKS ? computed(() => settings.bookmark.showBtn) : ALWAYS_FALSE
  const bookmarkRightClickToOpen = CAP_BOOKMARKS
    ? computed(() => settings.bookmark.rightClickToOpen)
    : ALWAYS_FALSE
  const yiyanEnabled = CAP_YIYAN ? computed(() => settings.yiyan.enabled) : ALWAYS_FALSE
  const suggestionProviders = computed(() =>
    settings.search.suggestionProviders.filter(isSuggestionProviderAvailable),
  )

  return {
    quickLinksTopSites,
    quickLinksShowCustomLinks,
    dockTopSites,
    dockShowCustomLinks,
    launchpadTopSites,
    bookmarkShowBtn,
    bookmarkRightClickToOpen,
    yiyanEnabled,
    suggestionProviders,
  }
})

const cachedEffectiveRefs = new WeakMap<object, EffectiveSettingsRefs>()

export function useEffectiveSettings(): EffectiveSettingsRefs {
  const store = useEffectiveSettingsStore()
  let refs = cachedEffectiveRefs.get(store)
  if (!refs) {
    refs = storeToRefs(store)
    cachedEffectiveRefs.set(store, refs)
  }
  return refs
}
