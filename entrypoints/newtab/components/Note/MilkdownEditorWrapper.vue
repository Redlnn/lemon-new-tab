<script setup lang="ts">
import { MilkdownProvider } from '@milkdown/vue'

import MilkdownEditor from './MilkdownEditor.vue'

const content = defineModel<string>('content', { default: '' })
const props = withDefaults(defineProps<{ readonly?: boolean }>(), { readonly: false })
const editorRef = useTemplateRef<InstanceType<typeof MilkdownEditor>>('editorRef')

defineExpose({
  focus: () => editorRef.value?.focus(),
})
</script>

<template>
  <MilkdownProvider>
    <MilkdownEditor ref="editorRef" v-model:content="content" :readonly="props.readonly" />
  </MilkdownProvider>
</template>

<style lang="css">
.milkdown {
  --crepe-font-default: var(--el-font-family);
  --crepe-font-title: var(--el-font-family);
  --crepe-color-background: var(--note-paper-background, #fefcf7);
  --crepe-color-on-background: var(--note-paper-text, #594e42);
  --crepe-color-surface: var(--note-paper-surface, #f5f1e6);
  --crepe-color-on-surface: var(--note-paper-text, #594e42);
  --crepe-color-outline: var(--note-paper-muted, #9c8f80);
  --crepe-color-primary: var(--el-color-primary);
  --crepe-color-hover: color-mix(in oklab, var(--note-paper-text, #594e42) 8%, transparent);
  --crepe-color-selected: color-mix(in oklab, var(--el-color-primary) 18%, transparent);
  --crepe-color-inline-area: var(--note-paper-code-bg, #f3eee4);
  --crepe-color-inline-code: var(--note-paper-code-text, #6b5e4f);
}

.milkdown .milkdown-top-bar {
  min-height: 34px;
}

.milkdown .milkdown-top-bar .top-bar-heading-selector {
  padding: 0;
}

.milkdown .milkdown-top-bar .top-bar-heading-button .top-bar-heading-label {
  min-width: 36px;
}

.milkdown .milkdown-top-bar .top-bar-divider {
  height: 14px;
  margin: 6px;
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

  &:disabled {
    pointer-events: none;
    cursor: default;
    opacity: 0.35;
  }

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

@media (width <= 639px) {
  .note-content-container .milkdown .milkdown-top-bar {
    flex-wrap: nowrap;
    min-height: 36px;
    padding: 4px 0;
    overflow: visible;

    &::after {
      position: absolute;
      top: 0;
      right: 0;
      bottom: 0;
      z-index: 1;
      width: 24px;
      pointer-events: none;
      content: '';
      background: linear-gradient(to right, transparent, var(--crepe-color-surface));
    }

    .top-bar-inner {
      flex-wrap: nowrap;
      gap: 2px;
      padding: 0 20px 0 6px;
      overflow-x: auto;
      overscroll-behavior-x: contain;
      scrollbar-width: none;

      &::-webkit-scrollbar {
        display: none;
      }
    }

    .top-bar-divider {
      height: 14px;
      margin: 0 4px;
    }

    .top-bar-heading-selector {
      position: static;
    }

    .top-bar-heading-button {
      height: 28px;
      padding: 2px 2px 2px 6px;

      .top-bar-heading-label {
        min-width: auto;
        font-size: 13px;
      }

      .top-bar-chevron {
        width: 18px;
        height: 18px;
      }
    }

    .top-bar-heading-dropdown {
      left: 8px;
      min-width: 132px;
    }

    .top-bar-item {
      width: 28px;
      height: 28px;
      padding: 4px;
      margin: 0;

      svg {
        width: 18px;
        height: 18px;
      }
    }
  }

  .note-editor-canvas {
    --note-frame-top: 8px;
    --note-frame-x: 8px;
    --note-frame-bottom: 40px;
    --note-frame-stroke: 1.5px;
    --note-frame-gap: 3px;
    --note-frame-radius: var(--le-radius-inner, 10px);
  }

  .note-content-container .milkdown .editor {
    padding: 24px 20px 68px;
  }

  .note-editor-footer {
    right: calc(var(--note-frame-x) + var(--note-frame-inner-offset));
    bottom: 12px;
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
