<script setup lang="ts">
import { useImeAwareDialog } from '@newtab/composables/useImeAwareDialog'

const props = withDefaults(
  defineProps<{
    title?: string
    width?: string | number
    dialogClass?: string
    appendToBody?: boolean
    destroyOnClose?: boolean
    showClose?: boolean
    closeOnClickModal?: boolean
    closeOnPressEscape?: boolean
  }>(),
  {
    width: 'min(400px, 92vw)',
    appendToBody: true,
    destroyOnClose: false,
    showClose: true,
    closeOnClickModal: true,
    closeOnPressEscape: true,
  },
)

const model = defineModel<boolean>({ required: true })
const emit = defineEmits<{
  open: []
  close: []
  closed: []
}>()

const { isComposing } = useImeAwareDialog()
</script>

<template>
  <el-dialog
    v-model="model"
    :title="props.title"
    :width="props.width"
    class="compact-dialog noselect"
    :class="props.dialogClass"
    :append-to-body="props.appendToBody"
    :destroy-on-close="props.destroyOnClose"
    :show-close="props.showClose"
    :close-on-click-modal="props.closeOnClickModal"
    :close-on-press-escape="props.closeOnPressEscape && !isComposing"
    @open="emit('open')"
    @close="emit('close')"
    @closed="emit('closed')"
  >
    <slot />
    <template v-if="$slots.footer" #footer>
      <slot name="footer" />
    </template>
  </el-dialog>
</template>

<style lang="scss">
.compact-dialog.el-dialog {
  --compact-dialog-background: var(--el-dialog-bg-color);

  padding: 25px;
  background-color: var(--le-dialog-background, var(--compact-dialog-background));
}

html.colorful .compact-dialog.el-dialog {
  --compact-dialog-background: var(--le-colorful-surface);
}

html.monet .compact-dialog.el-dialog {
  --compact-dialog-background: var(--md-surface-container);
}
</style>
