<script setup lang="ts">
import type { DropdownInstance } from 'element-plus'
import { useTranslation } from 'i18next-vue'
import ChevronDown20Filled from '~icons/fluent/chevron-down-20-filled'
import ChevronLeft from '~icons/fluent/chevron-left-20-filled'
import ChevronRight from '~icons/fluent/chevron-right-20-filled'
import ChevronUp20Filled from '~icons/fluent/chevron-up-20-filled'
import Delete16Regular from '~icons/fluent/delete-16-regular'
import Edit16Regular from '~icons/fluent/edit-16-regular'
import AddRound from '~icons/ic/round-add'

import { DEFAULT_QUICK_LINK_GROUP_ID, type QuickLinkGroup } from '@/shared/quickLinks'
import { useSettingsStore } from '@/shared/settings'

import { useDismissOnOutsideContextMenu } from '@newtab/composables/useVirtualContextMenu'

const props = defineProps<{
  groups: readonly QuickLinkGroup[]
  surface?: 'dock' | 'launchpad'
  showSortActions?: boolean
  popperClass?: string
}>()
const emit = defineEmits<{
  batch: []
  create: []
  rename: [group: QuickLinkGroup]
  delete: [group: QuickLinkGroup]
  move: [group: QuickLinkGroup, direction: -1 | 1]
  'visible-change': [visible: boolean]
}>()
const settings = useSettingsStore()
const { t } = useTranslation('newtab')
const dropdownRef = useTemplateRef<DropdownInstance>('dropdownRef')
const menuOpen = ref(false)
const group = ref<QuickLinkGroup | null>(null)
const position = ref(DOMRect.fromRect())
const triggerRef = ref({ getBoundingClientRect: () => position.value })
const groupIndex = computed(() => props.groups.findIndex((item) => item.id === group.value?.id))

function open(event: MouseEvent | PointerEvent, target: QuickLinkGroup) {
  group.value = target
  position.value = DOMRect.fromRect({ x: event.clientX, y: event.clientY })
  dropdownRef.value?.handleOpen()
}

function close() {
  dropdownRef.value?.handleClose()
}

function handleVisibleChange(visible: boolean) {
  menuOpen.value = visible
  emit('visible-change', visible)
}

useDismissOnOutsideContextMenu(menuOpen, close)

defineExpose({ open, close })
</script>

<template>
  <el-dropdown
    ref="dropdownRef"
    :virtual-ref="triggerRef"
    virtual-triggering
    trigger="contextmenu"
    :show-arrow="false"
    placement="bottom-start"
    :popper-class="popperClass"
    :popper-options="{ modifiers: [{ name: 'offset', options: { offset: [0, 0] } }] }"
    @visible-change="handleVisibleChange"
  >
    <template #dropdown>
      <el-dropdown-menu class="quick-links__group-menu noselect">
        <template v-if="group">
          <el-dropdown-item v-if="!surface" :icon="AddRound" @click="emit('create')">
            {{
              settings.quickLinks.folderView
                ? t('quickLinks.groups.addFolder')
                : t('a11y.addQuickLinksGroup')
            }}
          </el-dropdown-item>
          <el-dropdown-item
            v-if="!surface && !settings.quickLinks.folderView"
            :icon="Edit16Regular"
            @click="emit('rename', group)"
          >
            {{ t('quickLinks.groups.rename') }}
          </el-dropdown-item>
          <el-dropdown-item
            v-if="group.id !== DEFAULT_QUICK_LINK_GROUP_ID"
            :icon="Delete16Regular"
            @click="emit('delete', group)"
          >
            {{ t('quickLinks.remove') }}
          </el-dropdown-item>
          <el-dropdown-item
            v-if="surface !== 'dock' && (surface || settings.quickLinks.folderView)"
            :icon="Edit16Regular"
            @click="emit('batch')"
          >
            {{ t('quickLinks.batchEdit') }}
          </el-dropdown-item>
          <template v-if="surface === 'dock' && groups.length > 2">
            <el-dropdown-item
              v-if="groupIndex > 0"
              :icon="ChevronLeft"
              @click="emit('move', group, -1)"
            >
              {{ t('quickLinks.moveLeft') }}
            </el-dropdown-item>
            <el-dropdown-item
              v-if="groupIndex < groups.length - 1"
              :icon="ChevronRight"
              @click="emit('move', group, 1)"
            >
              {{ t('quickLinks.moveRight') }}
            </el-dropdown-item>
          </template>
          <template v-if="showSortActions">
            <el-dropdown-item
              v-if="groupIndex > 0"
              :icon="ChevronUp20Filled"
              divided
              @click="emit('move', group, -1)"
            >
              {{ t('quickLinks.groups.moveUp') }}
            </el-dropdown-item>
            <el-dropdown-item
              v-if="groupIndex >= 0 && groupIndex < groups.length - 1"
              :icon="ChevronDown20Filled"
              :divided="groupIndex <= 0"
              @click="emit('move', group, 1)"
            >
              {{ t('quickLinks.groups.moveDown') }}
            </el-dropdown-item>
          </template>
        </template>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>
