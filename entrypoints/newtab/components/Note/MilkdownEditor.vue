<script setup lang="ts">
import { CrepeBuilder } from '@milkdown/crepe/builder'
import { cursor } from '@milkdown/crepe/feature/cursor'
import { listItem } from '@milkdown/crepe/feature/list-item'
import { placeholder } from '@milkdown/crepe/feature/placeholder'
import { table } from '@milkdown/crepe/feature/table'
import { topBar } from '@milkdown/crepe/feature/top-bar'
import { editorViewCtx } from '@milkdown/kit/core'
import { EditorViewReady } from '@milkdown/kit/core'
import type { MilkdownPlugin } from '@milkdown/kit/ctx'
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

import { $prose, replaceAll } from '@milkdown/kit/utils'
import { Milkdown, useEditor } from '@milkdown/vue'
import i18next from 'i18next'

import { NOTE_FOOTER_ICON_URL, resolveDisplayImageUrl } from '@/shared/media'
import { CAP_REMOTE_IMAGES } from '@/shared/platform/capabilities'

import { ensureWebOnlyStyles } from '@newtab/shared/featureUnavailable'

const content = defineModel<string>('content', { default: '' })
const readonly = defineModel<boolean>('readonly', { default: false })

const editorFramePlugin: MilkdownPlugin = (ctx) => {
  return async () => {
    await ctx.wait(EditorViewReady)

    const view = ctx.get(editorViewCtx)
    const editorDom = view.dom

    if (editorDom.parentElement?.classList.contains('note-editor-frame')) {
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
    footerTitle.classList.add('note-editor-footer__title')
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

const crepeRef = shallowRef<CrepeBuilder>()
let editorMarkdown = content.value

useEditor((root) => {
  const crepe = new CrepeBuilder({
    root,
    defaultValue: content.value,
  })
    .addFeature(cursor)
    .addFeature(listItem)
    .addFeature(placeholder)
    .addFeature(table)
    .addFeature(topBar, {
      headingOptions: [
        { label: 'Text', level: null },
        { label: 'H1', level: 1 },
        { label: 'H2', level: 2 },
        { label: 'H3', level: 3 },
        { label: 'H4', level: 4 },
        { label: 'H5', level: 5 },
        { label: 'H6', level: 6 },
      ],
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
  crepe.setReadonly(readonly.value)
  crepeRef.value = crepe

  return crepe
})

watch(readonly, (isReadonly) => {
  const crepe = crepeRef.value
  if (!crepe) return
  crepe.setReadonly(isReadonly)
})

watch(content, (markdown) => {
  const crepe = crepeRef.value
  if (!crepe || editorMarkdown === markdown) return
  editorMarkdown = markdown
  crepe.editor.action(replaceAll(markdown))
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
