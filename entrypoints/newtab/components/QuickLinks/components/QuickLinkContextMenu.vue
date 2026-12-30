<script setup lang="ts">
import type { DropdownInstance } from 'element-plus'
import { useTranslation } from 'i18next-vue'
import ChevronLeft20Filled from '~icons/fluent/chevron-left-20-filled'
import ChevronRight20Filled from '~icons/fluent/chevron-right-20-filled'
import Delete16Regular from '~icons/fluent/delete-16-regular'
import Edit16Regular from '~icons/fluent/edit-16-regular'
import FolderArrowRight16Regular from '~icons/fluent/folder-arrow-right-16-regular'
import Info16Regular from '~icons/fluent/info-16-regular'
import Pin12Regular from '~icons/fluent/pin-12-regular'
import Star12Regular from '~icons/fluent/star-12-regular'
import BlockRound from '~icons/ic/round-block'

import { isWidgetBuiltInAppId, resolveBuiltInAppId } from '@/shared/builtinApps'
import { CAP_BOOKMARKS, CAP_TOP_SITES } from '@/shared/platform/capabilities'
import { useSettingsStore } from '@/shared/settings'
import type { WidgetId } from '@/shared/widgets'

import LinkMenuActions from '@newtab/components/LinkMenuActions.vue'
import { useWidgetsStore } from '@newtab/components/Widgets/composables/useWidgetsState'
import { useDismissOnOutsideContextMenu } from '@newtab/composables/useVirtualContextMenu'
import { openLinkUrl } from '@newtab/shared/linkNavigation'

import { useQuickLinkContextMenu } from '../composables/useQuickLinkContextMenu'
import type { CtxQuickLinkItem } from '../composables/useQuickLinkContextMenu'

const props = withDefaults(
  defineProps<{
    refreshFn: () => Promise<void> | void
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
const widgetsStore = useWidgetsStore()

const dropdownRef = useTemplateRef<DropdownInstance>('dropdownRef')
const menuOpen = ref(false)

const {
  ctxTriggerRef,
  ctxItem,
  setCtxContext,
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
const builtInAppId = computed(() => (ctxItem.value ? resolveBuiltInAppId(ctxItem.value) : null))
const isBuiltInApp = computed(() => Boolean(builtInAppId.value))
const builtInWidgetId = computed<WidgetId | null>(() =>
  isWidgetBuiltInAppId(builtInAppId.value) ? builtInAppId.value : null,
)
const isWidgetPinned = computed(() =>
  builtInWidgetId.value ? widgetsStore.layout[builtInWidgetId.value].pinned : false,
)

async function ctxToggleWidgetPin() {
  if (!builtInWidgetId.value) return
  await widgetsStore.init()
  await widgetsStore.setWidgetPinned(builtInWidgetId.value, !isWidgetPinned.value)
}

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

function handleVisibleChange(visible: boolean): void {
  menuOpen.value = visible
  emit('visible-change', visible)
}

useDismissOnOutsideContextMenu(menuOpen, close)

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
    @visible-change="handleVisibleChange"
  >
    <template #dropdown>
      <el-dropdown-menu class="noselect">
        <el-dropdown-item
          v-if="onCreateGroup && settings.quickLinks.grouping"
          :icon="FolderArrowRight16Regular"
          @click="onCreateGroup"
        >
          {{
            settings.quickLinks.folderView
              ? t('quickLinks.groups.addFolder')
              : t('a11y.addQuickLinksGroup')
          }}
        </el-dropdown-item>
        <link-menu-actions
          v-if="ctxItem && !isBuiltInApp"
          :url="ctxItem.url"
          @open-tab="(url) => openLinkUrl(url, '_blank')"
        />
        <el-dropdown-item
          v-if="CAP_BOOKMARKS && ctxItem && !isBuiltInApp"
          :icon="Star12Regular"
          @click="ctxCreateBookmark"
        >
          <span>{{ t('quickLinks.bookmark.add') }}</span>
        </el-dropdown-item>

        <el-dropdown-item v-if="builtInWidgetId" :icon="Pin12Regular" @click="ctxToggleWidgetPin">
          <span>
            {{ t(isWidgetPinned ? 'widgets.common.unpinFromPage' : 'widgets.common.pinToPage') }}
          </span>
        </el-dropdown-item>
        <el-dropdown-item
          v-if="ctxItem?.isPinned && showEdit && !isBuiltInApp"
          :icon="Edit16Regular"
          divided
          @click="ctxEdit"
        >
          <span>{{ t('common.edit') }}</span>
        </el-dropdown-item>
        <el-dropdown-item v-if="onBatchEdit" :icon="Edit16Regular" @click="onBatchEdit">
          {{ t('quickLinks.batchEdit') }}
        </el-dropdown-item>
        <template v-if="ctxItem?.isPinned">
          <el-dropdown-item
            v-if="showMove && settings.quickLinks.grouping && ctxItem?.groupId"
            :icon="FolderArrowRight16Regular"
            :divided="!showEdit"
            @click="ctxMove"
          >
            <span>
              {{
                t(
                  settings.quickLinks.folderView
                    ? 'quickLinks.folders.moveTo'
                    : 'quickLinks.groups.moveTo',
                )
              }}
            </span>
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
        <template v-else-if="CAP_TOP_SITES && ctxItem">
          <el-dropdown-item :icon="Pin12Regular" divided @click="ctxPin">
            <span>
              {{
                settings.quickLinks.grouping
                  ? t('ext:bookmark.addToQuickLinks')
                  : t('quickLinks.pin')
              }}
            </span>
          </el-dropdown-item>
          <el-dropdown-item :icon="BlockRound" @click="ctxBlockSite">
            <span>{{ t('quickLinks.hide') }}</span>
          </el-dropdown-item>
          <li class="context-menu-popper__note" role="presentation">
            <el-icon aria-hidden="true"><info16-regular /></el-icon>
            <span>{{ t('quickLinks.groups.topSites') }}</span>
          </li>
        </template>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>
