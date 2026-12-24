<script setup lang="ts">
import { MilkdownProvider } from '@milkdown/vue'

import MilkdownEditor from './MilkdownEditor.vue'

const content = defineModel<string>('content', { default: '' })
const readonly = defineModel<boolean>('readonly', { default: false })
const editorRef = useTemplateRef<InstanceType<typeof MilkdownEditor>>('editorRef')

defineExpose({
  focus: () => editorRef.value?.focus(),
})
</script>

<template>
  <MilkdownProvider>
    <MilkdownEditor ref="editorRef" v-model:content="content" v-model:readonly="readonly" />
  </MilkdownProvider>
</template>

<style lang="css">
.milkdown {
  --crepe-font-default: var(--el-font-family);
  --crepe-font-title: var(--el-font-family);
  --crepe-color-background: var(--note-paper-background, #fefcf7);
  --crepe-color-on-background: var(--note-paper-text, #594e42);
  --crepe-color-surface: var(--note-paper-surface, #f5f1e6);
  --crepe-color-surface-low: var(--note-paper-code-bg, #f3eee4);
  --crepe-color-on-surface: var(--note-paper-text, #594e42);
  --crepe-color-on-surface-variant: var(--note-paper-muted, #9c8f80);
  --crepe-color-outline: var(--note-paper-muted, #9c8f80);
  --crepe-color-primary: var(--el-color-primary);
  --crepe-color-secondary: var(--note-paper-border, #e9e4d7);
  --crepe-color-on-secondary: var(--note-paper-text, #594e42);
  --crepe-color-hover: color-mix(in oklch, var(--note-paper-text, #594e42) 8%, transparent);
  --crepe-color-selected: color-mix(in oklch, var(--el-color-primary) 18%, transparent);
  --crepe-color-inline-area: var(--note-paper-code-bg, #f3eee4);
  --crepe-color-inline-code: var(--note-paper-code-text, #6b5e4f);
}

.milkdown .milkdown-top-bar {
  min-height: 34px;
}

.milkdown .milkdown-top-bar .top-bar-heading-selector {
  padding: 0;
}

.milkdown .milkdown-top-bar .top-bar-divider {
  height: 14px;
}

.note-content-container > div[data-milkdown-root] {
  height: 100%;
  min-height: 0;
}

.note-content-container .milkdown {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background-color: var(--note-paper-background, #fefcf7);

  .milkdown-top-bar {
    flex-grow: 0;
    flex-shrink: 0;
  }
}

.note-content-container .milkdown .milkdown-top-bar .top-bar-item {
  width: 24px;
  height: 24px;
  padding: 6px;
  margin: 2px;

  svg {
    width: 20px;
    height: 20px;
  }
}

.note-editor-frame {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden auto;
}

.note-editor-canvas {
  --note-frame-top: 16px;
  --note-frame-x: 16px;
  --note-frame-bottom: 56px;
  --note-frame-stroke: 2px;
  --note-frame-gap: 4px;
  --note-frame-radius: var(--le-radius-medium, 12px);
  --note-frame-inner-offset: calc(var(--note-frame-stroke) + var(--note-frame-gap));
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  min-height: 100%;

  &::before,
  &::after {
    position: absolute;
    box-sizing: border-box;
    pointer-events: none;
    content: '';
    border: var(--note-frame-stroke) solid var(--note-paper-border, #e9e4d7);
  }

  &::before {
    inset: var(--note-frame-top) var(--note-frame-x) var(--note-frame-bottom);
    border-radius: var(--note-frame-radius);
  }

  &::after {
    inset: calc(var(--note-frame-top) + var(--note-frame-inner-offset))
      calc(var(--note-frame-x) + var(--note-frame-inner-offset))
      calc(var(--note-frame-bottom) + var(--note-frame-inner-offset));
    border-radius: max(0px, calc(var(--note-frame-radius) - var(--note-frame-inner-offset)));
  }
}

.note-content-container .milkdown .editor {
  position: relative;
  flex: 1 0 auto;
  width: 100%;
  min-width: 0;
  padding: 46px 44px 104px;
  overflow-x: hidden;
  color: var(--note-paper-text, #594e42);
}

.note-editor-frame .ProseMirror a {
  color: var(--note-paper-link, #ac9070);
}

.note-editor-frame .ProseMirror blockquote {
  color: var(--note-paper-blockquote, #a69483);

  &::before {
    top: -4px;
    bottom: auto;
    left: 2px;
    width: auto;
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 32px;
    line-height: 1;
    color: var(--note-paper-blockquote, #a69483);
    content: '“';
    background: none;
    border-radius: 0;
    opacity: 0.55;
  }
}

.note-editor-frame .ProseMirror .milkdown-code-block {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  background: #282c34;
  border: 1px solid var(--note-paper-border, #ebdfd5);

  .tools .language-button {
    margin-bottom: 0;
  }
}

.note-editor-frame .ProseMirror code,
.note-editor-frame .ProseMirror pre {
  padding: 2px 5px;
  vertical-align: middle;
  background-color: var(--note-paper-code-bg, #f3eee4);
  border-radius: 8px;
}

.note-editor-frame .ProseMirror pre {
  padding: 10px 15px;
  overflow-x: auto;
  white-space: pre;
}

.note-editor-footer {
  position: absolute;
  bottom: 20px;
  left: calc(var(--note-frame-x) + var(--note-frame-inner-offset));
  display: flex;
  align-items: center;
  font-size: 14px;
  color: var(--note-paper-footer, #d1cec5);
  user-select: none;

  img {
    height: 18px;
    margin-right: 8px;
  }

  .note-editor-footer__subtitle {
    margin-left: 10px;
    font-size: 11px;
    font-weight: 300;
  }
}

html.dark .note-editor-footer img {
  opacity: 0.65;
}

@media (width <= 599px) {
  .note-content-container .milkdown .milkdown-top-bar {
    padding: 4px 6px;

    .top-bar-inner {
      gap: 2px;
    }

    .top-bar-item {
      padding: 3px;
      margin: 1px;
    }
  }

  .note-editor-canvas {
    --note-frame-top: 10px;
    --note-frame-x: 10px;
    --note-frame-bottom: 44px;
    --note-frame-gap: 3px;
    --note-frame-radius: var(--le-radius-inner, 10px);
  }

  .note-content-container .milkdown .editor {
    padding: 32px 24px 76px;
  }

  .note-editor-footer {
    right: calc(var(--note-frame-x) + var(--note-frame-inner-offset));
    bottom: 14px;
    left: calc(var(--note-frame-x) + var(--note-frame-inner-offset));
    font-size: 12px;

    img {
      height: 16px;
      margin-right: 6px;
    }

    .note-editor-footer__subtitle {
      margin-left: 8px;
      font-size: 10px;
    }
  }
}
</style>
