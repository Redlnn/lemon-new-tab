<script setup lang="ts">
import { CrepeBuilder, type CrepeLocale } from '@milkdown/crepe/builder'
import { cursor } from '@milkdown/crepe/feature/cursor'
import { listItem } from '@milkdown/crepe/feature/list-item'
import { placeholder } from '@milkdown/crepe/feature/placeholder'
import { table } from '@milkdown/crepe/feature/table'
import { topBar } from '@milkdown/crepe/feature/top-bar'
import { commandsCtx, editorViewCtx, EditorViewReady } from '@milkdown/kit/core'
import type { Ctx, MilkdownPlugin } from '@milkdown/kit/ctx'
import { redoCommand, undoCommand } from '@milkdown/kit/plugin/history'
import { redoDepth, undoDepth } from '@milkdown/kit/prose/history'
import type { Node as ProseNode } from '@milkdown/kit/prose/model'
import { Plugin, PluginKey } from '@milkdown/kit/prose/state'
import type { NodeView } from '@milkdown/kit/prose/view'
import '@milkdown/crepe/theme/common/prosemirror.css'
import '@milkdown/crepe/theme/common/reset.css'
import '@milkdown/crepe/theme/common/cursor.css'
import '@milkdown/crepe/theme/common/list-item.css'
import '@milkdown/crepe/theme/common/placeholder.css'
import '@milkdown/crepe/theme/common/table.css'
import '@milkdown/crepe/theme/common/top-bar.css'
import '@milkdown/crepe/theme/frame.css'

import { $prose } from '@milkdown/kit/utils'
import { Milkdown, useEditor } from '@milkdown/vue'
import i18next from 'i18next'

import { NOTE_FOOTER_ICON_URL, resolveDisplayImageUrl } from '@/shared/media'
import { CAP_REMOTE_IMAGES } from '@/shared/platform/capabilities'

import { ensureWebOnlyStyles } from '@newtab/shared/featureUnavailable'

const content = defineModel<string>('content', { default: '' })
const props = withDefaults(defineProps<{ readonly?: boolean }>(), { readonly: false })

const editorFramePlugin: MilkdownPlugin = (ctx) => {
  return async () => {
    await ctx.wait(EditorViewReady)

    const view = ctx.get(editorViewCtx)
    const editorDom = view.dom

    if (editorDom.parentElement?.classList.contains('note-editor-canvas')) {
      return
    }

    const frame = document.createElement('div')
    frame.className = 'note-editor-frame'

    const canvas = document.createElement('div')
    canvas.className = 'note-editor-canvas'

    editorDom.before(frame)

    canvas.appendChild(editorDom)

    const footer = document.createElement('div')
    footer.className = 'note-editor-footer'

    const footerIcon = document.createElement('img')
    footerIcon.src = NOTE_FOOTER_ICON_URL
    footer.appendChild(footerIcon)

    const footerTitle = document.createElement('span')
    footerTitle.innerHTML = 'Lemon New Tab'

    const footerSubtitle = document.createElement('span')
    footerSubtitle.classList.add('note-editor-footer__subtitle')
    footerSubtitle.innerHTML = 'Powered by Redlnn'

    footerTitle.appendChild(footerSubtitle)
    footer.appendChild(footerTitle)

    canvas.appendChild(footer)
    frame.appendChild(canvas)
  }
}

function createLocalOnlyImagePlugin() {
  const readImageAttrs = (node: ProseNode) => {
    const rawSrc = typeof node.attrs.src === 'string' ? node.attrs.src : ''
    return {
      rawSrc,
      safeSrc: resolveDisplayImageUrl(rawSrc),
      alt: typeof node.attrs.alt === 'string' ? node.attrs.alt : '',
      title: typeof node.attrs.title === 'string' ? node.attrs.title : '',
    }
  }

  const syncDom = (dom: HTMLElement, attrs: ReturnType<typeof readImageAttrs>) => {
    if (attrs.safeSrc && dom instanceof HTMLImageElement) {
      if (dom.getAttribute('src') !== attrs.safeSrc) dom.src = attrs.safeSrc
      dom.alt = attrs.alt
      if (attrs.title) dom.title = attrs.title
      else dom.removeAttribute('title')
      return
    }
    dom.textContent = attrs.alt || i18next.t('web:note.remoteImagePlaceholder')
    const tooltip = attrs.title || attrs.rawSrc
    if (tooltip) dom.title = tooltip
    else dom.removeAttribute('title')
  }

  return $prose(
    () =>
      new Plugin({
        key: new PluginKey('lemon-local-only-image'),
        props: {
          nodeViews: {
            image(node: ProseNode): NodeView {
              const initialAttrs = readImageAttrs(node)
              const isSafe = Boolean(initialAttrs.safeSrc)
              const dom = isSafe ? document.createElement('img') : document.createElement('span')
              if (!isSafe) dom.className = 'note-remote-image-placeholder'
              syncDom(dom, initialAttrs)
              return {
                dom,
                update(updatedNode: ProseNode) {
                  if (updatedNode.type !== node.type) return false
                  const nextAttrs = readImageAttrs(updatedNode)
                  if (Boolean(nextAttrs.safeSrc) !== isSafe) return false
                  syncDom(dom, nextAttrs)
                  return true
                },
              }
            },
          },
        },
      }),
  )
}

const UNDO_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8"/></svg>`
const REDO_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M18.4 10.6C16.55 8.99 14.15 8 11.5 8c-4.65 0-8.58 3.03-9.96 7.22L3.9 16c1.05-3.19 4.05-5.5 7.6-5.5 1.95 0 3.73.72 5.12 1.88L13 16h9V7z"/></svg>`

function buildEditorLocale(): Partial<CrepeLocale> {
  const t = (key: string) => i18next.t(`newtab:note.editor.${key}`)
  return {
    'placeholder.text': t('placeholder'),
    'block.paragraph': t('paragraph'),
    'block.heading1': t('heading1'),
    'block.heading2': t('heading2'),
    'block.heading3': t('heading3'),
    'block.heading4': t('heading4'),
    'block.heading5': t('heading5'),
    'block.heading6': t('heading6'),
    'block.quote': t('quote'),
    'block.divider': t('divider'),
    'block.bulletList': t('bulletList'),
    'block.orderedList': t('orderedList'),
    'block.taskList': t('taskList'),
    'block.table': t('table'),
    'block.codeBlock': t('codeBlock'),
    'format.bold': t('bold'),
    'format.italic': t('italic'),
    'format.strikethrough': t('strikethrough'),
    'format.inlineCode': t('inlineCode'),
    'table.addRow': t('addRow'),
    'table.addColumn': t('addColumn'),
    'table.deleteRow': t('deleteRow'),
    'table.deleteColumn': t('deleteColumn'),
    'table.alignLeft': t('alignLeft'),
    'table.alignCenter': t('alignCenter'),
    'table.alignRight': t('alignRight'),
  }
}

const crepeRef = shallowRef<CrepeBuilder>()
let editorMarkdown = content.value

useEditor((root) => {
  const crepe = new CrepeBuilder({
    root,
    defaultValue: content.value,
    preserveSource: true,
    ariaLabel: i18next.t('newtab:note.editor.ariaLabel'),
    tabIndent: true,
    locale: buildEditorLocale(),
    exclude: ['Footnote'],
  })
    .addFeature(cursor)
    .addFeature(listItem)
    .addFeature(placeholder)
    .addFeature(table)
    .addFeature(topBar, {
      buildTopBar(builder) {
        builder
          .addGroup('history', 'History')
          .addItem('undo', {
            icon: UNDO_ICON,
            label: i18next.t('newtab:note.editor.undo'),
            active: () => false,
            disabled: (ctx: Ctx) => undoDepth(ctx.get(editorViewCtx).state) === 0,
            onRun: (ctx: Ctx) => {
              ctx.get(commandsCtx).call(undoCommand.key)
            },
          })
          .addItem('redo', {
            icon: REDO_ICON,
            label: i18next.t('newtab:note.editor.redo'),
            active: () => false,
            disabled: (ctx: Ctx) => redoDepth(ctx.get(editorViewCtx).state) === 0,
            onRun: (ctx: Ctx) => {
              ctx.get(commandsCtx).call(redoCommand.key)
            },
          })
        // 将撤销/重做置于顶栏最前，方便桌面和移动端单手触达。
        const groups = builder.build()
        const historyGroup = groups.pop()
        if (historyGroup) groups.unshift(historyGroup)
      },
    })

  crepe.on((listener) => {
    listener.markdownUpdated((_ctx, markdown, prevMarkdown) => {
      editorMarkdown = markdown
      if (markdown !== prevMarkdown) {
        content.value = markdown
      }
    })
  })

  crepe.editor.use(editorFramePlugin)
  if (!CAP_REMOTE_IMAGES) {
    void ensureWebOnlyStyles()
    crepe.editor.use(createLocalOnlyImagePlugin())
  }
  crepe.setReadonly(props.readonly)
  crepeRef.value = crepe

  return crepe
})

function handleLanguageChanged() {
  const crepe = crepeRef.value
  if (!crepe) return
  crepe.setLocale(buildEditorLocale())
  try {
    crepe.editor.action((ctx) => {
      ctx
        .get(editorViewCtx)
        .dom.setAttribute('aria-label', i18next.t('newtab:note.editor.ariaLabel'))
    })
  } catch {
    // 编辑器尚未挂载完成时忽略
  }
}

i18next.on('languageChanged', handleLanguageChanged)
onBeforeUnmount(() => {
  i18next.off('languageChanged', handleLanguageChanged)
})

watch(
  () => props.readonly,
  (isReadonly) => {
    const crepe = crepeRef.value
    if (!crepe) return
    crepe.setReadonly(isReadonly)
  },
)

watch(content, (markdown) => {
  const crepe = crepeRef.value
  if (!crepe || editorMarkdown === markdown) return
  editorMarkdown = markdown
  crepe.setMarkdown(markdown, { addToHistory: false })
})

function focus() {
  const crepe = crepeRef.value
  if (!crepe) return
  try {
    crepe.editor.action((ctx) => {
      ctx.get(editorViewCtx).focus()
    })
  } catch {
    // 编辑器尚未挂载完成时忽略
  }
}

defineExpose({ focus })
</script>

<template>
  <Milkdown />
</template>
