<script setup lang="ts">
import type { ScrollbarInstance } from 'element-plus'

import {
  isSettingsPageDisabled,
  SETTINGS_PAGES,
  type SettingsRoute,
} from '../composables/SettingsAsyncViews'
import {
  isResettableSettingsPage,
  type ResettableSettingsPage,
} from '../composables/useSettingsPageReset'

import SettingsPageResetFooter from './SettingsPageResetFooter.vue'

interface Props {
  currentRoute: SettingsRoute
  title: string
  disableTransition?: boolean
}

const props = defineProps<Props>()

const activeView = computed(() =>
  props.currentRoute === 'menu' || isSettingsPageDisabled(props.currentRoute)
    ? null
    : SETTINGS_PAGES[props.currentRoute].view,
)
const resettablePage = computed<ResettableSettingsPage | null>(() =>
  activeView.value && isResettableSettingsPage(props.currentRoute) ? props.currentRoute : null,
)
const isTransitioning = ref(false)
const scrollbarRef = useTemplateRef<ScrollbarInstance>('scrollbar')

watch(
  () => props.disableTransition,
  (disabled) => {
    if (disabled) isTransitioning.value = false
  },
)

function handleBeforeLeave() {
  if (!props.disableTransition) isTransitioning.value = true
}

function handleEnter() {
  isTransitioning.value = false
}

defineExpose({
  getScrollTop: () => scrollbarRef.value?.wrapRef?.scrollTop ?? 0,
  setScrollTop: (top: number) => scrollbarRef.value?.setScrollTop(top),
})
</script>

<template>
  <el-main class="settings-main noselect" :aria-label="title">
    <el-scrollbar ref="scrollbar" class="settings-content">
      <Transition
        :name="disableTransition ? undefined : 'settings-fade'"
        mode="out-in"
        @before-leave="handleBeforeLeave"
        @enter="handleEnter"
      >
        <KeepAlive>
          <component v-if="activeView" :is="activeView" :key="currentRoute" />
        </KeepAlive>
      </Transition>
      <SettingsPageResetFooter
        v-if="resettablePage"
        v-show="!isTransitioning"
        :page="resettablePage"
      />
    </el-scrollbar>
  </el-main>
</template>
