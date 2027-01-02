<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import BubbleChartRound from '~icons/ic/round-bubble-chart'
import CheckRound from '~icons/ic/round-check'

import { isDynamicBgType } from '@/shared/enums'
import { CAP_BROWSER_HISTORY, IS_WEB } from '@/shared/platform/capabilities'
import {
  SEARCH_SUGGESTION_PROVIDER_IDS,
  normalizeSuggestionProviders,
  suggestionProviderNameKey,
  type SearchSuggestionProviderId,
} from '@/shared/searchSuggestionProviders'
import { isSuggestionProviderAvailable, useSettingsStore } from '@/shared/settings'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import { useBrowserHistoryPermission } from '@newtab/composables/useBrowserHistoryPermission'
import { prefersReducedMotion } from '@newtab/shared/motion'
import { searchSuggestAPIs } from '@newtab/shared/search'

import SettingsInfoTip from '../components/SettingsInfoTip.vue'
import SyncAvailabilityIcon from '../components/SyncAvailabilityIcon.vue'

import SettingsNumberSlider from './SettingsNumberSlider.vue'
import SettingsSection from './SettingsSection.vue'
import SettingsSwitch from './SettingsSwitch.vue'

const { t } = useTranslation('settings')

const settings = useSettingsStore()
const dynamicBgActive = computed(() => isDynamicBgType(settings.background.bgType))
const { granted: historyGranted, request: requestHistory } = useBrowserHistoryPermission()
const historyPermissionPending = ref(false)

async function authorizeHistory() {
  if (!CAP_BROWSER_HISTORY) return false
  historyPermissionPending.value = true
  try {
    const granted = await requestHistory()
    if (!granted) ElMessage.warning(t('search.historyPermissionDenied'))
    return granted
  } catch {
    ElMessage.warning(t('search.historyPermissionDenied'))
    return false
  } finally {
    historyPermissionPending.value = false
  }
}

const availableSuggestionProviders = SEARCH_SUGGESTION_PROVIDER_IDS.filter(
  isSuggestionProviderAvailable,
)

const hasBrowserHistory = computed(
  () => CAP_BROWSER_HISTORY && settings.search.suggestionProviders.includes('browser-history'),
)
const hasRemoteSuggestion = computed(() => settings.search.suggestionProviders.includes('remote'))

function isProviderSelected(id: SearchSuggestionProviderId) {
  return settings.search.suggestionProviders.includes(id)
}

function providerLabel(id: SearchSuggestionProviderId) {
  return t(
    IS_WEB && id === 'search-history'
      ? 'web:settings.search.providers.searchHistory'
      : suggestionProviderNameKey(id),
  )
}

async function toggleProvider(id: SearchSuggestionProviderId) {
  if (!isSuggestionProviderAvailable(id)) return
  const checked = !isProviderSelected(id)
  if (id === 'browser-history' && checked) {
    if (historyPermissionPending.value || !(await authorizeHistory())) return
  }
  settings.search.suggestionProviders = normalizeSuggestionProviders(
    checked
      ? [...settings.search.suggestionProviders, id]
      : settings.search.suggestionProviders.filter((item) => item !== id),
  )
}

function handleFocusScaleOrBlurChange(enabled: string | number | boolean) {
  if (enabled) settings.perf.focus.dim = false
}

function handleFocusDimChange(enabled: string | number | boolean) {
  if (enabled) {
    settings.perf.focus.scale = false
    settings.perf.focus.blur = false
  }
}

const dialogs = useAppDialogs()
</script>

<template>
  <div class="settings-page-grid">
    <SettingsSection section="general" mobile-open>
      <el-alert v-if="!IS_WEB" :title="t('search.tip')" type="info" show-icon :closable="false" />
      <SettingsSwitch
        data-setting-id="search.enabled"
        v-model="settings.search.enabled"
        :label="t('newtab:common.enable')"
      />
      <div
        v-if="settings.search.enabled"
        data-setting-id="search.defaultSearchEngine"
        class="settings__item settings__item--horizontal"
      >
        <div class="settings__label">
          {{ t('search.defaultSearchEngine') }}
        </div>
        <el-button :icon="BubbleChartRound" @click="dialogs.open('searchEngines')">
          {{ t('search.clickToChange') }}
        </el-button>
      </div>
    </SettingsSection>

    <template v-if="settings.search.enabled">
      <SettingsSection section="behavior" grid>
        <div
          data-setting-id="search.recordHistory"
          class="settings__item settings__item--horizontal"
        >
          <div class="settings__label">
            {{ t('search.recordSearchHistory') }}
            <SyncAvailabilityIcon catalog-key="searchHistory" />
          </div>
          <el-switch v-model="settings.search.recordHistory" />
        </div>
        <SettingsSwitch
          data-setting-id="search.openInNewTab"
          v-model="settings.search.openInNewTab"
          :label="t('common.openInNewTab')"
        />

        <div
          class="search-settings__suggestions-group"
          :class="{ 'is-open': settings.search.suggestionsEnabled }"
        >
          <div class="search-settings__divider-collapse" aria-hidden="true">
            <div class="search-settings__divider-inner">
              <div class="search-settings__divider" />
            </div>
          </div>

          <SettingsSwitch
            data-setting-id="search.suggestionsEnabled"
            v-model="settings.search.suggestionsEnabled"
            :label="t('search.searchSuggestions')"
          />

          <div
            class="search-settings__suggestions-collapse"
            :inert="!settings.search.suggestionsEnabled"
          >
            <div class="search-settings__suggestions-inner">
              <div class="search-settings__suggestions">
                <div
                  data-setting-id="search.suggestionProviders"
                  class="search-settings__provider-group"
                >
                  <div
                    class="search-settings__providers"
                    role="group"
                    :aria-label="t('search.suggestionProviders')"
                  >
                    <div
                      v-for="id in availableSuggestionProviders"
                      :key="id"
                      class="search-settings__provider-chip"
                      :class="{
                        'is-active': isProviderSelected(id),
                        'is-disabled': id === 'browser-history' && historyPermissionPending,
                      }"
                    >
                      <button
                        type="button"
                        class="search-settings__provider-toggle"
                        role="checkbox"
                        :aria-checked="isProviderSelected(id)"
                        :disabled="id === 'browser-history' && historyPermissionPending"
                        @click="toggleProvider(id)"
                      >
                        <span class="search-settings__provider-check" aria-hidden="true">
                          <CheckRound class="search-settings__provider-check-icon" />
                        </span>
                        <span class="search-settings__provider-label">{{ providerLabel(id) }}</span>
                      </button>
                      <span
                        v-if="CAP_BROWSER_HISTORY && id === 'browser-history'"
                        class="search-settings__provider-tip"
                      >
                        <SettingsInfoTip :content="t('search.historyPermissionDescription')" />
                      </span>
                    </div>
                  </div>
                </div>

                <div
                  v-if="CAP_BROWSER_HISTORY && hasBrowserHistory && !historyGranted"
                  class="search-settings__permission"
                >
                  <span>{{ t('search.historyPermissionPending') }}</span>
                  <el-button
                    size="small"
                    :loading="historyPermissionPending"
                    @click="authorizeHistory"
                  >
                    {{ t('search.authorizeHistory') }}
                  </el-button>
                </div>

                <div
                  v-if="(CAP_BROWSER_HISTORY && hasBrowserHistory) || hasRemoteSuggestion"
                  class="search-settings__sub-params"
                >
                  <div
                    v-if="CAP_BROWSER_HISTORY && hasBrowserHistory"
                    data-setting-id="search.browserHistoryLimit"
                    class="settings__item settings__item--horizontal"
                  >
                    <div class="settings__label">{{ t('search.browserHistoryLimit') }}</div>
                    <el-input-number
                      v-model="settings.search.browserHistoryLimit"
                      :aria-label="t('search.browserHistoryLimit')"
                      :min="1"
                      :max="5"
                      controls-position="right"
                      style="width: 80px"
                    />
                  </div>
                  <div
                    v-if="hasRemoteSuggestion"
                    data-setting-id="search.suggestionAPI"
                    class="settings__item settings__item--horizontal"
                  >
                    <div class="settings__label">{{ t('search.searchSuggestionProvider') }}</div>
                    <el-select
                      v-model="settings.search.suggestionAPI"
                      style="width: 100px"
                      fit-input-width
                      :show-arrow="false"
                    >
                      <el-option
                        v-for="name in Object.keys(searchSuggestAPIs)"
                        :key="name"
                        :label="
                          t(searchSuggestAPIs[name as keyof typeof searchSuggestAPIs].nameKey)
                        "
                        :value="name"
                      />
                    </el-select>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </SettingsSection>

      <SettingsSection section="appearance" grid>
        <SettingsSwitch
          data-setting-id="search.expandAlways"
          v-model="settings.search.expandAlways"
          @change="!settings.search.expandAlways && (settings.search.showIconAlways = false)"
          :label="t('search.alwaysExpandSearchBar')"
        />
        <SettingsNumberSlider
          data-setting-id="search.expandWidth"
          v-model="settings.search.expandWidth"
          :min="300"
          :max="900"
          :step="10"
          :label="t('search.expandWidth')"
        />
        <SettingsSwitch
          data-setting-id="search.showIconAlways"
          v-model="settings.search.showIconAlways"
          :disabled="!settings.search.expandAlways"
          :disabled-tip="
            t('common.enableOptionFirstTip', { option: t('search.alwaysExpandSearchBar') })
          "
          :label="t('search.alwaysShowIcon')"
        />
        <SettingsSwitch
          data-setting-id="search.shadow"
          v-model="settings.search.style.shadow"
          :label="t('search.shadow')"
        />
        <SettingsSwitch
          data-setting-id="search.leftAlignInput"
          v-model="settings.search.leftAlignInput"
          :label="t('search.leftAlignInput')"
        />
        <SettingsSwitch
          data-setting-id="search.focusScale"
          v-model="settings.perf.focus.scale"
          :disabled="prefersReducedMotion || dynamicBgActive"
          :disabled-tip="
            prefersReducedMotion
              ? t('perf.reducedMotionDisabledTip')
              : t('background.dynamicUnsupportedTip')
          "
          :label="t('perf.focus.scale')"
          @change="handleFocusScaleOrBlurChange"
        />
        <SettingsSwitch
          data-setting-id="search.focusBlur"
          v-model="settings.perf.focus.blur"
          :disabled="dynamicBgActive"
          :disabled-tip="t('background.dynamicUnsupportedTip')"
          :label="t('perf.focus.blur')"
          @change="handleFocusScaleOrBlurChange"
        />
        <SettingsSwitch
          data-setting-id="search.focusDim"
          v-model="settings.perf.focus.dim"
          :label="t('perf.focus.dim')"
          @change="handleFocusDimChange"
        />
        <div data-setting-id="search.placeholder" class="settings__item settings__item--horizontal">
          <div class="settings__label">{{ t('search.placeholder') }}</div>
          <el-input
            v-model="settings.search.placeholder"
            class="settings-control-field"
            :placeholder="t('newtab:search.placeholder')"
            style="width: 120px"
          />
        </div>
      </SettingsSection>
    </template>
  </div>
</template>

<style>
.search-settings__suggestions-group {
  grid-column: 1 / -1;
  min-width: 0;

  > .settings__item {
    margin-top: 0;
  }
}

.search-settings__divider-collapse,
.search-settings__suggestions-collapse {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transition:
    grid-template-rows var(--el-transition-duration) cubic-bezier(0.4, 0, 0.2, 1),
    opacity var(--el-transition-duration) ease;
}

.search-settings__suggestions-collapse {
  padding-inline: 4px;
  margin-inline: -4px;
}

.search-settings__suggestions-group.is-open {
  .search-settings__divider-collapse,
  .search-settings__suggestions-collapse {
    grid-template-rows: 1fr;
    opacity: 1;
  }
}

.search-settings__divider-inner,
.search-settings__suggestions-inner {
  min-height: 0;
  overflow: hidden;
}

.search-settings__divider {
  height: 1px;
  margin: 4px 0 12px;
  background-color: var(--el-border-color);
  opacity: 0.7;
}

.search-settings__suggestions {
  display: grid;
  gap: 12px;
  padding-inline-start: 16px;
  padding-bottom: 4px;
  margin-top: 8px;
  border-inline-start: 2px solid var(--el-border-color);
  transition: border-color var(--el-transition-duration-fast) ease;
}

.search-settings__provider-group {
  display: grid;
  gap: 8px;
  min-width: 0;
}

.search-settings__providers {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}

.search-settings__provider-chip {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  min-height: 30px;
  font-size: var(--el-font-size-extra-small);
  line-height: 1.3;
  color: var(--el-text-color-regular);
  background-color: var(--settings-option-background);
  border: 1.5px solid var(--el-border-color);
  border-radius: 999px;
  transition:
    background-color var(--el-transition-duration-fast) ease,
    border-color var(--el-transition-duration-fast) ease,
    color var(--el-transition-duration-fast) ease;

  &:not(.is-disabled):hover {
    color: var(--el-color-primary-dark-2);
    border-color: var(--el-color-primary-light-3);
  }

  &.is-active {
    font-weight: 500;
    color: var(--le-on-active-container);
    background-color: var(--settings-option-active-background);
    border-color: color-mix(in oklab, var(--le-on-active-container) 55%, transparent);
  }

  &.is-disabled {
    opacity: 0.6;
  }

  &:has(> .search-settings__provider-toggle:focus-visible) {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }
}

.search-settings__provider-toggle {
  display: inline-flex;
  flex: 1;
  gap: 6px;
  align-items: center;
  min-width: 0;
  padding: 5px 11px;
  font: inherit;
  color: inherit;
  text-align: start;
  cursor: pointer;
  user-select: none;
  background: transparent;
  border: none;

  &:focus-visible {
    outline: none;
  }

  &:disabled {
    cursor: not-allowed;
  }
}

.search-settings__provider-chip:has(> .search-settings__provider-tip)
  .search-settings__provider-toggle {
  padding-inline-end: 4px;
}

.search-settings__provider-check {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  color: transparent;
  border: 1.5px solid var(--el-border-color);
  border-radius: 50%;
  transition:
    background-color var(--el-transition-duration-fast) ease,
    border-color var(--el-transition-duration-fast) ease,
    color var(--el-transition-duration-fast) ease;
}

.search-settings__provider-chip.is-active .search-settings__provider-check {
  color: var(--le-on-primary, var(--el-color-white));
  background-color: var(--el-color-primary);
  border-color: var(--el-color-primary);
}

.search-settings__provider-check-icon {
  width: 10px;
  height: 10px;
}

.search-settings__provider-label {
  min-width: 0;
  overflow-wrap: anywhere;
}

.search-settings__provider-tip {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  margin-inline-end: 8px;

  .settings-info-tip {
    margin-inline-start: 0;
    font-size: 14px;

    &:focus-visible {
      outline: 2px solid var(--el-color-primary);
      outline-offset: 2px;
      border-radius: 50%;
    }
  }
}

.search-settings__permission {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  font-size: var(--el-font-size-extra-small);
  line-height: 1.5;
  color: var(--el-text-color-secondary);
  background-color: var(--settings-option-background);
  border: 1px solid var(--el-border-color);
  border-radius: var(--le-radius-inner);
}

.search-settings__sub-params {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 22px;

  &:has(> :only-child) {
    grid-template-columns: 1fr;
  }

  > .settings__item {
    margin-top: 0;
  }

  > .settings__item--horizontal {
    display: grid;
    grid-template-columns: minmax(0, 1fr) max-content;
    gap: 0 12px;
    align-items: center;
    min-width: 0;

    > .settings__label {
      min-width: 0;
      overflow-wrap: anywhere;
    }

    > :not(.settings__label) {
      justify-self: end;
      max-width: 100%;
    }
  }
}

@media (width <= 720px) {
  .search-settings__sub-params {
    grid-template-columns: 1fr;
  }
}

@media (width <= 599px) {
  .search-settings__suggestions {
    padding-inline-start: 12px;
  }

  .search-settings__providers {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .search-settings__provider-chip {
    display: flex;
    width: 100%;
    min-height: 36px;
    border-radius: var(--le-radius-inner);
  }

  .search-settings__provider-toggle {
    padding: 7px 10px;
  }

  .search-settings__provider-chip:has(> .search-settings__provider-tip)
    .search-settings__provider-toggle {
    padding-inline-end: 4px;
  }
}

html.reduced-motion {
  .search-settings__divider-collapse,
  .search-settings__suggestions-collapse {
    transition-duration: 0ms;
  }
}
</style>
