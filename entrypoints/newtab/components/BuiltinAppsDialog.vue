<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import OpenInNewRound from '~icons/ic/round-open-in-new'

import {
  BUILT_IN_APP_IDS,
  builtInApps,
  isWidgetBuiltInAppId,
  resolveBuiltInAppId,
  type BuiltInAppId,
} from '@/shared/builtinApps'
import { useQuickLinksStore } from '@/shared/quickLinks'
import { useSettingsStore } from '@/shared/settings'
import type { WidgetId } from '@/shared/widgets'

import { useAppDialogs } from '@newtab/composables/appDialogs'

import BaseDialog from './BaseDialog.vue'
import { useWidgetsStore } from './Widgets/composables/useWidgetsState'

const opened = defineModel<boolean>({ required: true })
const { t } = useTranslation('newtab')
const settings = useSettingsStore()
const quickLinksStore = useQuickLinksStore()
const widgetsStore = useWidgetsStore()
const dialogs = useAppDialogs()

onMounted(() => {
  void widgetsStore.init()
})

function hasInQuickLinks(id: BuiltInAppId): boolean {
  return quickLinksStore.items.some((item) => resolveBuiltInAppId(item) === id)
}

function isInTray(id: BuiltInAppId): boolean {
  return !settings.layout.hiddenTrayApps.includes(id)
}

function setInTray(id: BuiltInAppId, enabled: boolean) {
  const set = new Set(settings.layout.hiddenTrayApps)
  if (enabled) set.delete(id)
  else set.add(id)
  settings.layout.hiddenTrayApps = BUILT_IN_APP_IDS.filter((item) => set.has(item))
}

function isPinnedWidget(id: WidgetId): boolean {
  return widgetsStore.layout[id].pinned
}

async function setQuickLinkEnabled(id: BuiltInAppId, enabled: boolean) {
  await quickLinksStore.setBuiltInAppEnabled(id, enabled)
}

async function setPinnedWidget(id: WidgetId, pinned: boolean) {
  await widgetsStore.setWidgetPinned(id, pinned)
}

function openApp(id: BuiltInAppId) {
  opened.value = false
  dialogs.open(id)
}
</script>

<template>
  <base-dialog
    v-model="opened"
    :title="t('builtinApps.title')"
    width="520px"
    container-class="builtin-apps-dialog"
  >
    <template #title-extra>
      <div class="builtin-apps-title-switch">
        <span class="builtin-apps-title-switch__label">
          {{ t('builtinApps.actionBtnEntry') }}
        </span>
        <el-switch
          v-model="settings.layout.showWidgetsBtn"
          :aria-label="t('builtinApps.actionBtnEntry')"
          size="small"
        />
      </div>
    </template>
    <div class="builtin-apps-list">
      <div v-for="id in BUILT_IN_APP_IDS" :key="id" class="builtin-app-row">
        <button type="button" class="builtin-app-row__identity" @click="openApp(id)">
          <div class="builtin-app-row__icon-wrap">
            <img
              class="builtin-app-row__icon"
              :src="builtInApps[id].iconUrl"
              :alt="t(builtInApps[id].titleKey)"
            />
          </div>
          <div class="builtin-app-row__meta">
            <div class="builtin-app-row__name">
              <span>{{ t(builtInApps[id].titleKey) }}</span>
              <el-icon class="builtin-app-row__open-icon" :size="14"><open-in-new-round /></el-icon>
            </div>
            <div class="builtin-app-row__desc">{{ t(`builtinApps.desc.${id}`) }}</div>
          </div>
        </button>

        <div class="builtin-app-row__controls">
          <div class="builtin-app-row__switch-item">
            <span class="builtin-app-row__switch-label">{{ t('builtinApps.shortcutSwitch') }}</span>
            <el-switch
              :model-value="hasInQuickLinks(id)"
              :aria-label="`${t(builtInApps[id].titleKey)} - ${t('builtinApps.shortcutSwitch')}`"
              size="small"
              @update:model-value="setQuickLinkEnabled(id, Boolean($event))"
            />
          </div>
          <div class="builtin-app-row__switch-item">
            <span class="builtin-app-row__switch-label">{{ t('builtinApps.traySwitch') }}</span>
            <el-switch
              :model-value="isInTray(id)"
              :aria-label="`${t(builtInApps[id].titleKey)} - ${t('builtinApps.traySwitch')}`"
              size="small"
              @update:model-value="setInTray(id, Boolean($event))"
            />
          </div>
          <div v-if="isWidgetBuiltInAppId(id)" class="builtin-app-row__switch-item">
            <span class="builtin-app-row__switch-label">{{ t('widgets.common.pinToPage') }}</span>
            <el-switch
              :model-value="isPinnedWidget(id)"
              :aria-label="`${t(builtInApps[id].titleKey)} - ${t('widgets.common.pinToPage')}`"
              size="small"
              @update:model-value="setPinnedWidget(id, Boolean($event))"
            />
          </div>
        </div>
      </div>
    </div>
  </base-dialog>
</template>

<style>
.builtin-apps-title-switch {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  font-size: 13px;
  font-weight: 400;
  color: var(--el-text-color-regular);
}

.builtin-apps-title-switch__label {
  white-space: nowrap;
}

.builtin-apps-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 0 8px;
}

.builtin-app-row {
  display: flex;
  gap: 14px;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px;
  background-color: color-mix(in oklab, var(--el-text-color-primary) 5.5%, transparent);
  border: 1px solid color-mix(in oklab, var(--el-text-color-primary) 7%, transparent);
  border-radius: var(--le-radius-surface, 16px);
  transition: background-color var(--el-transition-duration-fast) ease;

  &:hover {
    background-color: color-mix(in oklab, var(--el-text-color-primary) 9%, transparent);
  }

  @media (width <= 500px) {
    flex-direction: column;
    align-items: stretch;
  }
}

.builtin-app-row__identity {
  display: flex;
  flex: 1;
  gap: 12px;
  align-items: center;
  min-width: 0;
  padding: 0;
  color: inherit;
  text-align: left;
  cursor: pointer;
  background: transparent;
  border: none;

  &:hover .builtin-app-row__open-icon {
    color: var(--el-color-primary);
    opacity: 1;
  }
}

.builtin-app-row__icon-wrap {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  padding: 10px;
  background-color: var(--le-monet-icon-bg);
  border-radius: var(--le-radius-medium, 14px);
}

.builtin-app-row__icon {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.builtin-app-row__meta {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.builtin-app-row__name {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.builtin-app-row__open-icon {
  color: var(--el-text-color-secondary);
  opacity: 0.45;
  transition:
    opacity var(--el-transition-duration-fast) ease,
    color var(--el-transition-duration-fast) ease;
}

.builtin-app-row__desc {
  font-size: 12px;
  line-height: 1.4;
  color: var(--el-text-color-secondary);
}

.builtin-app-row__controls {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  gap: 6px;
  align-items: flex-end;

  @media (width <= 500px) {
    flex-flow: row wrap;
    gap: 8px 14px;
    justify-content: flex-start;
    padding-top: 10px;
    border-top: 1px solid var(--el-border-color-lighter);
  }
}

.builtin-app-row__switch-item {
  display: inline-flex;
  gap: 8px;
  align-items: center;
}

.builtin-app-row__switch-label {
  font-size: 12px;
  color: var(--el-text-color-regular);
  white-space: nowrap;
}
</style>
