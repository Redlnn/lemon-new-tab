<script setup lang="ts">
import { defineTrackedAsyncComponent } from '@newtab/shared/asyncProgress'

const QuickLinkFolderDialog = defineTrackedAsyncComponent(
  () => import('./QuickLinkFolderDialog.vue'),
)

const props = defineProps<{
  anchorId?: string
  name?: string
  editOnOpen?: boolean
  editable?: boolean
  add?: boolean
  empty?: boolean
  popperClass: string
}>()
const emit = defineEmits<{ close: []; add: []; rename: [name: string]; delete: [] }>()
</script>

<template>
  <slot v-if="!anchorId" />
  <QuickLinkFolderDialog
    v-else
    :anchor-id="anchorId"
    :name="props.name"
    :edit-on-open="props.editOnOpen"
    :editable="props.editable"
    :add="props.add"
    :empty="props.empty"
    :popper-class="props.popperClass"
    @close="emit('close')"
    @add="emit('add')"
    @rename="emit('rename', $event)"
    @delete="emit('delete')"
  >
    <slot />
  </QuickLinkFolderDialog>
</template>
