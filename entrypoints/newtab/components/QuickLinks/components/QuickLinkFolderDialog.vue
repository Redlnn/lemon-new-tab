<script setup lang="ts">
import '../folderPopover.scss'
import { useTranslation } from 'i18next-vue'
import Delete16Regular from '~icons/fluent/delete-16-regular'
import Edit16Regular from '~icons/fluent/edit-16-regular'

import { useImeAwareDialog } from '@newtab/composables/useImeAwareDialog'
import { isBrowserInternalLinkClickHandled } from '@newtab/shared/linkNavigation'

import FolderPanelHeader from './FolderPanelHeader.vue'
import QuickLinkGroupName from './QuickLinkGroupName.vue'

const titleRef = useTemplateRef<InstanceType<typeof QuickLinkGroupName>>('titleRef')
const props = defineProps<{
  anchorId: string
  name?: string
  editOnOpen?: boolean
  editable?: boolean
  add?: boolean
  empty?: boolean
  popperClass: string
}>()
const emit = defineEmits<{ close: []; add: []; rename: [name: string]; delete: [] }>()
const { t } = useTranslation()
const { isComposing } = useImeAwareDialog()
const visible = ref(false)
const anchor = shallowRef<HTMLElement>()
const origin = ref({ x: 0, y: 0 })

function measureOrigin() {
  const icon = anchor.value?.querySelector('.folder-preview') ?? anchor.value
  const bounds = icon?.getBoundingClientRect()
  if (bounds) {
    origin.value = {
      x: bounds.left + bounds.width / 2,
      y: bounds.top + bounds.height / 2,
    }
  }
}

watch(
  () => props.anchorId,
  async (id, _, onCleanup) => {
    if (!id) return
    let cancelled = false
    onCleanup(() => {
      cancelled = true
    })
    await nextTick()
    if (cancelled) return
    anchor.value = document.getElementById(id) ?? undefined
    measureOrigin()
    visible.value = true
  },
  { immediate: true },
)

watch(visible, (open, _, onCleanup) => {
  if (!open) return
  window.addEventListener('resize', measureOrigin)
  onCleanup(() => window.removeEventListener('resize', measureOrigin))
})

function closed() {
  emit('close')
  if (!document.querySelector('.link-form-dialog')?.checkVisibility()) {
    anchor.value?.focus({ preventScroll: true })
  }
}

function openLink(event: MouseEvent) {
  if (
    (!event.defaultPrevented || isBrowserInternalLinkClickHandled(event)) &&
    event.target instanceof Element &&
    event.target.closest('a[href]')
  ) {
    visible.value = false
  }
}

function addLink() {
  visible.value = false
  emit('add')
}
</script>

<template>
  <el-dialog
    v-model="visible"
    :close-on-press-escape="!isComposing"
    append-to-body
    :show-close="false"
    :title="name"
    :class="[popperClass, 'quick-folder-layer dock-folder-popper']"
    width="min(360px, calc(100vw - 24px))"
    header-class="quick-folder-layer__header"
    modal-class="quick-folder-scrim"
    :transition="{ name: 'folder-expand', appear: true }"
    :style="{ '--folder-x': origin.x + 'px', '--folder-y': origin.y + 'px' }"
    @close="measureOrigin"
    @opened="editOnOpen && titleRef?.beginEdit()"
    @closed="closed"
  >
    <template #header>
      <folder-panel-header :name="name" :add="add" @add="addLink">
        <template v-if="editable" #title>
          <quick-link-group-name
            ref="titleRef"
            :name="name ?? ''"
            editable
            plain
            @rename="emit('rename', $event)"
          />
        </template>
        <el-button
          v-if="editable"
          text
          circle
          :icon="Edit16Regular"
          :aria-label="t('common.edit')"
          @click="titleRef?.beginEdit()"
        />
        <el-button
          v-if="editable"
          text
          circle
          :icon="Delete16Regular"
          :aria-label="t('quickLinks.remove')"
          @click="emit('delete')"
        />
      </folder-panel-header>
    </template>
    <div class="quick-folder-layer__panel" @click="openLink">
      <p v-if="empty" class="dock-folder-panel__empty">{{ t('quickLinks.folders.empty') }}</p>
      <el-scrollbar v-else max-height="min(286px, 50dvh)"><slot /></el-scrollbar>
    </div>
  </el-dialog>
</template>

<style>
.quick-folder-layer.dock-folder-popper {
  --panel-x: clamp(calc(12px - var(--folder-x)), -50%, calc(100vw - var(--folder-x) - 100% - 12px));
  --panel-y: clamp(
    calc(12px - var(--folder-y)),
    -50%,
    calc(100dvh - var(--folder-y) - 100% - 12px)
  );

  position: absolute;
  top: var(--folder-y);
  left: var(--folder-x);
  padding: 16px;
  margin: 0;
  border-radius: var(--le-radius-base);
  translate: var(--panel-x) var(--panel-y);
}

.quick-folder-layer .quick-folder-layer__header {
  padding: 0;
}

.quick-folder-layer :is(.launchpad-group, .quick-links__scroll-grid, .launchpad-grid) {
  width: 100%;
  min-height: 0;
  padding: 0;
  margin: 0;
}

.quick-folder-layer .quick-link-virtual-grid {
  gap: 8px;
}

.quick-folder-scrim {
  background: transparent;
}

.folder-expand-enter-active,
.folder-expand-leave-active {
  /* An opacity transition here isolates the panel from its backdrop until the last frame. */
  transition: background-color 190ms ease;
}

.folder-expand-enter-active .quick-folder-layer,
.folder-expand-leave-active .quick-folder-layer {
  transition:
    transform 190ms cubic-bezier(0.2, 0.75, 0.25, 1),
    opacity 150ms ease,
    backdrop-filter 190ms ease-out;
}

.folder-expand-enter-from,
.folder-expand-leave-to {
  background-color: transparent;
}

.folder-expand-enter-from .quick-folder-layer,
.folder-expand-leave-to .quick-folder-layer {
  opacity: 0;
  transform: translate(calc(-50% - var(--panel-x)), calc(-50% - var(--panel-y))) scale(0.16);
}

.folder-expand-enter-from .quick-folder-layer.dock-tooltip--blur,
.folder-expand-leave-to .quick-folder-layer.dock-tooltip--blur {
  backdrop-filter: blur(0) saturate(1) brightness(1);
}

html.reduced-motion .folder-expand-enter-active,
html.reduced-motion .folder-expand-leave-active,
html.reduced-motion .folder-expand-enter-active .quick-folder-layer,
html.reduced-motion .folder-expand-leave-active .quick-folder-layer {
  transition: none;
}
</style>
