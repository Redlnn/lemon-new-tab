import { utf8Decoder, utf8Encoder } from '@/shared/json'

const prefix = 'data:image/svg+xml;base64,'
const marker = '<!--lemon-text-icon-->'
const encodedMarker = prefix + btoa(marker.slice(0, 18))
const hexColor = /^#[0-9a-f]{6}$/i

export function isTextIcon(icon?: string): boolean {
  return icon?.startsWith(encodedMarker) ?? false
}

export function makeTextIcon(text: string, color: string) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 100 100')
  const label = document.createElementNS(svg.namespaceURI, 'text')
  label.setAttribute('x', '50')
  label.setAttribute('y', '50')
  label.setAttribute('dy', '.35em')
  label.setAttribute('text-anchor', 'middle')
  label.setAttribute('font-family', 'system-ui, sans-serif')
  label.setAttribute('font-weight', '600')
  label.setAttribute('font-size', String(Math.min(78, 150 / Math.max(1, Array.from(text).length))))
  label.setAttribute('fill', color)
  label.textContent = text
  svg.append(label)
  const bytes = utf8Encoder.encode(marker + new XMLSerializer().serializeToString(svg))
  return prefix + btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
}

export function readTextIcon(icon?: string): [string, string | undefined] | undefined {
  if (!icon || !isTextIcon(icon)) return
  try {
    const bytes = Uint8Array.from(atob(icon.slice(prefix.length)), (c) => c.charCodeAt(0))
    const source = utf8Decoder.decode(bytes)
    if (!source.startsWith(marker)) return
    const label = new DOMParser().parseFromString(source, 'image/svg+xml').querySelector('text')
    const color = label?.getAttribute('fill')
    if (label?.textContent)
      return [label.textContent, color && hexColor.test(color) ? color : undefined]
  } catch {
    return
  }
}
