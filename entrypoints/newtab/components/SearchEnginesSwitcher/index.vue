<script setup lang="ts">
import { DragDropProvider, type DragEndEvent } from '@dnd-kit/vue'
import type { DropdownInstance } from 'element-plus'
import { useTranslation } from 'i18next-vue'
import Plus from '~icons/fa7-solid/plus'
import Delete16Regular from '~icons/fluent/delete-16-regular'
import Edit16Regular from '~icons/fluent/edit-16-regular'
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
const enginePopperClass = perf('se-switcher-item__menu-popper')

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
const {
  triggerRef: menuTriggerRef,
  target: menuTarget,
  open: openEngineMenu,
  close: closeOpenedMenu,
} = useVirtualContextMenu<SearchEngineMenuTarget>(menuDropdownRef)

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
    container-class="se-switcher__dialog"
    @scroll="closeOpenedMenu"
  >
    <div style="width: 100%; margin-top: 20px; overflow: hidden">
      <DragDropProvider :sensors="dndSensors" @dragStart="closeOpenedMenu" @dragEnd="handleDragEnd">
        <!-- 内置搜索引擎 -->
        <div class="se-switcher-container noselect">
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
            @select="settings.search.engine = $event"
            @open-menu="openEngineMenu({ group: 'built-in', id: key }, $event)"
          />
        </div>

        <div v-if="canRestoreBuiltInEngines" class="se-switcher-restore noselect">
          <el-popconfirm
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

        <div class="se-switcher-divider noselect">
          {{ t('customSearchEngine.title') }}
        </div>
        <div class="se-switcher-container noselect">
          <SearchEngineItem
            v-for="({ engine, icon }, index) in customEngineItems"
            :id="engine.id"
            :key="engine.id"
            :index="index"
            group="custom"
            :name="engine.name"
            :url="engine.url"
            :is-active="settings.search.engine === engine.id"
            :icon-url="icon.src"
            :auto-text-icon="icon.autoTextIcon"
            @select="selectCustomEngine"
            @open-menu="openEngineMenu({ group: 'custom', id: engine.id }, $event)"
          />
          <div
            role="button"
            tabindex="0"
            class="se-switcher-item se-switcher-item--add"
            :aria-label="t('customSearchEngine.add')"
            @click="addCustomSearchEngineRef?.openAddDialog"
            @keydown.enter="addCustomSearchEngineRef?.openAddDialog"
            @keydown.space.prevent="addCustomSearchEngineRef?.openAddDialog"
          >
            <el-icon size="16" class="se-switcher-item__icon">
              <plus />
            </el-icon>
            <div class="se-switcher-item__content">
              <div class="se-switcher-item__label">
                {{ t('customSearchEngine.add') }}
              </div>
            </div>
          </div>
        </div>
      </DragDropProvider>
    </div>
    <el-dropdown
      ref="menuDropdownRef"
      :virtual-ref="menuTriggerRef"
      :show-arrow="false"
      virtual-triggering
      trigger="contextmenu"
      placement="bottom-start"
      :popper-options="{ modifiers: [{ name: 'offset', options: { offset: [0, 0] } }] }"
      :popper-class="enginePopperClass"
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
@use '@newtab/styles/mixins/acrylic.scss' as acrylic;

.se-switcher__dialog {
  --se-item-background: var(--el-bg-color);
  --se-item-hover-background: var(--el-fill-color-dark);
  --se-item-active-background: var(--el-color-primary);
  --se-item-active-color: var(--le-on-primary, var(--el-color-white));
  --se-icon-background: var(--el-fill-color-blank);
  --se-icon-active-background: var(--se-icon-background);
  --se-active-url-color: color-mix(in oklch, var(--se-item-active-color), transparent 22%);
}

html.dark .se-switcher__dialog {
  --se-item-active-background: var(--el-color-primary-light-3);
  --se-icon-background: var(--le-text-color-primary-opacity-65);
  --se-icon-active-background: var(--el-text-color-primary);
  --se-active-url-color: var(--el-text-color-secondary);
}

html.dark.monet .se-switcher__dialog {
  --se-item-active-background: var(--el-color-primary);
  --se-active-url-color: color-mix(in oklch, var(--se-item-active-color), transparent 22%);
}

html.colorful .se-switcher__dialog {
  --se-item-background: var(--el-color-primary-light-8);
  --se-item-hover-background: var(--el-color-primary-light-7);
}

.se-switcher-divider {
  display: flex;
  align-items: center;
  margin: 24px 0;
  font-size: var(--el-font-size-extra-small);
  color: var(--el-text-color-placeholder);

  &::before,
  &::after {
    flex: 1;
    min-width: 0; /* 允许缩小到 0，避免被文本撑开 */
    height: 0.5px; /* 粗细 */
    content: '';
    background: currentColor;
  }

  &::before {
    margin-right: 0.75em;
  }

  &::after {
    margin-left: 0.75em;
  }
}

.se-switcher-restore {
  display: flex;
  justify-content: center;
  margin-top: 10px;
}

.se-switcher-restore + .se-switcher-divider {
  margin-top: 14px;
}

.se-switcher-restore__btn {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  justify-content: center;
  height: 28px;
  padding: 0 12px;
  font-family: inherit;
  font-size: var(--el-font-size-extra-small);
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

.se-switcher-restore__icon {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
}

.se-switcher-container {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;

  @media (width <= 480px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.se-switcher-item {
  display: flex;
  align-items: center;
  height: 65px;
  padding: 16px 18px;
  touch-action: manipulation;
  cursor: pointer;
  background-color: var(--se-item-background);
  border-radius: var(--le-radius-surface);

  @media (width <= 480px) {
    height: 56px;
    padding: 12px 14px;
  }

  &:hover {
    background-color: var(--se-item-hover-background);
  }

  &.is-active {
    color: var(--se-item-active-color);
    background-color: var(--se-item-active-background);
  }

  &--add {
    color: var(--el-text-color-secondary);
  }

  &__icon {
    display: flex;
    flex-grow: 0;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    margin-right: 8px;
    overflow: hidden;
    background-color: var(--se-icon-background);
    border-radius: 50%;

    img {
      width: 16px;
      height: 16px;
      object-fit: cover;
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
      border-radius: 50%;

      html.monet & {
        font-size: calc(14px * var(--auto-text-scale, 1));
        color: var(--le-monet-icon-fg, var(--le-monet-icon-fg-fallback));
        background-color: var(--le-monet-icon-bg, var(--le-monet-icon-bg-fallback));
      }
    }

    .se-switcher-item:hover &,
    .se-switcher-item.is-active & {
      background-color: var(--se-icon-active-background);
    }
  }

  &__content {
    flex-grow: 1;
    min-width: 0;
  }

  &__label {
    font-weight: 600;
  }

  &__url {
    margin-top: 1px;
    vertical-align: text-bottom;
    color: var(--el-text-color-secondary);
  }

  &.is-active &__url {
    color: var(--se-active-url-color);
  }

  &__checked {
    display: none;
    flex-grow: 0;
    margin-left: 12px;

    .is-active & {
      display: block;
    }
  }
}

.se-switcher-item__menu-popper.el-dropdown__popper.el-popper {
  --le-radius-popper: var(--le-radius-surface);
  --le-menu-padding: 4px;
  --el-popper-border-radius: var(--le-radius-popper);

  border-radius: var(--le-radius-popper);

  &.se-switcher-item__menu-popper--opacity.se-switcher-item__menu-popper--blur {
    // 只有模糊时才有透明度效果，否则会影响可读性
    background-color: var(--le-bg-color-overlay-dialog-menu);
  }

  &.se-switcher-item__menu-popper--blur {
    @include acrylic.acrylic;
  }

  .el-dropdown-menu {
    padding: var(--le-menu-padding);
    background-color: initial;
  }

  .el-dropdown-menu__item {
    padding: 3px 30px 2px 10px;
    font-size: var(--el-font-size-extra-small);
    border-radius: var(--le-radius-menu-item);
  }
}
</style>
