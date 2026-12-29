<script setup lang="ts">
import { OnLongPress } from '@vueuse/components'

import Pin12Regular from '~icons/fluent/pin-12-regular'

import { autoTextIconCssVars } from '@/shared/media'
import { isValidUrl } from '@/shared/url'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import { useDragClickGuard } from '@newtab/composables/useDragClickGuard'
import { tryHandleBrowserInternalLinkClick } from '@newtab/shared/linkNavigation'
import { isTouchEvent } from '@newtab/shared/touch'

import type { QuickLinkItemPresentation } from '../composables/quickLinkDisplayItems'
import type { QuickLinkViewItem } from '../composables/quickLinksViewModel'
import { useQuickLinkFavicon } from '../composables/useQuickLinkFavicon'
import { handleQuickLinkAuxClick, tryOpenBuiltInApp } from '../utils/quickLink'

import BatchRemoveButton from './BatchRemoveButton.vue'

const props = defineProps<{
  item: QuickLinkViewItem
  presentation: QuickLinkItemPresentation
  editing?: boolean
  keyboardDrag?: boolean
}>()

const emit = defineEmits<{
  menu: [event: MouseEvent | PointerEvent, item: QuickLinkViewItem]
  edit: [event: MouseEvent, id?: string]
  remove: [id: string]
}>()
const dialogs = useAppDialogs()
const { src, pending, autoTextIcon, isShapedTextIcon } = useQuickLinkFavicon(() => props.item)
const autoTextStyle = computed(() => autoTextIconCssVars(autoTextIcon.value))
const safeUrl = computed(() => (isValidUrl(props.item.url) ? props.item.url : '#'))

const { handleClickCapture, suppressUntilPointerUp, isSuppressed } = useDragClickGuard()

const longPressProps = {
  as: 'a',
  onTrigger(event: PointerEvent) {
    if (isTouchEvent(event)) {
      suppressUntilPointerUp()
      emit('menu', event, props.item)
    }
  },
}

function handleContextMenu(event: MouseEvent) {
  if (isSuppressed()) return
  emit('menu', event, props.item)
}

function openLink(event: MouseEvent) {
  if (props.editing) {
    event.preventDefault()
    emit('edit', event, props.item.id)
    return
  }
  if (tryOpenBuiltInApp(event, props.item, dialogs.open)) return
  tryHandleBrowserInternalLinkClick(event, props.item.url, {
    openInNewTab: props.presentation.linkTarget === '_blank',
  })
}

function handleAuxClick(event: MouseEvent) {
  handleQuickLinkAuxClick(event, props.item, {
    disabled: props.editing || isSuppressed(),
    openInNewTab: props.presentation.linkTarget === '_blank',
  })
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
    :class="{ 'quick-batch-item': editing }"
    :aria-label="item.title"
    :title="item.title"
    @keydown.enter.prevent="openFocusedLink"
    @keydown.space="openFocusedLink"
    @dragstart.prevent
  >
    <batch-remove-button
      v-if="editing"
      :title="item.title"
      @remove="item.id && emit('remove', item.id)"
    />
    <component
      :is="item.isPinned ? 'a' : OnLongPress"
      v-bind="item.isPinned ? undefined : longPressProps"
      class="quick-links__item-link"
      draggable="false"
      tabindex="-1"
      :href="safeUrl"
      :target="presentation.linkTarget"
      :rel="presentation.linkRel"
      :aria-label="item.title"
      @click.capture="handleClickCapture"
      @contextmenu.stop.prevent="handleContextMenu"
      @click="openLink"
      @auxclick="handleAuxClick"
    >
      <div class="quick-links__icon-container" :style="{ marginBottom: presentation.iconTitleGap }">
        <div
          v-if="item.isPinned && presentation.showPinnedIcon"
          class="quick-links__pin-icon"
          :class="presentation.pinIconClass"
        >
          <el-icon size="11">
            <pin12-regular />
          </el-icon>
        </div>
        <div
          class="quick-links__icon"
          :class="[
            presentation.iconClass,
            {
              border: presentation.iconBorder,
              'quick-links__icon--auto-monet': Boolean(autoTextIcon),
            },
          ]"
        >
          <span v-if="item.icon" class="span">
            <component :is="item.icon" aria-hidden="true" />
          </span>
          <span v-else-if="autoTextIcon" class="span span--auto-text" :style="autoTextStyle">
            {{ autoTextIcon.text }}
          </span>
          <span
            v-else
            class="span"
            :class="{
              'span--pending': pending,
              'span--text-shaped': isShapedTextIcon,
            }"
            :style="{
              backgroundImage: src ? `url(${src})` : undefined,
            }"
          />
        </div>
      </div>
      <el-text
        v-if="presentation.showTitle"
        class="quick-links__title"
        :style="{ width: presentation.titleWidth }"
        truncated
      >
        {{ item.title }}
      </el-text>
    </component>
  </div>
</template>
