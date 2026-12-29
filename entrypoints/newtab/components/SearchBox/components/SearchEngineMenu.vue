<script setup lang="ts">
import { useTimeoutFn } from '@vueuse/core'

import type { TooltipInstance } from 'element-plus'
import { useTranslation } from 'i18next-vue'
import Search from '~icons/fa7-solid/magnifying-glass'

import { autoTextIconCssVars } from '@/shared/media'
import { useSettingsStore } from '@/shared/settings'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import { useFocusState } from '@newtab/composables/useFocus'
import usePerfClasses from '@newtab/composables/usePerfClasses'
import { useCustomSearchEngineStore } from '@newtab/shared/customSearchEngine'
import { useCustomEngineFavicon } from '@newtab/shared/customSearchEngine/useCustomEngineFavicon'
import { prefersReducedMotion } from '@newtab/shared/motion'
import { getVisibleBuiltInSearchEngineKeys, searchEngines } from '@newtab/shared/search'

const { t } = useTranslation()

const props = defineProps<{
  borderRadius: string
}>()

const focusStore = useFocusState()
const settings = useSettingsStore()
const customSearchEngineStore = useCustomSearchEngineStore()
const searchEngineMenu = ref<TooltipInstance>()
const dialogs = useAppDialogs()
const { resolveCustomEngineIcon } = useCustomEngineFavicon()
const visibleBuiltInKeys = computed(() =>
  getVisibleBuiltInSearchEngineKeys(
    settings.search.builtInEngineOrder,
    settings.search.hiddenBuiltInEngines,
  ),
)

const menuSections = computed(() => {
  const builtIn = visibleBuiltInKeys.value.map((key) => ({
    id: key,
    name: t(searchEngines[key].nameKey),
    iconUrl: searchEngines[key].iconUrl as string | null,
    autoTextIcon: null,
    custom: false,
  }))
  const custom = customSearchEngineStore.items.map((engine) => {
    const icon = resolveCustomEngineIcon(engine)
    return {
      id: engine.id,
      name: engine.name,
      iconUrl: icon.src,
      autoTextIcon: icon.autoTextIcon,
      custom: true,
    }
  })
  return [builtIn, custom].filter((items) => items.length > 0)
})

const isBuiltInEngine = computed(() => {
  return settings.search.engine in searchEngines
})

const currentCustomEngine = computed(() => {
  if (isBuiltInEngine.value) {
    return null
  } else {
    return customSearchEngineStore.items.find((engine) => engine.id === settings.search.engine)
  }
})

const currentCustomEngineIcon = computed(() =>
  currentCustomEngine.value ? resolveCustomEngineIcon(currentCustomEngine.value) : null,
)

function hide() {
  searchEngineMenu.value?.hide()
}

function openPreference() {
  hide()
  dialogs.open('searchEngines')
}

const showingToast = ref(false)
const currentEngineName = ref('')
const { start: hideToastLater } = useTimeoutFn(() => (showingToast.value = false), 1000, {
  immediate: false,
})

function showEngineToast() {
  // 获取当前搜索引擎的名字
  if (isBuiltInEngine.value) {
    const engine = searchEngines[settings.search.engine as keyof typeof searchEngines]
    currentEngineName.value = t(engine.nameKey)
  } else {
    currentEngineName.value = currentCustomEngine.value?.name || ''
  }

  // 显示提示
  showingToast.value = true
  hideToastLater()
}

const perf = usePerfClasses(() => settings.perf.searchBar)

const popperPerfClass = perf('search-engine-menu')
const popperStyle = computed(() => ({
  '--search-border-radius': props.borderRadius,
}))

defineExpose({ hide, showEngineToast })
</script>

<template>
  <div :style="{ opacity: focusStore.isFocused || settings.search.showIconAlways ? 1 : 0 }">
    <el-tooltip
      ref="searchEngineMenu"
      trigger="click"
      :disabled="!focusStore.isFocused && !settings.search.showIconAlways"
      :show-arrow="false"
      :popper-class="popperPerfClass"
      :popper-style="popperStyle"
      placement="bottom-start"
      effect="customized"
    >
      <template #content>
        <template v-for="(section, sectionIndex) in menuSections" :key="sectionIndex">
          <el-divider v-if="sectionIndex > 0" />
          <div
            v-for="item in section"
            :key="item.id"
            class="search-engine-menu-item"
            :class="{
              'search-engine-menu-item--active': settings.search.engine === item.id,
            }"
            @click="settings.search.engine = item.id"
          >
            <div style="display: flex; align-items: center">
              <template v-if="item.custom">
                <div
                  v-if="item.iconUrl"
                  class="search-engine-menu-item__icon search-engine-menu-item__icon--custom"
                  :style="{ backgroundImage: `url(${item.iconUrl})` }"
                ></div>
                <span
                  v-else-if="item.autoTextIcon"
                  class="search-engine-menu-item__icon search-engine-menu-item__auto-text"
                  :style="autoTextIconCssVars(item.autoTextIcon)"
                  aria-hidden="true"
                >
                  {{ item.autoTextIcon.text }}
                </span>
                <span
                  v-else
                  class="search-engine-menu-item__icon search-engine-menu-item__icon--custom"
                  aria-hidden="true"
                ></span>
              </template>
              <el-icon v-else class="search-engine-menu-item__icon">
                <img :src="item.iconUrl!" class="search-engine-menu__image" alt="" />
              </el-icon>
              <span>{{ item.name }}</span>
            </div>
            <div
              v-if="item.id === settings.search.engine"
              style="font-size: 11px; color: var(--el-text-color-secondary)"
            >
              {{ t('search.engineMenu.current') }}
            </div>
          </div>
        </template>
        <div
          role="button"
          tabindex="0"
          class="search-engine-menu__tip"
          :aria-label="t('menu.searchEnginePreference')"
          @click.stop="openPreference"
          @contextmenu.prevent.stop="openPreference"
          @keydown.enter.prevent="openPreference"
          @keydown.space.prevent="openPreference"
        >
          <span>{{ t('search.engineMenu.tipPrefix') }}</span>
          <kbd class="search-engine-menu__kbd">Tab</kbd>
          <span>{{ t('search.engineMenu.tipSuffix') }}</span>
        </div>
      </template>
      <el-icon v-if="isBuiltInEngine" class="search-engine-menu__icon">
        <img
          :src="searchEngines[settings.search.engine as keyof typeof searchEngines].iconUrl"
          class="search-engine-menu__image"
          alt=""
        />
      </el-icon>
      <el-icon v-else-if="!currentCustomEngine" class="search-engine-menu__icon">
        <search />
      </el-icon>
      <div v-else class="search-engine-menu__icon search-engine-menu__icon--custom">
        <img v-if="currentCustomEngineIcon?.src" :src="currentCustomEngineIcon.src" alt="" />
        <span
          v-else-if="currentCustomEngineIcon?.autoTextIcon"
          class="search-engine-menu__auto-text"
          :style="autoTextIconCssVars(currentCustomEngineIcon.autoTextIcon)"
          aria-hidden="true"
        >
          {{ currentCustomEngineIcon.autoTextIcon.text }}
        </span>
      </div>
    </el-tooltip>
    <transition name="engine-toast" mode="out-in" :css="!prefersReducedMotion">
      <div v-if="showingToast" :key="currentEngineName" class="search-engine-menu__toast">
        {{ currentEngineName }}
      </div>
    </transition>
  </div>
</template>

<style lang="scss">
@use '@newtab/styles/mixins/acrylic.scss' as acrylic;

.search-engine-menu {
  &__image {
    width: 1em;
    height: 1em;
    object-fit: contain;
  }

  &.is-customized {
    --search-engine-menu-padding: 5px;
    --el-popper-border-radius: var(--search-border-radius, 15px);

    left: -5px !important; // 覆盖 element-plus 的 popper 样式 0px
    min-width: 210px;
    max-width: calc(100vw - 24px);
    max-height: min(360px, calc(100dvh - 100px));
    padding: var(--search-engine-menu-padding);
    overflow-y: auto;
    overscroll-behavior: contain;
    background-color: var(--el-bg-color-overlay);
    transition:
      background-color var(--el-transition-duration-fast) ease,
      opacity var(--el-transition-duration-fast) ease;

    &.search-engine-menu--opacity {
      background-color: var(--le-bg-color-overlay-search-menu);
    }

    &.search-engine-menu--blur {
      @include acrylic.acrylic(var(--le-search-menu-backdrop-blur, 10px));
    }
  }

  &-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 18px;
    overflow: hidden;
    font-size: var(--el-font-size-extra-small);
    color: var(--el-text-color-primary);
    cursor: pointer;
    border-radius: max(
      4px,
      calc(var(--search-border-radius, 15px) - var(--search-engine-menu-padding, 5px))
    );

    &:hover,
    &:focus-visible {
      background: var(--le-bg-color-overlay-search-menu);
    }

    &--active {
      background: var(--le-bg-color-overlay-search-menu-active);
    }

    .search-engine-menu-item__icon {
      margin-right: 10px;
      font-size: var(--el-font-size-small);
      color: var(--el-text-color-regular);

      &.search-engine-menu-item__icon--custom {
        width: 1em;
        height: 1em;
        background-repeat: no-repeat;
        background-position: center;
        background-size: contain;
      }

      &.search-engine-menu-item__auto-text {
        display: inline-flex;
        flex-shrink: 0;
        align-items: center;
        justify-content: center;
        width: 16px;
        height: 16px;
        font-size: calc(12px * var(--auto-text-scale, 1));
        font-weight: 700;
        line-height: 1;
        color: var(--auto-icon-light);
        white-space: nowrap;
        user-select: none;
        border-radius: var(--le-radius-micro);

        html.dark & {
          color: var(--auto-icon-dark);
        }

        html.monet & {
          font-size: calc(10px * var(--auto-text-scale, 1));
          font-weight: 600;
          color: var(--le-monet-icon-fg);
          background-color: var(--le-monet-icon-bg);
        }
      }
    }
  }

  &__tip {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 20px;
    padding: 0 10px;
    margin-top: 5px;
    font-size: 11px;
    color: var(--el-text-color-secondary);
    cursor: pointer;
    transition: color var(--el-transition-duration-fast) ease;

    &:hover,
    &:focus-visible {
      color: var(--el-color-primary);
      outline: none;
    }

    .search-engine-menu__kbd {
      padding: 2px 4px;
      margin: 0 3px;
      font-size: 10px;
      line-height: 1em;
      border: solid 1px currentColor;
      border-radius: 3px;
    }
  }

  .el-divider--horizontal {
    width: calc(100% - 36px);
    margin: 5px 18px;
  }

  &__toast {
    position: absolute;
    top: 50%;
    left: 40px;
    font-size: var(--el-font-size-small);
    color: var(--el-text-color-regular);
    transform: translateY(-50%);
  }
}

.engine-toast-enter-active {
  transition: all 0.1s ease-out;
}

.engine-toast-leave-active {
  transition: all 0.1s ease-in;
}

.engine-toast-enter-from {
  opacity: 0;
  transform: translateY(-10%);
}

.engine-toast-leave-to {
  opacity: 0;
  transform: translateY(-70%);
}

html.reduced-motion {
  .engine-toast-enter-active,
  .engine-toast-leave-active {
    transition: none;
  }
}
</style>
