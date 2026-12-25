<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import SearchOutlined from '~icons/ant-design/search-outlined'
import ChevronRightRound from '~icons/ic/round-chevron-right'
import CloseRound from '~icons/ic/round-close'

import { ensureI18nNamespaces } from '@/shared/i18n'
import { CAP_WEBDAV_SYNC } from '@/shared/platform/capabilities'

import { splitHighlightSegments, tokenizeSearchQuery } from '@newtab/shared/searchHighlight'

import { SETTINGS_PAGES } from '../composables/SettingsAsyncViews'
import { searchSettingsEntries, type SettingsSearchMatch } from '../composables/settingsSearch'

export interface MobileSearchAnchor {
  top: number
  left: number
  width: number
}

interface Props {
  mobileAnchor?: MobileSearchAnchor | null
}

const props = defineProps<Props>()
const visible = defineModel<boolean>({ required: true })

const emit = defineEmits<{
  select: [match: SettingsSearchMatch]
}>()

const { t, i18next } = useTranslation('settings')
const query = ref('')
const activeIndex = ref(0)
const isComposing = ref(false)
const namespaceTick = ref(0)

const inputRef = useTemplateRef<HTMLInputElement>('inputRef')
const listRef = useTemplateRef<HTMLElement>('listRef')

const isAnchored = computed(() => Boolean(props.mobileAnchor))

const panelStyle = computed(() => {
  if (!props.mobileAnchor) return undefined
  return {
    '--spotlight-anchor-top': `${props.mobileAnchor.top}px`,
    '--spotlight-anchor-left': `${props.mobileAnchor.left}px`,
    '--spotlight-anchor-width': `${props.mobileAnchor.width}px`,
  }
})

const tokens = computed(() => tokenizeSearchQuery(query.value))
const hasQuery = computed(() => tokens.value.length > 0)

const matches = computed(() => {
  void namespaceTick.value
  void i18next.language
  if (!hasQuery.value) return []
  return searchSettingsEntries(query.value, i18next.t.bind(i18next))
})

watch(matches, (list) => {
  if (activeIndex.value >= list.length) {
    activeIndex.value = 0
  }
})

watch(visible, async (open) => {
  if (!open) {
    isComposing.value = false
    return
  }
  activeIndex.value = 0
  if (CAP_WEBDAV_SYNC && !i18next.hasLoadedNamespace('webdav')) {
    void ensureI18nNamespaces('webdav').then(() => {
      namespaceTick.value++
    })
  }
  await nextTick()
  inputRef.value?.focus()
})

function clearQuery() {
  query.value = ''
  activeIndex.value = 0
  inputRef.value?.focus()
}

function closeSpotlight() {
  visible.value = false
}

function resetSearch() {
  query.value = ''
  activeIndex.value = 0
}

function handleSelect(match: SettingsSearchMatch) {
  query.value = ''
  activeIndex.value = 0
  visible.value = false
  emit('select', match)
}

function scrollActiveIntoView() {
  void nextTick(() => {
    const activeEl = listRef.value?.querySelector<HTMLElement>('.is-active')
    activeEl?.scrollIntoView({ block: 'nearest' })
  })
}

function handleInputKeydown(event: KeyboardEvent) {
  if (event.isComposing || isComposing.value) return

  if (event.key === 'ArrowDown') {
    if (matches.value.length === 0) return
    event.preventDefault()
    activeIndex.value = (activeIndex.value + 1) % matches.value.length
    scrollActiveIntoView()
    return
  }

  if (event.key === 'ArrowUp') {
    if (matches.value.length === 0) return
    event.preventDefault()
    activeIndex.value = (activeIndex.value - 1 + matches.value.length) % matches.value.length
    scrollActiveIntoView()
    return
  }

  if (event.key === 'Enter') {
    const target = matches.value[activeIndex.value]
    if (!target) return
    event.preventDefault()
    handleSelect(target)
    return
  }

  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    if (query.value.length > 0) {
      clearQuery()
    } else {
      closeSpotlight()
    }
  }
}

defineExpose({
  clearOrClose: () => {
    if (query.value.length > 0) {
      clearQuery()
    } else {
      closeSpotlight()
    }
  },
  focusInput: () => inputRef.value?.focus(),
  resetSearch,
})
</script>

<template>
  <Transition name="settings-spotlight-fade" :duration="160">
    <div
      v-if="visible"
      class="settings-spotlight"
      :class="{ 'is-anchored': isAnchored }"
      @mousedown.self="closeSpotlight"
    >
      <div
        class="settings-spotlight__panel"
        :class="{ 'is-anchored': isAnchored }"
        :style="panelStyle"
        role="search"
      >
        <div class="settings-search-field settings-search-field--active">
          <SearchOutlined class="settings-search-field__icon" aria-hidden="true" />
          <input
            ref="inputRef"
            v-model="query"
            type="text"
            class="settings-search-field__input"
            :placeholder="t('settingsSearch.placeholder')"
            :aria-label="t('settingsSearch.placeholder')"
            autocomplete="off"
            spellcheck="false"
            @compositionstart="isComposing = true"
            @compositionend="isComposing = false"
            @keydown="handleInputKeydown"
          />
          <button
            v-if="query.length > 0"
            type="button"
            class="settings-search-field__clear"
            :aria-label="t('settingsSearch.clear')"
            @click="clearQuery"
          >
            <CloseRound class="settings-search-field__clear-icon" />
          </button>
        </div>

        <div class="settings-spotlight__results">
          <el-scrollbar
            v-if="hasQuery && matches.length > 0"
            class="settings-spotlight__scrollbar"
          >
            <div ref="listRef" class="settings-spotlight__list" role="listbox">
              <button
                v-for="(item, index) in matches"
                :key="item.id"
                type="button"
                role="option"
                :aria-selected="index === activeIndex"
                class="settings-spotlight__item"
                :class="{ 'is-active': index === activeIndex }"
                @mouseenter="activeIndex = index"
                @click="handleSelect(item)"
              >
                <span class="settings-spotlight__item-icon" aria-hidden="true">
                  <component
                    :is="SETTINGS_PAGES[item.page].icon"
                    class="settings-spotlight__item-svg"
                  />
                </span>
                <span class="settings-spotlight__item-body">
                  <span class="settings-spotlight__item-title">
                    <template
                      v-for="(seg, segIdx) in splitHighlightSegments(item.title, tokens)"
                      :key="segIdx"
                    >
                      <mark v-if="seg.matched" class="settings-spotlight__mark">{{
                        seg.text
                      }}</mark>
                      <template v-else>{{ seg.text }}</template>
                    </template>
                  </span>
                  <span class="settings-spotlight__item-meta">
                    <template
                      v-for="(seg, segIdx) in splitHighlightSegments(
                        item.sectionTitle
                          ? `${item.pageTitle} › ${item.sectionTitle}`
                          : item.pageTitle,
                        tokens,
                      )"
                      :key="segIdx"
                    >
                      <mark v-if="seg.matched" class="settings-spotlight__mark">{{
                        seg.text
                      }}</mark>
                      <template v-else>{{ seg.text }}</template>
                    </template>
                  </span>
                  <span v-if="item.matchedDesc" class="settings-spotlight__item-desc">
                    <template
                      v-for="(seg, segIdx) in splitHighlightSegments(item.matchedDesc, tokens)"
                      :key="segIdx"
                    >
                      <mark v-if="seg.matched" class="settings-spotlight__mark">{{
                        seg.text
                      }}</mark>
                      <template v-else>{{ seg.text }}</template>
                    </template>
                  </span>
                </span>
                <ChevronRightRound class="settings-spotlight__item-arrow" aria-hidden="true" />
              </button>
            </div>
          </el-scrollbar>

          <div v-else-if="hasQuery" class="settings-spotlight__empty">
            {{ t('settingsSearch.empty') }}
          </div>

          <div v-else class="settings-spotlight__empty">
            {{ t('settingsSearch.hint') }}
          </div>
        </div>
      </div>
    </div>
  </Transition>
</template>
