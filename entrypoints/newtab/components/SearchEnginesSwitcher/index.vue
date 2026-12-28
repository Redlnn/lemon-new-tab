<script setup lang="ts">
import { DragDropProvider, type DragEndEvent } from '@dnd-kit/vue'
import type { DropdownInstance } from 'element-plus'
import { useTranslation } from 'i18next-vue'
import Delete16Regular from '~icons/fluent/delete-16-regular'
import Edit16Regular from '~icons/fluent/edit-16-regular'
import AddRound from '~icons/ic/round-add'
import BlockRound from '~icons/ic/round-block'
import RestoreRound from '~icons/ic/round-restore'

import type { BuiltInSearchEngineKey } from '@/shared/searchEngines'
import { defaultSettings, useSettingsStore } from '@/shared/settings'

import BaseDialog from '@newtab/components/BaseDialog.vue'
import usePerfClasses from '@newtab/composables/usePerfClasses'
import { useVirtualContextMenu } from '@newtab/composables/useVirtualContextMenu'
import { useCustomSearchEngineStore } from '@newtab/shared/customSearchEngine'
import { useCustomEngineFavicon } from '@newtab/shared/customSearchEngine/useCustomEngineFavicon'
import { dndSensors } from '@newtab/shared/dnd'
import {
  BUILT_IN_SEARCH_ENGINE_KEYS,
  getAvailableSearchEngineIds,
  getVisibleBuiltInSearchEngineKeys,
  isBuiltInSearchEngineKey,
  normalizeBuiltInSearchEngineOrder,
  searchEngines,
} from '@newtab/shared/search'

import AddCustomSearchEngine from './components/AddCustomSearchEngine.vue'
import SearchEngineItem from './components/SearchEngineItem.vue'

const { t } = useTranslation()

const opened = defineModel<boolean>({ required: true })

const settings = useSettingsStore()
const customSearchEngineStore = useCustomSearchEngineStore()
const { resolveCustomEngineIcon } = useCustomEngineFavicon()
const customEngineItems = computed(() =>
  customSearchEngineStore.items.map((engine) => ({
    engine,
    icon: resolveCustomEngineIcon(engine),
  })),
)

const perf = usePerfClasses(() => settings.perf.dialog)
const enginePopperClass = perf('context-menu-popper se-switcher-menu-popper')

const addCustomSearchEngineRef = ref<InstanceType<typeof AddCustomSearchEngine>>()
const visibleBuiltInEngines = computed(() =>
  getVisibleBuiltInSearchEngineKeys(
    settings.search.builtInEngineOrder,
    settings.search.hiddenBuiltInEngines,
  ),
)
const availableEngineIds = computed(() =>
  getAvailableSearchEngineIds(
    settings.search.builtInEngineOrder,
    settings.search.hiddenBuiltInEngines,
    customSearchEngineStore.items.map((engine) => engine.id),
  ),
)
const canRestoreBuiltInEngines = computed(() => {
  if (settings.search.hiddenBuiltInEngines.length > 0) return true
  const order = normalizeBuiltInSearchEngineOrder(settings.search.builtInEngineOrder)
  return BUILT_IN_SEARCH_ENGINE_KEYS.some((key, index) => order[index] !== key)
})

function restoreBuiltInSearchEngines() {
  settings.search.builtInEngineOrder = [...BUILT_IN_SEARCH_ENGINE_KEYS]
  settings.search.hiddenBuiltInEngines = []
}

function selectCustomEngine(engineId: string) {
  settings.search.engine = engineId
}

function editCustomEngine(engineId: string) {
  if (!addCustomSearchEngineRef.value?.openEditDialog(engineId)) {
    closeOpenedMenu()
  }
}

async function deleteCustomEngine(engineId: string) {
  const engine = customSearchEngineStore.items.find((item) => item.id === engineId)
  if (!engine) {
    closeOpenedMenu()
    return
  }

  try {
    await ElMessageBox.confirm(
      t('customSearchEngine.deleteConfirm', { name: engine.name }),
      t('common.warning'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.no'),
        type: 'warning',
      },
    )

    const targetIndex = customSearchEngineStore.items.findIndex((item) => item.id === engineId)
    if (targetIndex < 0) return
    const currentIndex = availableEngineIds.value.indexOf(engineId)
    customSearchEngineStore.items.splice(targetIndex, 1)
    await customSearchEngineStore.save()

    if (settings.search.engine !== engineId) return
    const available = availableEngineIds.value
    if (available.length > 0) {
      settings.search.engine = available[Math.max(currentIndex, 0) % available.length]!
      return
    }

    settings.search.hiddenBuiltInEngines = settings.search.hiddenBuiltInEngines.filter(
      (key) => key !== defaultSettings.search.engine,
    )
    settings.search.engine = defaultSettings.search.engine
  } catch {
    // 用户取消删除
  }
}

type SearchEngineMenuTarget =
  | { group: 'built-in'; id: BuiltInSearchEngineKey }
  | { group: 'custom'; id: string }

const menuDropdownRef = useTemplateRef<DropdownInstance>('menuDropdownRef')
const menuVisible = ref(false)
const {
  triggerRef: menuTriggerRef,
  target: menuTarget,
  open: openEngineMenu,
  close: closeOpenedMenu,
} = useVirtualContextMenu<SearchEngineMenuTarget>(menuDropdownRef)

function isMenuOpenFor(group: 'built-in' | 'custom', id: string) {
  return menuVisible.value && menuTarget.value?.group === group && menuTarget.value?.id === id
}

function hideBuiltInEngine(key: string) {
  if (!isBuiltInSearchEngineKey(key)) return
  const currentIndex = availableEngineIds.value.indexOf(key)
  if (currentIndex < 0 || availableEngineIds.value.length <= 1) return

  settings.search.hiddenBuiltInEngines = [...settings.search.hiddenBuiltInEngines, key]
  if (settings.search.engine !== key) return

  const available = availableEngineIds.value
  settings.search.engine = available[currentIndex % available.length]!
}

function moveItem<T>(items: T[], from: number, to: number) {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return false
  const [item] = items.splice(from, 1)
  items.splice(to, 0, item!)
  return true
}

type SearchEngineDndData = {
  kind: 'search-engine'
  id: string
  index: number
  group: 'built-in' | 'custom'
}

function getDndData(source: unknown): SearchEngineDndData | null {
  const data = (source as { data?: unknown } | null)?.data
  if (!data || typeof data !== 'object' || (data as { kind?: unknown }).kind !== 'search-engine') {
    return null
  }
  return data as SearchEngineDndData
}

async function handleDragEnd(event: DragEndEvent) {
  closeOpenedMenu()
  if (event.canceled) return

  const source = event.operation.source as {
    data?: unknown
    initialIndex?: unknown
    index?: unknown
  } | null
  const data = getDndData(source)
  const from = typeof source?.initialIndex === 'number' ? source.initialIndex : data?.index
  const to = typeof source?.index === 'number' ? source.index : from
  if (!data || from === undefined || to === undefined || from === to) return

  if (data.group === 'custom') {
    if (moveItem(customSearchEngineStore.items, from, to)) {
      await customSearchEngineStore.save()
    }
    return
  }

  const targetKey = visibleBuiltInEngines.value[to]
  const order = normalizeBuiltInSearchEngineOrder(settings.search.builtInEngineOrder)
  if (
    !targetKey ||
    !moveItem(order, order.indexOf(data.id as BuiltInSearchEngineKey), order.indexOf(targetKey))
  ) {
    return
  }
  settings.search.builtInEngineOrder = order
}
</script>

<template>
  <base-dialog
    v-model="opened"
    :title="t('menu.searchEnginePreference')"
    width="560px"
    container-class="se-switcher__dialog"
    @scroll="closeOpenedMenu"
  >
    <div class="se-switcher-body noselect">
      <DragDropProvider :sensors="dndSensors" @dragStart="closeOpenedMenu" @dragEnd="handleDragEnd">
        <!-- 内置搜索引擎 -->
        <section class="se-switcher-section">
          <div class="se-switcher-section__header">
            <div class="se-switcher-section__title-group">
              <span class="se-switcher-section__title">
                {{ t('customSearchEngine.builtInTitle') }}
              </span>
              <span class="se-switcher-section__count">{{ visibleBuiltInEngines.length }}</span>
            </div>
            <el-popconfirm
              v-if="canRestoreBuiltInEngines"
              width="230"
              placement="top"
              :confirm-button-text="t('common.confirm')"
              :cancel-button-text="t('common.no')"
              :icon="RestoreRound"
              icon-color="var(--el-color-warning)"
              :title="t('settings:search.restoreHiddenEnginesTitle')"
              @confirm="restoreBuiltInSearchEngines"
            >
              <template #reference>
                <button type="button" class="se-switcher-restore__btn">
                  <RestoreRound class="se-switcher-restore__icon" aria-hidden="true" />
                  <span>{{ t('settings:background.resetDefaults') }}</span>
                </button>
              </template>
            </el-popconfirm>
          </div>

          <div class="se-switcher-grid">
            <SearchEngineItem
              v-for="(key, index) in visibleBuiltInEngines"
              :id="key"
              :key="key"
              :index="index"
              group="built-in"
              :name="t(searchEngines[key].nameKey)"
              :url="searchEngines[key].url"
              :icon-url="searchEngines[key].iconUrl"
              :is-active="settings.search.engine === key"
              :is-menu-open="isMenuOpenFor('built-in', key)"
              @select="settings.search.engine = $event"
              @open-menu="openEngineMenu({ group: 'built-in', id: key }, $event)"
            />
          </div>
        </section>

        <!-- 自定义搜索引擎 -->
        <section class="se-switcher-section">
          <div class="se-switcher-section__header">
            <div class="se-switcher-section__title-group">
              <span class="se-switcher-section__title">
                {{ t('customSearchEngine.title') }}
              </span>
              <span v-if="customEngineItems.length > 0" class="se-switcher-section__count">
                {{ customEngineItems.length }}
              </span>
            </div>
            <button
              v-if="customEngineItems.length > 0"
              type="button"
              class="se-switcher-section__action"
              @click="addCustomSearchEngineRef?.openAddDialog"
            >
              <AddRound class="se-switcher-section__action-icon" aria-hidden="true" />
              <span>{{ t('builtinApps.add') }}</span>
            </button>
          </div>

          <div v-if="customEngineItems.length > 0" class="se-switcher-grid">
            <SearchEngineItem
              v-for="({ engine, icon }, index) in customEngineItems"
              :id="engine.id"
              :key="engine.id"
              :index="index"
              group="custom"
              :name="engine.name"
              :url="engine.url"
              :is-active="settings.search.engine === engine.id"
              :is-menu-open="isMenuOpenFor('custom', engine.id)"
              :icon-url="icon.src"
              :auto-text-icon="icon.autoTextIcon"
              @select="selectCustomEngine"
              @open-menu="openEngineMenu({ group: 'custom', id: engine.id }, $event)"
            />
          </div>

          <button
            v-else
            type="button"
            class="se-switcher-empty"
            @click="addCustomSearchEngineRef?.openAddDialog"
          >
            <span class="se-switcher-empty__icon" aria-hidden="true">
              <AddRound class="se-switcher-empty__icon-svg" />
            </span>
            <span class="se-switcher-empty__text">
              <span class="se-switcher-empty__title">{{ t('customSearchEngine.add') }}</span>
              <span class="se-switcher-empty__hint">
                {{ t('customSearchEngine.addDialog.urlHelp') }}
              </span>
            </span>
          </button>
        </section>
      </DragDropProvider>
    </div>

    <el-dropdown
      ref="menuDropdownRef"
      :virtual-ref="menuTriggerRef"
      :show-arrow="false"
      virtual-triggering
      trigger="contextmenu"
      placement="bottom-start"
      :popper-options="{ modifiers: [{ name: 'offset', options: { offset: [0, 4] } }] }"
      :popper-class="enginePopperClass"
      @visible-change="menuVisible = $event"
    >
      <template #dropdown>
        <el-dropdown-menu v-if="menuTarget" class="noselect">
          <template v-if="menuTarget.group === 'custom'">
            <el-dropdown-item :icon="Edit16Regular" @click="editCustomEngine(menuTarget.id)">
              <span>{{ t('common.edit') }}</span>
            </el-dropdown-item>
            <el-dropdown-item :icon="Delete16Regular" @click="deleteCustomEngine(menuTarget.id)">
              <span>{{ t('common.delete') }}</span>
            </el-dropdown-item>
          </template>
          <el-dropdown-item
            v-else
            :icon="BlockRound"
            :disabled="availableEngineIds.length <= 1"
            @click="availableEngineIds.length > 1 && hideBuiltInEngine(menuTarget.id)"
          >
            <span>{{ t('quickLinks.hide') }}</span>
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </base-dialog>

  <add-custom-search-engine ref="addCustomSearchEngineRef" />
</template>

<style lang="scss">
.se-switcher__dialog {
  --se-item-background: var(--le-dialog-card-background);
  --se-item-border: color-mix(in oklch, var(--el-border-color) 55%, transparent);
  --se-item-hover-background: color-mix(
    in oklch,
    var(--el-color-primary) 5%,
    var(--le-dialog-card-background)
  );
  --se-item-hover-border: color-mix(
    in oklch,
    var(--el-color-primary) 40%,
    var(--el-border-color)
  );
  --se-item-active-background: color-mix(
    in oklch,
    var(--el-color-primary) 12%,
    var(--le-dialog-card-background)
  );
  --se-icon-background: var(--el-fill-color-blank);
  --se-icon-border: color-mix(in oklch, var(--el-border-color) 48%, transparent);
}

html.dark .se-switcher__dialog {
  --se-icon-background: color-mix(in oklch, var(--el-fill-color-light) 92%, white 8%);
  --se-icon-border: color-mix(in oklch, var(--el-border-color) 65%, transparent);
}

.se-switcher-body {
  display: flex;
  flex-direction: column;
  gap: 18px;
  width: 100%;
  margin-top: 14px;
}

.se-switcher-section {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.se-switcher-section__header {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  min-height: 24px;
  padding-inline: 2px;
}

.se-switcher-section__title-group {
  display: inline-flex;
  gap: 7px;
  align-items: center;
  min-width: 0;
}

.se-switcher-section__title {
  font-size: var(--el-font-size-small);
  font-weight: 600;
  color: var(--el-text-color-secondary);
}

.se-switcher-section__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 18px;
  padding: 0 6px;
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  color: var(--el-text-color-secondary);
  background-color: color-mix(in oklch, var(--el-fill-color-darker) 55%, transparent);
  border-radius: 999px;
}

.se-switcher-restore__btn {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  justify-content: center;
  height: 26px;
  padding: 0 10px;
  font-family: inherit;
  font-size: var(--el-font-size-extra-small);
  font-weight: 500;
  line-height: 1;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  background-color: transparent;
  border: none;
  border-radius: 999px;
  transition:
    color var(--el-transition-duration-fast) ease,
    background-color var(--el-transition-duration-fast) ease;

  &:hover,
  &:focus-visible {
    color: var(--el-color-danger);
    background-color: color-mix(in oklch, var(--el-color-danger) 12%, transparent);
  }

  &:active {
    background-color: color-mix(in oklch, var(--el-color-danger) 18%, transparent);
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }
}

.se-switcher-restore__icon,
.se-switcher-section__action-icon {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
}

.se-switcher-section__action {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  justify-content: center;
  height: 26px;
  padding: 0 10px;
  font-family: inherit;
  font-size: var(--el-font-size-extra-small);
  font-weight: 600;
  line-height: 1;
  color: var(--el-color-primary-dark-2);
  cursor: pointer;
  background-color: color-mix(in oklch, var(--el-color-primary) 13%, transparent);
  border: none;
  border-radius: 999px;
  transition:
    color var(--el-transition-duration-fast) ease,
    background-color var(--el-transition-duration-fast) ease;

  html.dark & {
    color: var(--el-color-primary-light-3);
  }

  &:hover,
  &:focus-visible {
    background-color: color-mix(in oklch, var(--el-color-primary) 22%, transparent);
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }
}

.se-switcher-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;

  @media (width <= 500px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.se-switcher-item {
  display: flex;
  gap: 12px;
  align-items: center;
  min-width: 0;
  min-height: 60px;
  padding: 10px 10px 10px 12px;
  touch-action: manipulation;
  cursor: pointer;
  background-color: var(--se-item-background);
  border: 1.5px solid var(--se-item-border);
  border-radius: var(--le-radius-surface);
  transition:
    background-color var(--el-transition-duration-fast) ease,
    border-color var(--el-transition-duration-fast) ease,
    box-shadow var(--el-transition-duration-fast) ease,
    transform var(--el-transition-duration-fast) ease;

  @media (width <= 500px) {
    min-height: 56px;
    padding: 9px 10px 9px 12px;
  }

  &:hover {
    background-color: var(--se-item-hover-background);
    border-color: var(--se-item-hover-border);
    transform: translateY(-1px);
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }

  &.is-active {
    background-color: var(--se-item-active-background);
    border-color: var(--el-color-primary);
    box-shadow: 0 2px 10px -2px color-mix(in oklch, var(--el-color-primary) 24%, transparent);
  }
}

.se-switcher-item__icon {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  overflow: hidden;
  background-color: var(--se-icon-background);
  border: 1px solid var(--se-icon-border);
  border-radius: var(--le-radius-inner);
}

.se-switcher-item__img {
  display: block;
  width: 20px;
  height: 20px;
  object-fit: contain;
}

.se-switcher-item__auto-text {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  font-size: calc(15px * var(--auto-text-scale, 1));
  font-weight: 600;
  line-height: 1;
  color: var(--auto-icon-light);
  white-space: nowrap;
  user-select: none;
  border-radius: inherit;

  html.monet & {
    font-size: calc(14px * var(--auto-text-scale, 1));
    color: var(--le-monet-icon-fg);
    background-color: var(--le-monet-icon-bg);
  }
}

.se-switcher-item__content {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.se-switcher-item__label {
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: var(--el-font-size-base);
  font-weight: 600;
  line-height: 1.3;
  color: var(--el-text-color-primary);
  white-space: nowrap;
}

.se-switcher-item__url {
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: var(--el-font-size-extra-small);
  line-height: 1.3;
  color: var(--el-text-color-secondary);
  white-space: nowrap;
}

.se-switcher-item__trailing {
  display: inline-flex;
  flex-shrink: 0;
  gap: 2px;
  align-items: center;
}

.se-switcher-item__more {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  background-color: transparent;
  border: none;
  border-radius: 50%;
  opacity: 0;
  transition:
    opacity var(--el-transition-duration-fast) ease,
    color var(--el-transition-duration-fast) ease,
    background-color var(--el-transition-duration-fast) ease;

  .se-switcher-item:hover &,
  .se-switcher-item:focus-within &,
  .se-switcher-item.is-menu-open & {
    opacity: 1;
  }

  &:hover,
  &:focus-visible,
  .se-switcher-item.is-menu-open & {
    color: var(--el-text-color-primary);
    background-color: color-mix(in oklch, var(--el-fill-color-darker) 65%, transparent);
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 1px;
  }

  @media (hover: none), (pointer: coarse) {
    opacity: 0.7;
  }
}

.se-switcher-item__more-icon {
  width: 16px;
  height: 16px;
}

.se-switcher-item__checked {
  color: var(--el-color-primary);
}

.se-switcher-empty {
  display: flex;
  gap: 12px;
  align-items: center;
  width: 100%;
  padding: 12px 14px;
  font-family: inherit;
  color: var(--el-text-color-secondary);
  text-align: left;
  cursor: pointer;
  background-color: color-mix(in oklch, var(--le-dialog-card-background) 60%, transparent);
  border: 1.5px dashed color-mix(in oklch, var(--el-border-color) 85%, transparent);
  border-radius: var(--le-radius-surface);
  transition:
    color var(--el-transition-duration-fast) ease,
    border-color var(--el-transition-duration-fast) ease,
    background-color var(--el-transition-duration-fast) ease;

  &:hover,
  &:focus-visible {
    color: var(--el-text-color-primary);
    background-color: var(--se-item-hover-background);
    border-color: var(--el-color-primary);
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }
}

.se-switcher-empty__icon {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  color: var(--el-color-primary);
  background-color: color-mix(in oklch, var(--el-color-primary) 12%, transparent);
  border-radius: var(--le-radius-inner);
}

.se-switcher-empty__icon-svg {
  width: 20px;
  height: 20px;
}

.se-switcher-empty__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.se-switcher-empty__title {
  font-size: var(--el-font-size-base);
  font-weight: 600;
  line-height: 1.3;
  color: var(--el-text-color-primary);
}

.se-switcher-empty__hint {
  font-size: var(--el-font-size-extra-small);
  line-height: 1.4;
  color: var(--el-text-color-secondary);
}

@media (prefers-reduced-motion: reduce) {
  .se-switcher-item {
    transition: none;

    &:hover {
      transform: none;
    }
  }
}
</style>
