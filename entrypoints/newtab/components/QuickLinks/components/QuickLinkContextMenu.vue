<script setup lang="ts">
import type { DropdownInstance } from 'element-plus'
import { useTranslation } from 'i18next-vue'
import ChevronLeft20Filled from '~icons/fluent/chevron-left-20-filled'
import ChevronRight20Filled from '~icons/fluent/chevron-right-20-filled'
import Delete16Regular from '~icons/fluent/delete-16-regular'
import Edit16Regular from '~icons/fluent/edit-16-regular'
import FolderArrowRight16Regular from '~icons/fluent/folder-arrow-right-16-regular'
import Incognito16Regular from '~icons/fluent/incognito-16-regular'
import Pin12Regular from '~icons/fluent/pin-12-regular'
import Star12Regular from '~icons/fluent/star-12-regular'
import BlockRound from '~icons/ic/round-block'
import ContentCopyRound from '~icons/ic/round-content-copy'
import OpenInNewRound from '~icons/ic/round-open-in-new'

import { resolveBuiltInAppId } from '@/shared/builtinApps'
import { useSettingsStore } from '@/shared/settings'

import { useQuickLinkContextMenu } from '../composables/useQuickLinkContextMenu'
import type { CtxQuickLinkItem } from '../composables/useQuickLinkContextMenu'

const props = withDefaults(
  defineProps<{
    refreshFn: () => Promise<void>
    onPin?: (item: CtxQuickLinkItem) => Promise<void> | void
    onMove?: (item: CtxQuickLinkItem) => Promise<void> | void
    onMoveLeft?: (item: CtxQuickLinkItem) => Promise<void> | void
    onMoveRight?: (item: CtxQuickLinkItem) => Promise<void> | void
    canMoveLeft?: (item: CtxQuickLinkItem) => boolean
    canMoveRight?: (item: CtxQuickLinkItem) => boolean
    placement?: 'bottom-start' | 'top-start'
    popperClass?: string
    onCreateGroup?: () => void
    onBatchEdit?: () => void
    showEdit?: boolean
    showMove?: boolean
    showSortActions?: boolean
  }>(),
  {
    placement: 'bottom-start',
    showEdit: false,
    showMove: false,
    showSortActions: false,
  },
)

const emit = defineEmits<{
  (e: 'visible-change', visible: boolean): void
}>()

const { t } = useTranslation()
const settings = useSettingsStore()

const dropdownRef = useTemplateRef<DropdownInstance>('dropdownRef')

const {
  ctxTriggerRef,
  ctxItem,
  setCtxContext,
  ctxOpenInNewTab,
  ctxOpenInNewWindow,
  ctxOpenInIncognitoWindow,
  ctxCopyLink,
  ctxCreateBookmark,
  ctxUnpin,
  ctxPin,
  ctxMove,
  ctxBlockSite,
  ctxEdit,
} = useQuickLinkContextMenu({
  refreshFn: props.refreshFn,
  onPin: (item) => props.onPin?.(item),
  onMove: (item) => props.onMove?.(item),
})
const isBuiltInApp = computed(() => Boolean(ctxItem.value && resolveBuiltInAppId(ctxItem.value)))

function open(
  event: MouseEvent | PointerEvent | TouchEvent,
  item?: Parameters<typeof setCtxContext>[1],
): void {
  setCtxContext(event, item)
  dropdownRef.value?.handleOpen()
}

function close(): void {
  dropdownRef.value?.handleClose()
}

function canMoveCurrentItemLeft() {
  return Boolean(ctxItem.value?.isPinned && props.canMoveLeft?.(ctxItem.value))
}

function canMoveCurrentItemRight() {
  return Boolean(ctxItem.value?.isPinned && props.canMoveRight?.(ctxItem.value))
}

async function ctxMoveLeft() {
  if (!ctxItem.value?.isPinned) return
  await props.onMoveLeft?.(ctxItem.value)
}

async function ctxMoveRight() {
  if (!ctxItem.value?.isPinned) return
  await props.onMoveRight?.(ctxItem.value)
}

defineExpose({ open, close })
</script>

<template>
  <el-dropdown
    ref="dropdownRef"
    :virtual-ref="ctxTriggerRef"
    :show-arrow="false"
    virtual-triggering
    trigger="contextmenu"
    :placement="placement"
    :popper-options="{
      modifiers: [{ name: 'offset', options: { offset: [0, 0] } }],
    }"
    :popper-class="popperClass"
    @visible-change="(v: boolean) => emit('visible-change', v)"
  >
    <template #dropdown>
      <el-dropdown-menu class="noselect">
        <el-dropdown-item
          v-if="onCreateGroup && settings.quickLinks.grouping"
          :icon="FolderArrowRight16Regular"
          @click="onCreateGroup"
          >{{
            settings.quickLinks.folderView
              ? t('quickLinks.groups.addFolder')
              : t('a11y.addQuickLinksGroup')
          }}</el-dropdown-item
        >
        <el-dropdown-item
          v-if="ctxItem && !isBuiltInApp"
          :icon="OpenInNewRound"
          @click="ctxOpenInNewTab"
        >
          <span>{{ t('settings:common.openInNewTab') }}</span>
        </el-dropdown-item>
        <el-dropdown-item
          v-if="ctxItem && !isBuiltInApp"
          :icon="OpenInNewRound"
          @click="ctxOpenInNewWindow"
        >
          <span>{{ t('settings:common.openInNewWindow') }}</span>
        </el-dropdown-item>
        <el-dropdown-item
          v-if="ctxItem && !isBuiltInApp"
          :icon="Incognito16Regular"
          @click="ctxOpenInIncognitoWindow"
        >
          <span>{{ t('settings:common.openInIncognitoWindow') }}</span>
        </el-dropdown-item>
        <el-dropdown-item
          v-if="ctxItem && !isBuiltInApp"
          :icon="ContentCopyRound"
          @click="ctxCopyLink"
        >
          <span>{{ t('settings:common.copyLink') }}</span>
        </el-dropdown-item>
        <el-dropdown-item
          v-if="ctxItem && !isBuiltInApp"
          :icon="Star12Regular"
          @click="ctxCreateBookmark"
        >
          <span>{{ t('quickLinks.bookmark.add') }}</span>
        </el-dropdown-item>

        <el-dropdown-item
          v-if="ctxItem?.isPinned && showEdit && !isBuiltInApp"
          :icon="Edit16Regular"
          divided
          @click="ctxEdit"
        >
          <span>{{ t('common.edit') }}</span>
        </el-dropdown-item>
        <el-dropdown-item v-if="onBatchEdit" :icon="Edit16Regular" @click="onBatchEdit">{{
          t('quickLinks.batchEdit')
        }}</el-dropdown-item>
        <template v-if="ctxItem?.isPinned">
          <el-dropdown-item
            v-if="showMove && settings.quickLinks.grouping && ctxItem?.groupId"
            :icon="FolderArrowRight16Regular"
            :divided="!showEdit"
            @click="ctxMove"
          >
            <span>{{
              t(
                settings.quickLinks.folderView
                  ? 'quickLinks.folders.moveTo'
                  : 'quickLinks.groups.moveTo',
              )
            }}</span>
          </el-dropdown-item>
          <el-dropdown-item
            v-if="showSortActions && canMoveCurrentItemLeft()"
            :icon="ChevronLeft20Filled"
            :divided="!showEdit && !showMove"
            @click="ctxMoveLeft"
          >
            <span>{{ t('quickLinks.moveLeft') }}</span>
          </el-dropdown-item>
          <el-dropdown-item
            v-if="showSortActions && canMoveCurrentItemRight()"
            :icon="ChevronRight20Filled"
            @click="ctxMoveRight"
          >
            <span>{{ t('quickLinks.moveRight') }}</span>
          </el-dropdown-item>
          <el-dropdown-item
            :icon="isBuiltInApp ? BlockRound : Delete16Regular"
            :divided="!showEdit"
            @click="ctxUnpin"
          >
            <span>{{ t(isBuiltInApp ? 'quickLinks.hide' : 'quickLinks.remove') }}</span>
          </el-dropdown-item>
        </template>
        <template v-else-if="ctxItem">
          <el-dropdown-item :icon="Pin12Regular" divided @click="ctxPin">
            <span>
              {{
                settings.quickLinks.grouping ? t('bookmark.addToQuickLinks') : t('quickLinks.pin')
              }}
            </span>
          </el-dropdown-item>
          <el-dropdown-item :icon="BlockRound" @click="ctxBlockSite">
            <span>{{ t('quickLinks.hide') }}</span>
          </el-dropdown-item>
        </template>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>
