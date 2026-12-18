<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import BubbleChartRound from '~icons/ic/round-bubble-chart'
import RestoreRound from '~icons/ic/round-restore'

import FeatureUnavailableTrigger from '@platform/FeatureUnavailableTrigger.vue'

import { platformCapabilities, type PlatformFeatureKey } from '@/shared/platform/capabilities'
import {
  SEARCH_SUGGESTION_PROVIDER_IDS,
  normalizeSuggestionProviders,
  suggestionProviderNameKey,
  type SearchSuggestionProviderId,
} from '@/shared/searchSuggestionProviders'
import { isSuggestionProviderAvailable, useSettingsStore } from '@/shared/settings'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import { useBrowserHistoryPermission } from '@newtab/composables/useBrowserHistoryPermission'
import { BUILT_IN_SEARCH_ENGINE_KEYS, searchSuggestAPIs } from '@newtab/shared/search'

import SyncAvailabilityIcon from '../components/SyncAvailabilityIcon.vue'

import SettingsNumberSlider from './SettingsNumberSlider.vue'
import SettingsSection from './SettingsSection.vue'
import SettingsSwitch from './SettingsSwitch.vue'

const { t } = useTranslation('settings')

const settings = useSettingsStore()
const { granted: historyGranted, request: requestHistory } = useBrowserHistoryPermission()
const historyPermissionPending = ref(false)
// 独立的勾选草稿使授权被拒绝时，Checkbox 的内部状态也能明确回退。
const providerSelection = reactive(
  Object.fromEntries(
    SEARCH_SUGGESTION_PROVIDER_IDS.map((id) => [
      id,
      settings.search.suggestionProviders.includes(id),
    ]),
  ),
) as Record<SearchSuggestionProviderId, boolean>
watch(
  () => settings.search.suggestionProviders,
  (selected) => {
    for (const id of SEARCH_SUGGESTION_PROVIDER_IDS) {
      if (id === 'browser-history' && historyPermissionPending.value) continue
      providerSelection[id] = selected.includes(id)
    }
  },
  { deep: true },
)

async function authorizeHistory() {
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

function getProviderFeature(id: SearchSuggestionProviderId): PlatformFeatureKey | undefined {
  if (id === 'browser-history') return 'browserHistory'
  if (id === 'top-sites') return 'topSites'
  if (id === 'remote') return 'remoteSearchSuggestions'
  return undefined
}

async function changeProvider(id: SearchSuggestionProviderId, checked: boolean) {
  if (!isSuggestionProviderAvailable(id)) {
    providerSelection[id] = settings.search.suggestionProviders.includes(id)
    return
  }
  if (id === 'browser-history' && checked && !(await authorizeHistory())) {
    providerSelection[id] = settings.search.suggestionProviders.includes(id)
    return
  }
  settings.search.suggestionProviders = normalizeSuggestionProviders(
    checked
      ? [...settings.search.suggestionProviders, id]
      : settings.search.suggestionProviders.filter((item) => item !== id),
  )
}

const dialogs = useAppDialogs()
const canRestoreBuiltInEngines = computed(
  () =>
    settings.search.hiddenBuiltInEngines.length > 0 ||
    BUILT_IN_SEARCH_ENGINE_KEYS.some(
      (key, index) => settings.search.builtInEngineOrder[index] !== key,
    ),
)

function restoreBuiltInSearchEngines() {
  settings.search.builtInEngineOrder = [...BUILT_IN_SEARCH_ENGINE_KEYS]
  settings.search.hiddenBuiltInEngines = []
}
</script>

<template>
  <div class="settings-page-grid">
    <SettingsSection section="general" mobile-open>
      <el-alert
        v-if="platformCapabilities.platform !== 'web'"
        :title="t('search.tip')"
        type="info"
        show-icon
        :closable="false"
      />
      <SettingsSwitch v-model="settings.search.enabled" :label="t('newtab:common.enable')" />
      <div v-if="settings.search.enabled" class="settings__item settings__item--horizontal">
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
        <div class="settings__item settings__item--horizontal">
          <div class="settings__label">
            {{ t('search.recordSearchHistory') }}
            <SyncAvailabilityIcon catalog-key="searchHistory" />
          </div>
          <el-switch v-model="settings.search.recordHistory" />
        </div>
        <SettingsSwitch v-model="settings.search.openInNewTab" :label="t('common.openInNewTab')" />
        <SettingsSwitch
          class="settings-control-wide"
          v-model="settings.search.suggestionsEnabled"
          :label="t('search.searchSuggestions')"
        />
        <div class="settings__item settings__item--vertical search-settings__provider-settings">
          <div
            class="search-settings__providers"
            role="group"
            :aria-label="t('search.suggestionProviders')"
          >
            <FeatureUnavailableTrigger
              v-for="id in SEARCH_SUGGESTION_PROVIDER_IDS"
              :key="id"
              :feature="getProviderFeature(id)"
              :aria-label="
                t(
                  platformCapabilities.platform === 'web' && id === 'search-history'
                    ? 'search.providers.searchHistoryWeb'
                    : suggestionProviderNameKey(id),
                )
              "
            >
              <el-checkbox
                v-model="providerSelection[id]"
                :disabled="
                  !isSuggestionProviderAvailable(id) ||
                  !settings.search.suggestionsEnabled ||
                  (id === 'browser-history' && historyPermissionPending)
                "
                @change="changeProvider(id, $event === true)"
                >{{
                  t(
                    platformCapabilities.platform === 'web' && id === 'search-history'
                      ? 'search.providers.searchHistoryWeb'
                      : suggestionProviderNameKey(id),
                  )
                }}</el-checkbox
              >
            </FeatureUnavailableTrigger>
          </div>
          <div v-if="platformCapabilities.browserHistory" class="search-settings__hint">
            {{ t('search.historyPermissionDescription') }}
          </div>
          <div
            v-if="
              platformCapabilities.browserHistory &&
              settings.search.suggestionProviders.includes('browser-history') &&
              !historyGranted
            "
            class="search-settings__permission"
          >
            <span>{{ t('search.historyPermissionPending') }}</span>
            <el-button
              :loading="historyPermissionPending"
              :disabled="!settings.search.suggestionsEnabled"
              @click="authorizeHistory"
              >{{ t('search.authorizeHistory') }}</el-button
            >
          </div>
        </div>
        <div class="settings__item settings__item--horizontal">
          <div class="settings__label">{{ t('search.browserHistoryLimit') }}</div>
          <FeatureUnavailableTrigger
            feature="browserHistory"
            :aria-label="t('search.browserHistoryLimit')"
          >
            <el-input-number
              v-model="settings.search.browserHistoryLimit"
              :aria-label="t('search.browserHistoryLimit')"
              :min="1"
              :max="5"
              controls-position="right"
              style="width: 80px"
              :disabled="
                !platformCapabilities.browserHistory ||
                !settings.search.suggestionsEnabled ||
                !settings.search.suggestionProviders.includes('browser-history')
              "
            />
          </FeatureUnavailableTrigger>
        </div>
        <div class="settings__item settings__item--horizontal">
          <div class="settings__label">{{ t('search.searchSuggestionProvider') }}</div>
          <FeatureUnavailableTrigger
            feature="remoteSearchSuggestions"
            :aria-label="t('search.searchSuggestionProvider')"
          >
            <el-select
              v-model="settings.search.suggestionAPI"
              :disabled="
                !platformCapabilities.remoteSearchSuggestions ||
                !settings.search.suggestionsEnabled ||
                !settings.search.suggestionProviders.includes('remote')
              "
              style="width: 100px"
              fit-input-width
              :show-arrow="false"
            >
              <el-option
                v-for="name in Object.keys(searchSuggestAPIs)"
                :key="name"
                :label="t(searchSuggestAPIs[name as keyof typeof searchSuggestAPIs].nameKey)"
                :value="name"
              />
            </el-select>
          </FeatureUnavailableTrigger>
        </div>
      </SettingsSection>

      <SettingsSection section="appearance" grid>
        <SettingsSwitch
          v-model="settings.search.expandAlways"
          @change="!settings.search.expandAlways && (settings.search.showIconAlways = false)"
          :label="t('search.alwaysExpandSearchBar')"
        />
        <SettingsSwitch
          v-model="settings.perf.searchBar.launchAnim"
          :label="t('search.launchAnim')"
        />
        <SettingsNumberSlider
          v-model="settings.search.expandWidth"
          :min="300"
          :max="900"
          :step="10"
          :label="t('search.expandWidth')"
        />
        <SettingsSwitch
          v-model="settings.search.showIconAlways"
          :disabled="!settings.search.expandAlways"
          :disabled-tip="
            t('common.enableOptionFirstTip', { option: t('search.alwaysExpandSearchBar') })
          "
          :label="t('search.alwaysShowIcon')"
        />
        <SettingsSwitch v-model="settings.search.style.shadow" :label="t('search.shadow')" />
        <SettingsSwitch v-model="settings.search.style.border" :label="t('search.border')" />
        <SettingsSwitch
          v-model="settings.search.leftAlignInput"
          :label="t('search.leftAlignInput')"
        />
        <div class="settings__item settings__item--horizontal">
          <div class="settings__label">{{ t('search.placeholder') }}</div>
          <el-input
            v-model="settings.search.placeholder"
            class="settings-control-field"
            :placeholder="t('newtab:search.placeholder')"
            style="width: 120px"
          />
        </div>
      </SettingsSection>

      <SettingsSection section="data">
        <div class="settings__item settings__item--horizontal">
          <div class="settings__label">{{ t('search.restoreHiddenEngines') }}</div>
          <el-popconfirm
            width="220"
            :confirm-button-text="t('newtab:common.confirm')"
            :cancel-button-text="t('newtab:common.no')"
            :icon="RestoreRound"
            icon-color="#626AEF"
            :title="t('search.restoreHiddenEnginesTitle')"
            @confirm="restoreBuiltInSearchEngines"
          >
            <template #reference>
              <el-button :disabled="!canRestoreBuiltInEngines" :icon="RestoreRound" circle />
            </template>
          </el-popconfirm>
        </div>
      </SettingsSection>
    </template>
  </div>
</template>

<style>
.search-settings__provider-settings {
  grid-column: 1 / -1;
}

.search-settings__hint {
  font-size: var(--el-font-size-small);
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}

.search-settings__providers {
  display: flex;
  flex-wrap: wrap;
  gap: 0 16px;
}

.search-settings__providers .el-checkbox {
  margin-right: 0;
}

.search-settings__permission {
  display: flex;
  gap: 12px;
  align-items: center;
}
</style>
