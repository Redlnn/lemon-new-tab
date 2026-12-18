import { resolveDisplayImageUrl } from '@/shared/media'

const SVG_NS = 'http://www.w3.org/2000/svg'
const XHTML_NS = 'http://www.w3.org/1999/xhtml'
const NOTE_BACKGROUND = '#fefcf7'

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
      if (safeSrc.startsWith('data:')) {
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

function buildExportOverrides(width: number, height: number): string {
  return `
html, body {
  margin: 0;
  padding: 0;
  width: ${width}px;
  height: ${height}px;
  overflow: hidden;
  background: ${NOTE_BACKGROUND};
}
.note-export-root {
  width: ${width}px;
  height: ${height}px;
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
.note-export-root .milkdown .editor {
  box-sizing: border-box;
  min-height: ${height}px;
}
.note-export-root .note-editor-corner {
  position-anchor: auto;
}
.note-export-root .note-editor-corner[data-index='1'] {
  bottom: 79px;
  left: 19px;
}
.note-export-root .note-editor-corner[data-index='2'] {
  top: 19px;
  left: 19px;
}
.note-export-root .note-editor-corner[data-index='3'] {
  right: 19px;
  bottom: 79px;
}
.note-export-root .note-editor-corner[data-index='4'] {
  top: 19px;
  right: 19px;
}
.note-export-root .note-editor-footer {
  position-anchor: auto;
  bottom: 55px;
  left: 35px;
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

export async function exportNoteFrameToPng(source: HTMLElement): Promise<Blob> {
  const editor = source.querySelector<HTMLElement>('.editor')
  const width = Math.ceil(source.clientWidth)
  const height = Math.ceil(
    Math.max(
      source.clientHeight,
      source.scrollHeight,
      editor?.offsetHeight ?? 0,
      editor?.scrollHeight ?? 0,
    ),
  )

  if (width <= 0 || height <= 0) {
    throw new Error('Note frame has empty dimensions')
  }

  const clone = source.cloneNode(true) as HTMLElement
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
  styleEl.textContent = `${collectDocumentStyles()}\n${buildExportOverrides(width, height)}`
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

  ctx.fillStyle = NOTE_BACKGROUND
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
