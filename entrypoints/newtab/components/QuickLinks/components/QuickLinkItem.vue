<script setup lang="ts">
import { OnLongPress } from '@vueuse/components'

import Pin12Regular from '~icons/fluent/pin-12-regular'

import { resolveBuiltInAppId } from '@/shared/builtinApps'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import { isTouchEvent } from '@newtab/shared/touch'
import { isValidUrl } from '@newtab/shared/utils'

import type { QuickLinkViewItem } from '../composables/quickLinksViewModel'
import { useQuickLinkFavicon } from '../composables/useQuickLinkFavicon'

import BatchRemoveButton from './BatchRemoveButton.vue'
import type { QuickLinkItemPresentation } from './quickLinkItemPresentation'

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
const { src, pending, fallbackInitial, showTitleInitialFallback } = useQuickLinkFavicon(
  () => props.item,
)
const safeUrl = computed(() => (isValidUrl(props.item.url) ? props.item.url : '#'))
const appId = computed(() => resolveBuiltInAppId(props.item))

const longPressProps = {
  as: 'a',
  onTrigger(event: PointerEvent) {
    if (isTouchEvent(event)) emit('menu', event, props.item)
  },
}

function openLink(event: MouseEvent) {
  if (props.editing) {
    event.preventDefault()
    emit('edit', event, props.item.id)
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
    :class="{ pined: item.isPinned, 'quick-batch-item': editing }"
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
      @contextmenu.stop.prevent="emit('menu', $event, item)"
      @click="openLink"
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
          :class="[presentation.iconClass, { border: presentation.iconBorder }]"
        >
          <span v-if="item.icon" class="span">
            <component :is="item.icon" aria-hidden="true" />
          </span>
          <span
            v-else
            class="span"
            :class="{
              'span--pending': pending,
              'span--title-initial': showTitleInitialFallback,
            }"
            :style="{
              backgroundImage: !showTitleInitialFallback && src ? `url(${src})` : undefined,
            }"
            >{{ showTitleInitialFallback ? fallbackInitial : '' }}</span
          >
        </div>
      </div>
      <el-text
        :data-content="item.title"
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
