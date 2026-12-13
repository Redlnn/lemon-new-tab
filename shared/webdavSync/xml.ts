export interface XmlElement {
  localName: string
  namespaceUri: string
  children: XmlElement[]
  text: string
}

const XML_NS = 'http://www.w3.org/XML/1998/namespace'
const XMLNS_NS = 'http://www.w3.org/2000/xmlns/'
const MAX_XML_DEPTH = 128

const NAMED_ENTITIES = new Map<string, string>([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
])

function isWhitespace(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r'
}

function isNameStartCode(code: number): boolean {
  return (
    (code >= 0x41 && code <= 0x5a) || // A-Z
    (code >= 0x61 && code <= 0x7a) || // a-z
    code === 0x5f || // _
    code === 0x3a || // :
    code >= 0xc0
  )
}

function isNameCode(code: number): boolean {
  return (
    isNameStartCode(code) ||
    (code >= 0x30 && code <= 0x39) || // 0-9
    code === 0x2d || // -
    code === 0x2e || // .
    code === 0xb7
  )
}

function isValidXmlCodePoint(code: number): boolean {
  return (
    code === 0x09 ||
    code === 0x0a ||
    code === 0x0d ||
    (code >= 0x20 && code <= 0xd7ff) ||
    (code >= 0xe000 && code <= 0xfffd) ||
    (code >= 0x10000 && code <= 0x10ffff)
  )
}

function decodeEntities(raw: string): string {
  if (!raw.includes('&')) return raw
  let result = ''
  let cursor = 0
  while (cursor < raw.length) {
    const amp = raw.indexOf('&', cursor)
    if (amp === -1) {
      result += raw.slice(cursor)
      break
    }
    result += raw.slice(cursor, amp)
    const semi = raw.indexOf(';', amp + 1)
    if (semi === -1) {
      throw new Error('Unterminated XML entity reference')
    }
    const ref = raw.slice(amp + 1, semi)
    if (ref.startsWith('#')) {
      const isHex = ref[1] === 'x' || ref[1] === 'X'
      const digits = isHex ? ref.slice(2) : ref.slice(1)
      if (!digits || !(isHex ? /^[0-9a-fA-F]+$/ : /^[0-9]+$/).test(digits)) {
        throw new Error(`Invalid character reference: &${ref};`)
      }
      const code = Number.parseInt(digits, isHex ? 16 : 10)
      if (!isValidXmlCodePoint(code)) {
        throw new Error(`Invalid XML code point: &${ref};`)
      }
      result += String.fromCodePoint(code)
    } else {
      const named = NAMED_ENTITIES.get(ref)
      if (named === undefined) {
        throw new Error(`Unknown XML entity: &${ref};`)
      }
      result += named
    }
    cursor = semi + 1
  }
  return result
}

function splitQualifiedName(qname: string): { prefix: string; localName: string } {
  const colon = qname.indexOf(':')
  if (colon === -1) return { prefix: '', localName: qname }
  const prefix = qname.slice(0, colon)
  const localName = qname.slice(colon + 1)
  if (!prefix || !localName || localName.includes(':')) {
    throw new Error(`Invalid qualified name: ${qname}`)
  }
  return { prefix, localName }
}

export function parseXmlDocument(input: string): XmlElement {
  const src = input.startsWith('\uFEFF') ? input.slice(1) : input
  const len = src.length
  let pos = 0

  const skipWhitespace = (): void => {
    while (pos < len && isWhitespace(src[pos]!)) pos++
  }

  const readName = (): string => {
    if (pos >= len || !isNameStartCode(src.charCodeAt(pos))) {
      throw new Error(`Expected XML name at offset ${pos}`)
    }
    const start = pos
    pos++
    while (pos < len && isNameCode(src.charCodeAt(pos))) pos++
    return src.slice(start, pos)
  }

  const skipComment = (): void => {
    pos += 4 // <!--
    const end = src.indexOf('-->', pos)
    if (end === -1) throw new Error('Unterminated XML comment')
    if (src.slice(pos, end).includes('--')) {
      throw new Error('Invalid "--" sequence inside XML comment')
    }
    pos = end + 3
  }

  const skipProcessingInstruction = (): void => {
    pos += 2 // <?
    const end = src.indexOf('?>', pos)
    if (end === -1) throw new Error('Unterminated XML processing instruction')
    pos = end + 2
  }

  const skipDoctype = (): void => {
    pos += 9 // <!DOCTYPE
    let depth = 1
    let inBracket = false
    while (pos < len && depth > 0) {
      const ch = src[pos]!
      if (ch === '"' || ch === "'") {
        const closeQuote = src.indexOf(ch, pos + 1)
        if (closeQuote === -1) throw new Error('Unterminated quote in DOCTYPE')
        pos = closeQuote + 1
        continue
      }
      if (ch === '[') {
        inBracket = true
      } else if (ch === ']') {
        inBracket = false
      } else if (ch === '<' && inBracket) {
        depth++
      } else if (ch === '>') {
        depth--
      }
      pos++
    }
    if (depth !== 0) throw new Error('Unterminated DOCTYPE declaration')
  }

  interface OpenFrame {
    qname: string
    element: XmlElement
    namespaces: Map<string, string>
  }

  const rootNamespaces = new Map<string, string>([
    ['xml', XML_NS],
    ['xmlns', XMLNS_NS],
  ])
  const stack: OpenFrame[] = []
  let root: XmlElement | null = null

  while (pos < len) {
    if (src[pos] !== '<') {
      const nextTag = src.indexOf('<', pos)
      const rawText = nextTag === -1 ? src.slice(pos) : src.slice(pos, nextTag)
      pos = nextTag === -1 ? len : nextTag

      if (stack.length === 0) {
        if (rawText.trim()) throw new Error('Unexpected character data outside root element')
        continue
      }
      if (rawText.includes(']]>')) {
        throw new Error('Unexpected "]]>" in XML character data')
      }
      stack[stack.length - 1]!.element.text += decodeEntities(rawText)
      continue
    }

    if (src.startsWith('<!--', pos)) {
      skipComment()
      continue
    }
    if (src.startsWith('<?', pos)) {
      skipProcessingInstruction()
      continue
    }
    if (src.startsWith('<![CDATA[', pos)) {
      if (stack.length === 0) throw new Error('CDATA outside root element')
      pos += 9
      const end = src.indexOf(']]>', pos)
      if (end === -1) throw new Error('Unterminated CDATA section')
      stack[stack.length - 1]!.element.text += src.slice(pos, end)
      pos = end + 3
      continue
    }
    if (src.startsWith('<!DOCTYPE', pos)) {
      if (root || stack.length > 0) throw new Error('Unexpected DOCTYPE inside document')
      skipDoctype()
      continue
    }
    if (src.startsWith('</', pos)) {
      if (stack.length === 0) throw new Error('Unexpected closing tag')
      pos += 2
      const closeName = readName()
      skipWhitespace()
      if (src[pos] !== '>') throw new Error(`Malformed closing tag </${closeName}>`)
      pos++

      const frame = stack.pop()!
      if (frame.qname !== closeName) {
        throw new Error(`Mismatched closing tag </${closeName}> for <${frame.qname}>`)
      }
      const parent = stack[stack.length - 1]
      if (parent) {
        parent.element.text += frame.element.text
      }
      continue
    }

    // 开始标签或自闭合标签
    if (stack.length === 0 && root) {
      throw new Error('Multiple root elements in XML document')
    }
    if (stack.length >= MAX_XML_DEPTH) {
      throw new Error('XML nesting exceeds maximum depth')
    }
    pos++ // <
    const tagName = readName()
    const attrs: Array<{ name: string; value: string }> = []
    const seenAttrs = new Set<string>()
    let selfClosing = false
    let tagClosed = false

    while (pos < len) {
      const beforeWs = pos
      skipWhitespace()
      if (src[pos] === '>') {
        pos++
        tagClosed = true
        break
      }
      if (src.startsWith('/>', pos)) {
        selfClosing = true
        tagClosed = true
        pos += 2
        break
      }
      if (pos === beforeWs) {
        throw new Error(`Expected whitespace before attribute in <${tagName}>`)
      }
      const attrName = readName()
      if (seenAttrs.has(attrName)) {
        throw new Error(`Duplicate attribute "${attrName}" on <${tagName}>`)
      }
      seenAttrs.add(attrName)
      skipWhitespace()
      if (src[pos] !== '=') throw new Error(`Expected "=" after attribute "${attrName}"`)
      pos++
      skipWhitespace()
      const quote = src[pos]
      if (quote !== '"' && quote !== "'") {
        throw new Error(`Expected quoted value for attribute "${attrName}"`)
      }
      pos++
      const valueEnd = src.indexOf(quote, pos)
      if (valueEnd === -1) {
        throw new Error(`Unterminated value for attribute "${attrName}"`)
      }
      const rawValue = src.slice(pos, valueEnd)
      if (rawValue.includes('<')) {
        throw new Error(`Invalid "<" in attribute "${attrName}"`)
      }
      pos = valueEnd + 1
      attrs.push({ name: attrName, value: decodeEntities(rawValue) })
    }

    if (!tagClosed) {
      throw new Error(`Unterminated start tag <${tagName}>`)
    }

    const parentNamespaces = stack[stack.length - 1]?.namespaces ?? rootNamespaces
    let namespaces = parentNamespaces
    for (const attr of attrs) {
      if (attr.name === 'xmlns') {
        if (namespaces === parentNamespaces) namespaces = new Map(parentNamespaces)
        namespaces.set('', attr.value)
      } else if (attr.name.startsWith('xmlns:')) {
        const prefix = attr.name.slice(6)
        if (!prefix || prefix.includes(':')) {
          throw new Error(`Invalid namespace declaration "${attr.name}"`)
        }
        if (namespaces === parentNamespaces) namespaces = new Map(parentNamespaces)
        namespaces.set(prefix, attr.value)
      }
    }

    for (const attr of attrs) {
      if (attr.name === 'xmlns' || attr.name.startsWith('xmlns:')) continue
      const { prefix } = splitQualifiedName(attr.name)
      if (prefix && !namespaces.has(prefix)) {
        throw new Error(`Unbound attribute namespace prefix "${prefix}"`)
      }
    }

    const { prefix, localName } = splitQualifiedName(tagName)
    let namespaceUri: string
    if (prefix) {
      const resolved = namespaces.get(prefix)
      if (resolved === undefined) {
        throw new Error(`Unbound namespace prefix "${prefix}" on <${tagName}>`)
      }
      namespaceUri = resolved
    } else {
      namespaceUri = namespaces.get('') ?? ''
    }

    const element: XmlElement = {
      localName,
      namespaceUri,
      children: [],
      text: '',
    }

    const parent = stack[stack.length - 1]
    if (parent) {
      parent.element.children.push(element)
    } else {
      root = element
    }

    if (!selfClosing) {
      stack.push({ qname: tagName, element, namespaces })
    }
  }

  if (stack.length > 0) {
    throw new Error(`Unclosed XML element <${stack[stack.length - 1]!.qname}>`)
  }
  if (!root) {
    throw new Error('Empty XML document')
  }
  return root
}

function matchesElement(element: XmlElement, localName: string, namespaceUri?: string): boolean {
  return (
    element.localName === localName &&
    (namespaceUri === undefined || element.namespaceUri === namespaceUri)
  )
}

export function findDirectChildren(
  parent: XmlElement,
  localName: string,
  namespaceUri?: string,
): XmlElement[] {
  return parent.children.filter((child) => matchesElement(child, localName, namespaceUri))
}

export function findFirstDirectChild(
  parent: XmlElement,
  localName: string,
  namespaceUri?: string,
): XmlElement | undefined {
  return parent.children.find((child) => matchesElement(child, localName, namespaceUri))
}
