<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import type { Component } from 'vue'

import {
  searchBrowserBookmarks,
  searchBrowserHistory,
  subscribeBookmarkChanges,
} from '@platform/features'
import { useTranslation } from 'i18next-vue'
import Bookmark from '~icons/carbon/bookmark'
import Calculation from '~icons/carbon/calculation'
import History from '~icons/carbon/history'
import Link from '~icons/carbon/link'
import RecentlyViewed from '~icons/carbon/recently-viewed'
import Search from '~icons/carbon/search'
import TrashCan from '~icons/carbon/trash-can'
import Open32Regular from '~icons/fluent/open-32-regular'

import { resolveBuiltInAppId } from '@/shared/builtinApps'
import { BgType } from '@/shared/enums'
import { CAP_BOOKMARKS, CAP_BROWSER_HISTORY, CAP_TOP_SITES } from '@/shared/platform/capabilities'
import { useQuickLinksStore } from '@/shared/quickLinks'
import type { SearchSuggestionProviderId } from '@/shared/searchSuggestionProviders'
import { useEffectiveSettings, useSettingsStore } from '@/shared/settings'

import { getTopSites } from '@newtab/components/QuickLinks/utils/topSites'
import { useBrowserHistoryPermission } from '@newtab/composables/useBrowserHistoryPermission'
import { useFocusState } from '@newtab/composables/useFocus'
import usePerfClasses from '@newtab/composables/usePerfClasses'
import { useSearchHistoryCache } from '@newtab/composables/useSearchHistoryCache'
import { showMessage } from '@newtab/shared/feedback'
import { searchSuggestAPIs, searchSuggestCache } from '@newtab/shared/search'
import { calculateExpression, hasCalculationOperator } from '@newtab/shared/search/calculator'
import {
  bookmarkSuggestions,
  browserHistorySuggestions,
  collectSuggestions,
  searchHistorySuggestions,
  websiteSuggestions,
  type SearchSuggestion,
} from '@newtab/shared/search/providers'
import {
  requestSearchSuggestions,
  waitForSuggestionDelay,
} from '@newtab/shared/search/suggestionRetry'
import { parseNavigableUrl } from '@newtab/shared/search/url'
import { isDockedKeyboardOpen } from '@newtab/shared/viewport'

import SuggestListItem from './SuggestListItem.vue'

const { t } = useTranslation()
const focusStore = useFocusState()
const settings = useSettingsStore()
const effective = useEffectiveSettings()
const quickLinksStore = useQuickLinksStore()
const { granted: historyGranted } = useBrowserHistoryPermission()
const {
  histories: cachedHistories,
  ensureLoaded: ensureHistoryLoaded,
  clearHistories: clearHistoryCache,
} = useSearchHistoryCache()

const props = defineProps<{ searchText: string; searchFormWidth: number; listId: string }>()
const emit = defineEmits<{
  doSearchWithText: [text: string]
  navigateToUrl: [url: string]
  activeOptionChange: [id: string | undefined]
  expandedChange: [expanded: boolean]
}>()

const isShowSearchHistories = ref(false)
const currentActiveSuggest = ref<number | null>(null)
const navigationSourceText = ref<string | null>(null)
const searchSuggestions = shallowRef<SearchSuggestion[]>([])
const suggestionAreaRef = useTemplateRef('suggestionAreaRef')
const maxAreaHeight = ref<number | null>(null)
let requestVersion = 0
let controller: AbortController | null = null
let layoutMeasureTimer: ReturnType<typeof setTimeout> | null = null
let layoutMeasureRaf: number | null = null
// 本页级书签建议精简微缓存：仅存排序剪枝后的少量候选项，首次查询后懒挂书签变更失效监听。
const BOOKMARK_SEARCH_CACHE_LIMIT = 30
const bookmarkSearchCache = new Map<string, SearchSuggestion[]>()
let bookmarkCacheEpoch = 0
let stopBookmarkChangeSubscription: (() => void) | null = null

function shouldSearchBookmarks(query: string): boolean {
  // 单个 ASCII 字符（如 h/t/p/s/a）极易扫出海量 https 书签，非 ASCII 单字（如中文）仍允许检索。
  return query.length >= 2 || (query.codePointAt(0) ?? 0) > 0x7f
}

function ensureBookmarkChangeSubscription() {
  if (stopBookmarkChangeSubscription || !CAP_BOOKMARKS) return
  stopBookmarkChangeSubscription = subscribeBookmarkChanges(() => {
    bookmarkCacheEpoch++
    bookmarkSearchCache.clear()
  })
}

type Presentation = { prefixKey?: string; actionLabelKey?: string; icon?: Component }
const presentation: Partial<Record<SearchSuggestionProviderId, Presentation>> = {
  calculator: {
    prefixKey: 'newtab:search.calculator',
    actionLabelKey: 'newtab:search.clickToCopy',
    icon: Calculation,
  },
  url: { prefixKey: 'newtab:search.navigateTo', icon: Link },
  'quick-links': {
    actionLabelKey: 'newtab:search.savedWebsite',
    icon: Open32Regular,
  },
  ...(CAP_TOP_SITES
    ? {
        'top-sites': {
          actionLabelKey: 'newtab:search.mostVisited',
          icon: Open32Regular,
        },
      }
    : {}),
  ...(CAP_BOOKMARKS
    ? {
        bookmarks: {
          actionLabelKey: 'newtab:search.bookmark',
          icon: Bookmark,
        },
      }
    : {}),
  ...(CAP_BROWSER_HISTORY
    ? {
        'browser-history': {
          actionLabelKey: 'newtab:search.browserHistory',
          icon: History,
        },
      }
    : {}),
  'search-history': {
    actionLabelKey: 'newtab:search.extensionSearchHistory',
    icon: RecentlyViewed,
  },
}
const displayedSuggestions = computed(() =>
  searchSuggestions.value.map((item) => ({
    ...item,
    ...presentation[item.provider],
    ...(item.provider === 'calculator' && item.inputText
      ? { prefixKey: 'newtab:search.calculationResult' }
      : {}),
    ...(item.provider === 'url' && item.action === 'search'
      ? { prefixKey: 'newtab:search.searchFor', icon: Search }
      : {}),
  })),
)
const perf = usePerfClasses(() => settings.perf.searchBar)
const surfaceClass = perf('search-suggestion-area', { withoutPrefix: true })
const isMobileSearchFocus = computed(() => focusStore.isFocused && isDockedKeyboardOpen.value)
const isUpward = computed(
  () => settings.layout.mainPosition.type.startsWith('bottom-') && !isMobileSearchFocus.value,
)
const naturalHeight = computed(() => {
  const { length } = displayedSuggestions.value
  return length ? (length + Number(isShowSearchHistories.value)) * 33 : 0
})
const isScrollable = computed(
  () => maxAreaHeight.value !== null && naturalHeight.value > maxAreaHeight.value,
)
const suggestionAreaPerfClass = computed(() => [
  {
    'search-suggestion-area--upward': isUpward.value,
    'search-suggestion-area--scrollable': isScrollable.value,
    'search-suggestion-area--shadow': settings.search.style.shadow,
    'search-suggestion-area--dark':
      settings.background.bgType === BgType.None && displayedSuggestions.value.length > 0,
  },
  surfaceClass.value,
])
const areaHeight = computed(() => {
  if (!naturalHeight.value) return '0'
  const height =
    maxAreaHeight.value !== null
      ? Math.min(naturalHeight.value, maxAreaHeight.value)
      : naturalHeight.value
  return `${height}px`
})

function updateMaxAreaHeight() {
  if (!focusStore.isFocused) {
    maxAreaHeight.value = null
    return
  }
  const el = suggestionAreaRef.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  const vv = window.visualViewport
  const vpTop = vv ? vv.offsetTop : 0
  const vpBottom = vv ? vv.offsetTop + vv.height : window.innerHeight
  const edgeMargin = 12
  const available = isUpward.value
    ? rect.bottom - vpTop - edgeMargin
    : vpBottom - rect.top - edgeMargin
  maxAreaHeight.value = Math.max(0, Math.floor(available))
}

function scheduleMaxAreaHeightUpdate(includePostTransition = false) {
  if (layoutMeasureRaf !== null) cancelAnimationFrame(layoutMeasureRaf)
  layoutMeasureRaf = requestAnimationFrame(() => {
    layoutMeasureRaf = null
    updateMaxAreaHeight()
  })
  if (includePostTransition) {
    if (layoutMeasureTimer !== null) clearTimeout(layoutMeasureTimer)
    layoutMeasureTimer = setTimeout(() => {
      layoutMeasureTimer = null
      updateMaxAreaHeight()
    }, 220)
  }
}

useEventListener(window, 'resize', () => updateMaxAreaHeight())
if (typeof window !== 'undefined' && window.visualViewport) {
  useEventListener(window.visualViewport, 'resize', () => updateMaxAreaHeight())
  useEventListener(window.visualViewport, 'scroll', () => updateMaxAreaHeight())
}
const activeOptionId = computed(() => {
  const index = currentActiveSuggest.value
  return index !== null && displayedSuggestions.value[index]
    ? `${props.listId}-option-${index}`
    : undefined
})
const isExpanded = computed(() => displayedSuggestions.value.length > 0)

function cancelSuggestionRequest() {
  requestVersion++
  controller?.abort()
  controller = null
}
function clearActiveSuggest(resetNavigationSource = true) {
  currentActiveSuggest.value = null
  if (resetNavigationSource) navigationSourceText.value = null
}
function clearSearchSuggestions() {
  cancelSuggestionRequest()
  clearActiveSuggest()
  isShowSearchHistories.value = false
  searchSuggestions.value = []
}

async function remoteSuggestions(query: string, signal: AbortSignal): Promise<SearchSuggestion[]> {
  const apiId = settings.search.suggestionAPI
  const cacheKey = `${apiId}:${query}`
  let list = searchSuggestCache.get(cacheKey)
  if (!list) {
    const api = searchSuggestAPIs[apiId] ?? searchSuggestAPIs.bing
    list = await requestSearchSuggestions(() => api.parser(query, signal), signal)
    if (!signal.aborted && list?.length) searchSuggestCache.set(cacheKey, list)
  }
  return (list ?? []).map((text) => ({ provider: 'remote', action: 'search', text }))
}
async function refreshSuggestions(text = props.searchText) {
  const sourceText = navigationSourceText.value
  clearSearchSuggestions()
  // 设置或权限变化只刷新原始查询；真实输入会先通过 clearActiveSuggest 重置它。
  navigationSourceText.value = sourceText
  if (!focusStore.isFocused || !settings.search.suggestionsEnabled) return
  const query = text.trim()
  const enabled = effective.suggestionProviders.value
  const current = requestVersion
  const activeController = new AbortController()
  controller = activeController
  const { signal } = activeController
  // 快捷链接与常用网站立即执行；书签（未命中微缓存时）、浏览器历史和远端请求共用本次输入的防抖期限。
  const startedAt = Date.now()
  const debounce = async () => {
    await waitForSuggestionDelay(Math.max(0, 250 - (Date.now() - startedAt)), signal)
  }
  const result =
    enabled.includes('calculator') && hasCalculationOperator(query)
      ? calculateExpression(query)
      : null
  const expression = query.replace(/\s+/g, '').replace(/=$/, '')
  const calculationText = `${expression}=${result}`
  const calculatorOnly = enabled.includes('calculator') && result !== null && query.endsWith('=')
  isShowSearchHistories.value = !query && enabled.includes('search-history')
  await collectSuggestions({
    enabled: !query
      ? enabled.filter((id) => id === 'search-history')
      : calculatorOnly
        ? ['calculator']
        : enabled,
    signal,
    browserHistoryLimit: settings.search.browserHistoryLimit,
    providers: {
      calculator: () =>
        result === null
          ? []
          : [
              {
                provider: 'calculator',
                action: 'copy',
                text: calculationText,
                copyText: calculationText,
              },
              {
                provider: 'calculator',
                action: 'copy',
                text: String(result),
                copyText: String(result),
                inputText: query,
              },
            ],
      url: () => {
        const parsed = parseNavigableUrl(query)
        return parsed
          ? [
              { provider: 'url', action: 'navigate', text: parsed.text, url: parsed.url },
              { provider: 'url', action: 'search', text: parsed.text },
            ]
          : []
      },
      'quick-links': async () => {
        await quickLinksStore.init()
        if (signal.aborted) return []
        return websiteSuggestions(
          'quick-links',
          quickLinksStore.items.filter((item) => !resolveBuiltInAppId(item)),
          query,
        )
      },
      'top-sites': async () => {
        const sites = await getTopSites()
        if (signal.aborted) return []
        return websiteSuggestions('top-sites', sites, query)
      },
      bookmarks: async () => {
        if (!shouldSearchBookmarks(query)) return []
        const cacheKey = query.toLocaleLowerCase()
        const cached = bookmarkSearchCache.get(cacheKey)
        if (cached) return cached
        await debounce()
        if (signal.aborted) return []
        ensureBookmarkChangeSubscription()
        const epochAtStart = bookmarkCacheEpoch
        const results = await searchBrowserBookmarks(query)
        if (signal.aborted) return []
        const pruned = bookmarkSuggestions(results, query)
        if (epochAtStart === bookmarkCacheEpoch) {
          if (bookmarkSearchCache.size >= BOOKMARK_SEARCH_CACHE_LIMIT) bookmarkSearchCache.clear()
          bookmarkSearchCache.set(cacheKey, pruned)
        }
        return pruned
      },
      'browser-history': async () => {
        if (!historyGranted.value) return []
        await debounce()
        if (signal.aborted || !historyGranted.value) return []
        return browserHistorySuggestions(await searchBrowserHistory(query, 20))
      },
      'search-history': async () => {
        await ensureHistoryLoaded()
        if (signal.aborted) return []
        return searchHistorySuggestions(cachedHistories.value, query)
      },
      remote: async () => {
        await debounce()
        return signal.aborted ? [] : remoteSuggestions(query, signal)
      },
    },
    onUpdate: (items) => {
      if (current === requestVersion && !signal.aborted) searchSuggestions.value = items
    },
    onError: (provider, error) => console.warn(`[search] ${provider} suggestions failed:`, error),
  })
}
function handleInput(text = props.searchText) {
  void refreshSuggestions(text)
}
async function showSearchHistories() {
  if (props.searchText.trim()) return
  await refreshSuggestions()
}
watch(
  () => focusStore.isFocused,
  (focused) => {
    if (focused) handleInput()
    else clearSearchSuggestions()
  },
)
watch(
  [
    () => settings.search.suggestionsEnabled,
    () => settings.search.suggestionAPI,
    () => settings.search.suggestionProviders,
    () => settings.search.browserHistoryLimit,
    historyGranted,
  ],
  () => {
    // 使用键盘导航的原始查询刷新，不能把历史标题或 URL 送入远端接口。
    void refreshSuggestions(navigationSourceText.value ?? props.searchText)
  },
  { deep: true },
)
watch(cachedHistories, () => {
  if (isShowSearchHistories.value && navigationSourceText.value === null) void showSearchHistories()
})
watch(
  [() => focusStore.isFocused, isUpward, isMobileSearchFocus, naturalHeight],
  ([focused, , mobileFocused], [wasFocused, , wasMobileFocused]) => {
    if (!focused) {
      maxAreaHeight.value = null
      return
    }
    void nextTick(() =>
      scheduleMaxAreaHeightUpdate(focused !== wasFocused || mobileFocused !== wasMobileFocused),
    )
  },
)
watch(currentActiveSuggest, (index) => {
  if (index === null || !isScrollable.value) return
  void nextTick(() => {
    suggestionAreaRef.value
      ?.querySelector('.search-suggestion-area__item--active')
      ?.scrollIntoView({ block: 'nearest' })
  })
})
onUnmounted(() => {
  stopBookmarkChangeSubscription?.()
  stopBookmarkChangeSubscription = null
  bookmarkSearchCache.clear()
  cancelSuggestionRequest()
  if (layoutMeasureRaf !== null) cancelAnimationFrame(layoutMeasureRaf)
  if (layoutMeasureTimer !== null) clearTimeout(layoutMeasureTimer)
})

function activateSuggestion(item: SearchSuggestion) {
  if (item.action === 'navigate' && item.url) emit('navigateToUrl', item.url)
  else if (item.action === 'copy') {
    void navigator.clipboard
      .writeText(item.copyText ?? item.text)
      .then(() => showMessage.success(t('newtab:common.copied')))
      .catch(() => {})
  } else emit('doSearchWithText', item.text)
  return true
}
function submitActiveSuggest() {
  const index = currentActiveSuggest.value
  const item = index === null ? undefined : searchSuggestions.value[index]
  return item ? activateSuggestion(item) : false
}
function activateSuggest(index: number) {
  const item = searchSuggestions.value[index]
  if (!item) return null
  currentActiveSuggest.value = index
  return item.inputText ?? item.text
}
function navigateActiveSuggest(direction: number, currentText: string, originText: string | null) {
  const { length } = searchSuggestions.value
  if (!length) return null
  const previous = currentActiveSuggest.value
  const origin = originText ?? currentText
  cancelSuggestionRequest()
  navigationSourceText.value = origin
  clearActiveSuggest(false)
  const next = previous === null ? (direction > 0 ? 0 : length - 1) : previous + direction
  if (next < 0 || next >= length) {
    navigationSourceText.value = null
    return { searchText: origin, originSearchText: null }
  }
  const text = activateSuggest(next)
  return text === null ? null : { searchText: text, originSearchText: origin }
}
async function clearSearchHistories() {
  await clearHistoryCache()
  clearSearchSuggestions()
}
watch(activeOptionId, (id) => emit('activeOptionChange', id), { immediate: true })
watch(isExpanded, (expanded) => emit('expandedChange', expanded), { immediate: true })
defineExpose({
  clearActiveSuggest,
  clearSearchSuggestions,
  showSearchHistories,
  handleInput,
  navigateActiveSuggest,
  submitActiveSuggest,
})
</script>

<template>
  <div
    :id="listId"
    ref="suggestionAreaRef"
    class="search-suggestion-area"
    role="listbox"
    :aria-label="t('newtab:a11y.searchSuggestions')"
    :class="suggestionAreaPerfClass"
    :style="{
      width: `${searchFormWidth}px`,
      height: areaHeight,
    }"
    @mousedown.prevent
  >
    <suggest-list-item
      v-for="(item, index) in displayedSuggestions"
      :key="index"
      :id="`${listId}-option-${index}`"
      :text="item.text"
      :description="
        item.provider === 'browser-history' || item.provider === 'bookmarks' ? item.url : undefined
      "
      :prefix="item.prefixKey ? t(item.prefixKey) : undefined"
      :icon="item.icon"
      :active="currentActiveSuggest === index"
      :action-label="item.actionLabelKey ? t(item.actionLabelKey) : undefined"
      @click="activateSuggestion(item)"
      @hover="currentActiveSuggest = index"
      @leave="currentActiveSuggest = currentActiveSuggest === index ? null : currentActiveSuggest"
    />
    <div
      v-show="isShowSearchHistories"
      class="search-suggestion-area__item search-suggestion-area__clear-history noselect"
      role="button"
      :aria-label="t('newtab:search.purgeSearchHistory')"
      style="display: none"
      @click="clearSearchHistories()"
    >
      <el-icon style="margin-right: 5px"><trash-can /></el-icon>
      <span>{{ t('newtab:search.purgeSearchHistory') }}</span>
    </div>
  </div>
</template>

<style lang="scss">
@use '@newtab/styles/mixins/acrylic.scss' as acrylic;

.search-suggestion-area {
  --cubic-bezier: cubic-bezier(0.65, 0.05, 0.1, 1);
  --search-suggestion-background: var(--el-fill-color-darker);

  position: absolute;
  top: 60px;
  z-index: 3;
  overflow: hidden;
  font-size: var(--el-font-size-small);
  background-color: var(--search-suggestion-background);
  border-radius: var(--search-border-radius, 20px);
  transition:
    height 0.1s var(--cubic-bezier),
    background-color var(--el-transition-duration-fast) ease,
    border var(--el-transition-duration-fast) ease,
    border-radius var(--el-transition-duration-fast) ease,
    box-shadow var(--el-transition-duration-fast) ease;

  &--shadow {
    box-shadow: var(--el-box-shadow);

    .dark & {
      box-shadow: var(--el-box-shadow-light);
    }
  }

  &--upward {
    top: auto;
    bottom: calc(100% + 16px);
  }

  &--scrollable {
    overflow: hidden auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
  }

  &.search-suggestion-area--opacity {
    background-color: var(--le-bg-color-overlay-search);
  }

  &.search-suggestion-area--blur {
    @include acrylic.acrylic(var(--le-search-suggestion-backdrop-blur, 30px));
  }

  &__item {
    display: flex;
    align-items: center;
    height: 33px;
    padding: 0 30px;
    overflow: hidden;
    text-overflow: ellipsis;
    line-height: 33px;
    color: var(--el-text-color-primary);
    white-space: nowrap;
    cursor: pointer;
    background-color: transparent;
    transition:
      padding var(--el-transition-duration-fast) var(--cubic-bezier),
      padding-left var(--el-transition-duration-fast) var(--cubic-bezier),
      color var(--el-transition-duration-fast) ease;

    &--active {
      padding-left: 40px;
      background-color: var(--le-bg-color-overlay-search-subtle);
    }

    &--action {
      .search-suggestion-area__item-icon,
      .search-suggestion-area__item-prefix {
        color: var(--el-text-color-regular);
      }
    }

    &-icon {
      flex: none;
      margin-right: 8px;
    }

    &-prefix {
      flex: none;
    }

    &-text {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    &-description {
      min-width: 0;
      max-width: 40%;
      margin-left: 8px;
      overflow: hidden;
      text-overflow: ellipsis;
      color: var(--el-text-color-secondary);
    }

    &-action {
      flex: none;
      margin-left: 12px;
      color: var(--el-text-color-regular);
    }
  }

  &__clear-history {
    display: flex;
    align-items: center;
    font-size: var(--el-font-size-extra-small);
    color: var(--el-text-color-regular);
    background-color: transparent;
    transition:
      padding var(--el-transition-duration-fast) var(--cubic-bezier),
      padding-left var(--el-transition-duration-fast) var(--cubic-bezier),
      color var(--el-transition-duration-fast) ease;

    &:hover {
      padding-left: 30px;
      background-color: var(--le-bg-color-overlay-search-subtle);
    }
  }
}

html.colorful .search-suggestion-area {
  --search-suggestion-background: var(--le-colorful-surface);
}

html.monet .search-suggestion-area {
  --search-suggestion-background: var(--md-surface-container);
}

@media (width <= 600px) {
  .search-suggestion-area__item-action,
  .search-suggestion-area__item-description {
    display: none;
  }
}

html:not(.colorful, .monet) .search-suggestion-area {
  &--dark {
    background-color: var(--el-fill-color-blank);
    border: solid 1px var(--el-border-color-light);
  }
}
</style>
