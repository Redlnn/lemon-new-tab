<script setup lang="ts">
import { OnLongPress } from '@vueuse/components'
import type { Component } from 'vue'

import Pin12Regular from '~icons/fluent/pin-12-regular'

import { resolveBuiltInAppId, type BuiltInAppId } from '@/shared/builtinApps'
import { getFaviconDisplay } from '@/shared/media'
import { useSettingsStore } from '@/shared/settings'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import { isTouchEvent } from '@newtab/shared/touch'
import { isValidUrl } from '@newtab/shared/utils'

import BatchRemoveButton from './BatchRemoveButton.vue'
import type { QuickLinkItemPresentation } from './quickLinkItemPresentation'

const props = defineProps<{
  url: string
  title: string
  pined?: boolean
  favicon?: string
  icon?: Component
  appId?: BuiltInAppId
  presentation: QuickLinkItemPresentation
  onContextMenu?: (event: MouseEvent | PointerEvent) => void
  editing?: boolean
  onEdit?: (e: MouseEvent) => void
  onRemove?: () => void
  keyboardDrag?: boolean
}>()

const dialogs = useAppDialogs()
const settings = useSettingsStore()
// 用户保存的图标不参与解析，移除后才恢复对链接 favicon 的获取。
const faviconDisplay = getFaviconDisplay(
  computed(() => (props.favicon || props.icon ? null : props.url)),
  computed(() => !settings.quickLinks.fallbackToTitleInitial),
)
const iconUrl = computed(() => props.favicon || faviconDisplay.value.src)
const iconPending = computed(
  () => !props.favicon && !props.icon && faviconDisplay.value.state === 'pending',
)
const titleInitial = computed(() => {
  const title = props.title.trim()
  return title ? String.fromCodePoint(title.codePointAt(0)!) : ''
})
const showTitleInitialFallback = computed(
  () =>
    settings.quickLinks.fallbackToTitleInitial &&
    !props.favicon &&
    !props.icon &&
    faviconDisplay.value.state === 'fallback' &&
    Boolean(titleInitial.value),
)
const safeUrl = computed(() => (isValidUrl(props.url) ? props.url : '#'))
const appId = computed(() => resolveBuiltInAppId(props))

function openLink(event: MouseEvent) {
  if (props.editing) {
    event.preventDefault()
    props.onEdit?.(event)
    return
  }
  if (!appId.value) return
  event.preventDefault()
  dialogs.open(appId.value)
}

function openFocusedLink(event: KeyboardEvent) {
  if (event.code === 'Space' && props.keyboardDrag) return
  event.preventDefault()
  const link = (event.currentTarget as HTMLElement | null)?.querySelector('a')
  link?.click()
}
</script>

<template>
  <div
    role="link"
    class="quick-links__item noselect"
    :class="{ pined, 'quick-batch-item': editing }"
    :aria-label="title"
    :title="title"
    @keydown.enter.prevent="openFocusedLink"
    @keydown.space="openFocusedLink"
    @dragstart.prevent
  >
    <batch-remove-button v-if="editing" :title="title" @remove="onRemove?.()" />
    <a
      v-if="pined"
      class="quick-links__item-link"
      draggable="false"
      tabindex="-1"
      :href="safeUrl"
      :target="presentation.linkTarget"
      :rel="presentation.linkRel"
      :aria-label="title"
      @contextmenu.stop.prevent="onContextMenu"
      @click="openLink"
    >
      <div class="quick-links__icon-container" :style="{ marginBottom: presentation.iconTitleGap }">
        <div
          v-if="pined && presentation.showPinnedIcon"
          class="quick-links__pin-icon"
          :class="presentation.pinIconClass"
        >
          <el-icon size="11">
            <pin12-regular />
          </el-icon>
        </div>
        <div
          class="quick-links__icon"
          :class="[presentation.iconClass, { border: presentation.iconBorder }]"
        >
          <span v-if="icon" class="span">
            <component :is="icon" aria-hidden="true" />
          </span>
          <span
            v-else
            class="span"
            :class="{
              'span--pending': iconPending,
              'span--title-initial': showTitleInitialFallback,
            }"
            :style="{
              backgroundImage: !showTitleInitialFallback && iconUrl ? `url(${iconUrl})` : undefined,
            }"
            >{{ showTitleInitialFallback ? titleInitial : '' }}</span
          >
        </div>
      </div>
      <el-text
        :data-content="title"
        v-if="presentation.showTitle"
        class="quick-links__title"
        :style="{ width: presentation.titleWidth }"
        truncated
      >
        {{ title }}
      </el-text>
    </a>
    <OnLongPress
      v-else
      as="a"
      class="quick-links__item-link"
      draggable="false"
      tabindex="-1"
      :href="safeUrl"
      :target="presentation.linkTarget"
      :rel="presentation.linkRel"
      :aria-label="title"
      @contextmenu.stop.prevent="onContextMenu"
      @click="openLink"
      @trigger="
        (e: PointerEvent) => {
          if (isTouchEvent(e)) onContextMenu?.(e)
        }
      "
    >
      <div class="quick-links__icon-container" :style="{ marginBottom: presentation.iconTitleGap }">
        <div
          v-if="pined && presentation.showPinnedIcon"
          class="quick-links__pin-icon"
          :class="presentation.pinIconClass"
        >
          <el-icon size="11">
            <pin12-regular />
          </el-icon>
        </div>
        <div
          class="quick-links__icon"
          :class="[presentation.iconClass, { border: presentation.iconBorder }]"
        >
          <span v-if="icon" class="span">
            <component :is="icon" aria-hidden="true" />
          </span>
          <span
            v-else
            class="span"
            :class="{
              'span--pending': iconPending,
              'span--title-initial': showTitleInitialFallback,
            }"
            :style="{
              backgroundImage: !showTitleInitialFallback && iconUrl ? `url(${iconUrl})` : undefined,
            }"
            >{{ showTitleInitialFallback ? titleInitial : '' }}</span
          >
        </div>
      </div>
      <el-text
        :data-content="title"
        v-if="presentation.showTitle"
        class="quick-links__title"
        :style="{ width: presentation.titleWidth }"
        truncated
      >
        {{ title }}
      </el-text>
    </OnLongPress>
  </div>
</template>
