<script setup lang="ts">
import type { ScrollbarInstance } from 'element-plus'
import { useTranslation } from 'i18next-vue'
import SearchOutlined from '~icons/ant-design/search-outlined'
import ChevronRightRound from '~icons/ic/round-chevron-right'

import Icon from '@/assets/icon.svg?component'

import { notifyFeatureUnavailable } from '@newtab/shared/featureUnavailable'
import { prefersReducedMotion } from '@newtab/shared/motion'

import {
  getSettingsPageFeature,
  isSettingsPageDisabled,
  SETTINGS_PAGES,
  type SettingsPageKey,
} from '../composables/SettingsAsyncViews'

const { t } = useTranslation('settings')
const scrollbarRef = useTemplateRef<ScrollbarInstance>('scrollbar')
const mobileSearchTriggerRef = useTemplateRef<HTMLButtonElement>('mobileSearchTriggerRef')

defineExpose({
  getScrollTop: () => scrollbarRef.value?.wrapRef?.scrollTop ?? 0,
  setScrollTop: (top: number) => scrollbarRef.value?.setScrollTop(top),
  getMobileSearchTriggerRect: () => mobileSearchTriggerRef.value?.getBoundingClientRect() ?? null,
})

interface Props {
  isMobile?: boolean
  isCollapse?: boolean
  activeKey?: string
  spotlightOpen?: boolean
}

defineProps<Props>()

const emit = defineEmits<{
  select: [key: string]
  openSearch: []
}>()

function notifyDisabledPage(key: SettingsPageKey) {
  const feature = getSettingsPageFeature(key)
  if (feature) notifyFeatureUnavailable(feature)
}

function handleSelect(key: string) {
  if (isSettingsPageDisabled(key as SettingsPageKey)) return
  emit('select', key)
}

function handleMenuItemClick(key: SettingsPageKey) {
  if (isSettingsPageDisabled(key)) {
    notifyDisabledPage(key)
  }
}

function handleKeyActivate(key: SettingsPageKey, event: KeyboardEvent) {
  if (isSettingsPageDisabled(key)) {
    notifyDisabledPage(key)
    return
  }
  ;(event.currentTarget as HTMLElement | null)?.click()
}
</script>

<template>
  <aside class="settings-aside">
    <el-menu
      :default-active="activeKey"
      :collapse="isCollapse"
      :collapse-transition="!isMobile && !prefersReducedMotion"
      class="settings-menu"
      @select="handleSelect"
    >
      <div class="settings-menu__icon">
        <el-icon v-if="!isMobile">
          <Icon />
        </el-icon>
        <span v-else>{{ t('title') }}</span>
      </div>
      <div v-if="isMobile" class="settings-mobile-search">
        <button
          ref="mobileSearchTriggerRef"
          type="button"
          class="settings-search-field settings-search-field--trigger"
          :class="{ 'is-hidden': spotlightOpen }"
          @click="emit('openSearch')"
        >
          <SearchOutlined class="settings-search-field__icon" aria-hidden="true" />
          <span class="settings-search-field__placeholder">
            {{ t('settingsSearch.placeholder') }}
          </span>
        </button>
      </div>
      <el-scrollbar ref="scrollbar" class="settings-menu__scroll">
        <el-menu-item
          v-for="(item, key) in SETTINGS_PAGES"
          :key="key"
          :index="key"
          :disabled="isSettingsPageDisabled(key)"
          class="settings-menu-item noselect"
          tabindex="0"
          :aria-disabled="isSettingsPageDisabled(key) || undefined"
          :aria-current="activeKey === key ? 'page' : undefined"
          @click.capture="handleMenuItemClick(key)"
          @keydown.enter="handleKeyActivate(key, $event)"
          @keydown.space.prevent="handleKeyActivate(key, $event)"
        >
          <el-icon>
            <component :is="item.icon" />
          </el-icon>
          <template #title>
            <span class="menu-title">{{ t(item.titleKey) }}</span>
          </template>
          <!-- 移动端右箭头 -->
          <el-icon v-if="isMobile" class="menu-chevron">
            <component :is="ChevronRightRound" />
          </el-icon>
        </el-menu-item>
      </el-scrollbar>
    </el-menu>
  </aside>
</template>
