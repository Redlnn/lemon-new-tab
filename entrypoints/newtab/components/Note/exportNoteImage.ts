import { resolveDisplayImageUrl } from '@/shared/media'

const SVG_NS = 'http://www.w3.org/2000/svg'
const XHTML_NS = 'http://www.w3.org/1999/xhtml'
const DEFAULT_PAPER_BACKGROUND = '#fefcf7'
const EXPORT_STYLE_VARS = [
  '--note-paper-background',
  '--note-paper-surface',
  '--note-paper-text',
  '--note-paper-muted',
  '--note-paper-border',
  '--note-paper-link',
  '--note-paper-blockquote',
  '--note-paper-code-bg',
  '--note-paper-code-text',
  '--note-paper-footer',
  '--el-color-primary',
  '--el-font-family',
  '--el-text-color-primary',
] as const

const FRAME_LAYOUT_VARS = [
  '--note-frame-top',
  '--note-frame-x',
  '--note-frame-bottom',
  '--note-frame-stroke',
  '--note-frame-gap',
] as const

interface ExportLayoutMetrics {
  editorPadding: string
  canvasVarsCss: string
  footerBottom: string
  footerLeft: string
  footerRight: string
  footerFontSize: string
  footerImgHeight: string
  footerImgMarginRight: string
  footerSubtitleMarginLeft: string
  footerSubtitleFontSize: string
}

// XML 1.0 不允许 C0 控制字符（除 \t \n \r），序列化前剔除以防 SVG 解析失败。
function stripInvalidXmlChars(input: string): string {
  let result = ''
  let last = 0
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i)
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) {
      result += input.slice(last, i)
      last = i + 1
    }
  }
  return last === 0 ? input : result + input.slice(last)
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image blob'))
    reader.readAsDataURL(blob)
  })
}

async function toDataUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, { mode: 'cors' })
    if (!response.ok) return null
    return await blobToDataUrl(await response.blob())
  } catch {
    return null
  }
}

async function inlineImages(root: HTMLElement): Promise<void> {
  const images = Array.from(root.querySelectorAll('img'))
  await Promise.all(
    images.map(async (img) => {
      const src = img.getAttribute('src')
      if (!src) {
        img.removeAttribute('srcset')
        return
      }
      const safeSrc = resolveDisplayImageUrl(src)
      if (!safeSrc) {
        img.removeAttribute('src')
        img.removeAttribute('srcset')
        return
      }
      if (/^data:/i.test(safeSrc)) {
        img.removeAttribute('srcset')
        return
      }
      const absoluteUrl = new URL(safeSrc, window.location.href).href
      const dataUrl = await toDataUrl(absoluteUrl)
      if (dataUrl) {
        img.setAttribute('src', dataUrl)
      }
      img.removeAttribute('srcset')
    }),
  )
}

function resolveComputedColor(
  host: HTMLElement,
  cssValue: string,
  fallback: string,
): string {
  const probe = document.createElement('span')
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;'
  probe.style.backgroundColor = cssValue
  host.appendChild(probe)
  try {
    const resolved = getComputedStyle(probe).backgroundColor.trim()
    if (resolved && resolved !== 'rgba(0, 0, 0, 0)' && resolved !== 'transparent') {
      return resolved
    }
    return fallback
  } finally {
    probe.remove()
  }
}

function sanitizeExportClone(clone: HTMLElement): void {
  const editUiSelectors = [
    '.milkdown-block-handle',
    '.milkdown-toolbar',
    '.milkdown-slash-menu',
    '.milkdown-link-preview',
    '.milkdown-link-edit',
    '.milkdown-latex-inline-edit',
    '.ProseMirror-gapcursor',
    '.ProseMirror-widget',
  ].join(', ')
  for (const el of clone.querySelectorAll(editUiSelectors)) {
    el.remove()
  }
  for (const el of clone.querySelectorAll<HTMLElement>(
    '[contenteditable], [data-placeholder], .crepe-placeholder, .ProseMirror-selectednode',
  )) {
    el.removeAttribute('contenteditable')
    el.removeAttribute('data-placeholder')
    el.classList.remove('crepe-placeholder', 'ProseMirror-selectednode')
  }
}
function syncFormState(root: HTMLElement): void {
  for (const input of root.querySelectorAll('input')) {
    if (input.type === 'checkbox' || input.type === 'radio') {
      if (input.checked) input.setAttribute('checked', '')
      else input.removeAttribute('checked')
    } else {
      input.setAttribute('value', input.value)
    }
  }
}

function collectDocumentStyles(): string {
  const chunks: string[] = []
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules)) {
        chunks.push(rule.cssText)
      }
    } catch {
      // 忽略跨域或浏览器内部受限样式表。
    }
  }
  return chunks.join('\n')
}

function readLiveLayoutMetrics(source: HTMLElement, editor: HTMLElement | null): ExportLayoutMetrics {
  const editorStyle = editor ? getComputedStyle(editor) : null
  const canvas = source.querySelector<HTMLElement>('.note-editor-canvas')
  const canvasStyle = canvas ? getComputedStyle(canvas) : null
  const outerFrameStyle = canvas ? getComputedStyle(canvas, '::before') : null
  const footer = source.querySelector<HTMLElement>('.note-editor-footer')
  const footerStyle = footer ? getComputedStyle(footer) : null
  const footerImg = footer?.querySelector<HTMLImageElement>('img') ?? null
  const footerImgStyle = footerImg ? getComputedStyle(footerImg) : null
  const footerSub = footer?.querySelector<HTMLElement>('.note-editor-footer__subtitle') ?? null
  const footerSubStyle = footerSub ? getComputedStyle(footerSub) : null

  const canvasVars: string[] = []
  if (canvasStyle) {
    for (const name of FRAME_LAYOUT_VARS) {
      const val = canvasStyle.getPropertyValue(name).trim()
      if (val) canvasVars.push(`${name}: ${val};`)
    }
  }
  const outerRadius = outerFrameStyle?.borderTopLeftRadius?.trim()
  if (outerRadius) {
    canvasVars.push(`--note-frame-radius: ${outerRadius};`)
  }
  const canvasVarsCss = canvasVars.join('\n  ')

  const footerIsCentered = footerStyle?.justifyContent === 'center'

  return {
    editorPadding: editorStyle?.padding || '46px 44px 104px',
    canvasVarsCss,
    footerBottom: footerStyle?.bottom || '20px',
    footerLeft: footerStyle?.left || '24px',
    footerRight: footerIsCentered ? footerStyle?.right || '20px' : 'auto',
    footerFontSize: footerStyle?.fontSize || '14px',
    footerImgHeight: footerImgStyle?.height || '18px',
    footerImgMarginRight: footerImgStyle?.marginRight || '8px',
    footerSubtitleMarginLeft: footerSubStyle?.marginLeft || '10px',
    footerSubtitleFontSize: footerSubStyle?.fontSize || '11px',
  }
}

function buildExportOverrides(
  width: number,
  height: number,
  paperBg: string,
  varsCss: string,
  metrics: ExportLayoutMetrics,
): string {
  // 导出 SVG 自身宽度可能 <= 599px，显式锁死实时计算布局以避免触发移动端媒体查询错位。
  return `
html, body {
  margin: 0;
  padding: 0;
  width: ${width}px;
  height: ${height}px;
  overflow: hidden;
  background: ${paperBg};
}
.note-content-container.note-export-root {
  ${varsCss}
  width: ${width}px;
  height: ${height}px;
  border: 0;
  border-radius: 0;
  overflow: visible;
}
.note-export-root > div[data-milkdown-root],
.note-export-root .milkdown {
  height: ${height}px;
  overflow: visible;
}
.note-export-root .note-editor-frame {
  position: relative;
  flex: none;
  width: ${width}px;
  height: ${height}px;
  overflow: visible;
}
.note-export-root .note-editor-canvas {
  ${metrics.canvasVarsCss}
  min-height: ${height}px;
}
.note-content-container.note-export-root .milkdown .editor {
  box-sizing: border-box;
  min-height: ${height}px;
  padding: ${metrics.editorPadding};
}
.note-export-root .note-editor-footer {
  top: auto;
  right: ${metrics.footerRight};
  bottom: ${metrics.footerBottom};
  left: ${metrics.footerLeft};
  font-size: ${metrics.footerFontSize};
  white-space: nowrap;
}
.note-export-root .note-editor-footer img {
  height: ${metrics.footerImgHeight};
  margin-right: ${metrics.footerImgMarginRight};
}
.note-export-root .note-editor-footer .note-editor-footer__subtitle {
  margin-left: ${metrics.footerSubtitleMarginLeft};
  font-size: ${metrics.footerSubtitleFontSize};
}
.note-export-root .note-editor-frame .ProseMirror pre {
  overflow-x: hidden;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.note-export-root .ProseMirror [data-placeholder]::before,
.note-export-root .ProseMirror .crepe-placeholder::before {
  display: none !important;
  content: none !important;
}
.note-export-root .ProseMirror-gapcursor,
.note-export-root .ProseMirror-widget {
  display: none;
}
`
}

function loadSvgImage(svgMarkup: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Failed to render note SVG'))
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`
  })
}

function measureWrappedPreExtraHeight(source: HTMLElement): number {
  const overflowingPres = Array.from(source.querySelectorAll<HTMLElement>('.ProseMirror pre')).filter(
    (pre) => pre.scrollWidth > pre.clientWidth + 1,
  )
  if (overflowingPres.length === 0) return 0

  const probeHost = document.createElement('div')
  probeHost.style.cssText =
    'position:fixed;top:0;left:-99999px;visibility:hidden;pointer-events:none;contain:layout style;'
  document.body.appendChild(probeHost)
  try {
    let extra = 0
    for (const pre of overflowingPres) {
      const style = getComputedStyle(pre)
      const rect = pre.getBoundingClientRect()
      const clonePre = pre.cloneNode(true) as HTMLElement
      clonePre.style.cssText = [
        'box-sizing:border-box',
        `width:${rect.width}px`,
        `padding:${style.padding}`,
        'margin:0',
        `border:${style.border}`,
        `font:${style.font}`,
        `line-height:${style.lineHeight}`,
        `letter-spacing:${style.letterSpacing}`,
        `tab-size:${style.tabSize}`,
        'overflow-x:hidden',
        'white-space:pre-wrap',
        'overflow-wrap:anywhere',
      ].join(';')
      probeHost.appendChild(clonePre)
      const wrappedHeight = clonePre.getBoundingClientRect().height
      if (wrappedHeight > rect.height) {
        extra += Math.ceil(wrappedHeight - rect.height)
      }
    }
    return extra
  } finally {
    probeHost.remove()
  }
}

export async function exportNoteFrameToPng(source: HTMLElement): Promise<Blob> {
  const editor = source.querySelector<HTMLElement>('.editor')
  const width = Math.ceil(source.clientWidth)
  const extraPreHeight = measureWrappedPreExtraHeight(source)
  const editorPaddingBottom = editor ? parseFloat(getComputedStyle(editor).paddingBottom) || 0 : 0
  const lastBlock = editor?.lastElementChild as HTMLElement | null
  const lastBlockMarginBottom = lastBlock
    ? parseFloat(getComputedStyle(lastBlock).marginBottom) || 0
    : 0
  const wrappedContentHeight =
    editor && lastBlock && extraPreHeight > 0
      ? Math.ceil(
          lastBlock.getBoundingClientRect().bottom -
            editor.getBoundingClientRect().top +
            lastBlockMarginBottom +
            editorPaddingBottom +
            extraPreHeight,
        )
      : 0
  const height = Math.ceil(
    Math.max(
      source.clientHeight,
      source.scrollHeight,
      editor?.offsetHeight ?? 0,
      editor?.scrollHeight ?? 0,
      wrappedContentHeight,
    ),
  )

  if (width <= 0 || height <= 0) {
    throw new Error('Note frame has empty dimensions')
  }

  const computed = getComputedStyle(source)
  const rawPaperBg =
    computed.getPropertyValue('--note-paper-background').trim() || DEFAULT_PAPER_BACKGROUND
  // 将可能包含 var() / color-mix() 的背景色解析为浏览器具体色值，避免 Canvas 2D fillStyle 回退为黑色。
  const paperBg = resolveComputedColor(source, rawPaperBg, DEFAULT_PAPER_BACKGROUND)
  const varsCss = EXPORT_STYLE_VARS.map((name) => {
    const val = computed.getPropertyValue(name).trim()
    return val ? `${name}: ${val};` : ''
  })
    .filter(Boolean)
    .join('\n  ')
  const metrics = readLiveLayoutMetrics(source, editor)

  const clone = source.cloneNode(true) as HTMLElement
  sanitizeExportClone(clone)
  syncFormState(clone)
  await inlineImages(clone)

  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('xmlns', SVG_NS)
  svg.setAttribute('width', String(width))
  svg.setAttribute('height', String(height))
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`)

  const rootInlineStyle = document.documentElement.getAttribute('style')
  if (rootInlineStyle) {
    svg.setAttribute('style', rootInlineStyle)
  }

  const styleEl = document.createElementNS(SVG_NS, 'style')
  styleEl.textContent = `${collectDocumentStyles()}\n${buildExportOverrides(width, height, paperBg, varsCss, metrics)}`
  svg.appendChild(styleEl)

  const foreignObject = document.createElementNS(SVG_NS, 'foreignObject')
  foreignObject.setAttribute('x', '0')
  foreignObject.setAttribute('y', '0')
  foreignObject.setAttribute('width', String(width))
  foreignObject.setAttribute('height', String(height))

  const xhtmlHtml = document.createElementNS(XHTML_NS, 'html')
  const rootClass = document.documentElement.getAttribute('class')
  if (rootClass) xhtmlHtml.setAttribute('class', rootClass)
  if (rootInlineStyle) xhtmlHtml.setAttribute('style', rootInlineStyle)

  const xhtmlBody = document.createElementNS(XHTML_NS, 'body')
  const container = document.createElementNS(XHTML_NS, 'div')
  container.setAttribute('class', 'note-content-container note-export-root')

  const milkdownRoot = document.createElementNS(XHTML_NS, 'div')
  milkdownRoot.setAttribute('data-milkdown-root', '')

  const milkdown = document.createElementNS(XHTML_NS, 'div')
  milkdown.setAttribute('class', 'milkdown')

  milkdown.appendChild(clone)
  milkdownRoot.appendChild(milkdown)
  container.appendChild(milkdownRoot)
  xhtmlBody.appendChild(container)
  xhtmlHtml.appendChild(xhtmlBody)
  foreignObject.appendChild(xhtmlHtml)
  svg.appendChild(foreignObject)

  const svgMarkup = stripInvalidXmlChars(new XMLSerializer().serializeToString(svg))
  const img = await loadSvgImage(svgMarkup)

  const scale = Math.min(window.devicePixelRatio || 1, 2)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Failed to create canvas 2D context')
  }

  ctx.fillStyle = paperBg
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.scale(scale, scale)
  ctx.drawImage(img, 0, 0, width, height)

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (value) => (value ? resolve(value) : reject(new Error('Canvas export failed'))),
      'image/png',
    )
  })
}
