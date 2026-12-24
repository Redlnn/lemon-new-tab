import { getNoteTitle, type NoteRecord } from '@/shared/notes'

export interface TextHighlightSegment {
  text: string
  matched: boolean
}

const HEADING_LINE_RE = /^#{1,6}[ \t]+(.+?)[ \t]*#*$/

export function tokenizeNoteQuery(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0)
}

export function splitHighlightSegments(
  text: string,
  tokens: readonly string[],
): TextHighlightSegment[] {
  if (!text || tokens.length === 0) return [{ text, matched: false }]

  const escaped = [...new Set(tokens)]
    .sort((a, b) => b.length - a.length)
    .map((tk) => tk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi')

  const segments: TextHighlightSegment[] = []
  let lastIndex = 0
  for (const match of text.matchAll(regex)) {
    const idx = match.index ?? 0
    if (idx > lastIndex) {
      segments.push({ text: text.slice(lastIndex, idx), matched: false })
    }
    segments.push({ text: match[0], matched: true })
    lastIndex = idx + match[0].length
  }
  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), matched: false })
  }
  return segments.length > 0 ? segments : [{ text, matched: false }]
}

export function markdownToPlainText(markdown: string, explicitTitle?: string): string {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  const output: string[] = []
  let inCodeFence = false

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (/^(`{3,}|~{3,})/.test(trimmed)) {
      inCodeFence = !inCodeFence
      continue
    }

    if (inCodeFence) {
      output.push(rawLine)
      continue
    }

    if (/^(?:[-*_]\s*){3,}$/.test(trimmed)) {
      output.push('')
      continue
    }

    let line = rawLine
      .replace(/^\s*#{1,6}[ \t]+/, '')
      .replace(/^\s*(?:>[ \t]?)+/, '')
      .replace(/^\s*[-*+][ \t]+\[[ xX]\][ \t]+/, '')
      .replace(/^\s*[-*+][ \t]+/, '')
      .replace(/^\s*\d+\.[ \t]+/, '')

    line = line
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/(\*\*|__)(.*?)\1/g, '$2')
      .replace(/~~(.*?)~~/g, '$1')
      .replace(/(^|[^\w])(\*|_)([^*_]+)\2(?=[^\w]|$)/g, '$1$3')
      .replace(/\\([\\`*_{}[\]()#+\-.!>~|])/g, '$1')
      .replace(/\\+$/, '')
      .trimEnd()

    output.push(line)
  }

  const body = output.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  const cleanTitle = explicitTitle?.trim()
  if (!cleanTitle) return body
  if (!body) return cleanTitle

  const firstBodyLine = body.split('\n', 1)[0]?.trim()
  if (firstBodyLine === cleanTitle) return body
  return `${cleanTitle}\n\n${body}`
}

export function buildNoteMarkdown(note: Pick<NoteRecord, 'title' | 'markdown'>): string {
  const title = note.title?.trim()
  const body = note.markdown
  if (!title) return body

  const firstLine = body.split(/\r?\n/, 1)[0]?.trim() ?? ''
  const headingMatch = firstLine.match(HEADING_LINE_RE)
  if (headingMatch && headingMatch[1]?.trim() === title) {
    return body
  }

  return body.trim() ? `# ${title}\n\n${body}` : `# ${title}\n`
}

export function buildNoteExportFileName(
  note: Pick<NoteRecord, 'title' | 'markdown'>,
  fallbackTitle: string,
  ext: 'png' | 'md',
): string {
  const title = (getNoteTitle(note) || fallbackTitle)
    .replace(/[\\/:*?"<>|]/g, '-')
    .trim()
    .slice(0, 80)
  return `${title || 'note'}-${new Date().toISOString().slice(0, 10)}.${ext}`
}

export function matchNoteQuery(
  note: Pick<NoteRecord, 'title' | 'markdown'>,
  displayTitle: string,
  tokens: readonly string[],
): { matched: boolean; snippet: string } {
  if (tokens.length === 0) return { matched: true, snippet: '' }

  const titleLower = `${displayTitle}\n${note.title ?? ''}`.toLowerCase()
  const plainBody = markdownToPlainText(note.markdown)
  const bodyLower = `${plainBody}\n${note.markdown}`.toLowerCase()
  const combined = `${titleLower}\n${bodyLower}`

  if (!tokens.every((token) => combined.includes(token))) {
    return { matched: false, snippet: '' }
  }

  // 若至少有一个关键词命中在正文，提取包含命中词的紧凑摘要。
  const normalizedBody = plainBody.replace(/\s+/g, ' ').trim()
  if (!normalizedBody) return { matched: true, snippet: '' }

  const normalizedLower = normalizedBody.toLowerCase()
  let firstBodyHit = -1
  for (const token of tokens) {
    if (!titleLower.includes(token)) {
      const idx = normalizedLower.indexOf(token)
      if (idx !== -1 && (firstBodyHit === -1 || idx < firstBodyHit)) {
        firstBodyHit = idx
      }
    }
  }

  if (firstBodyHit === -1) return { matched: true, snippet: '' }

  const start = Math.max(0, firstBodyHit - 16)
  const end = Math.min(normalizedBody.length, start + 72)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < normalizedBody.length ? '…' : ''
  return {
    matched: true,
    snippet: `${prefix}${normalizedBody.slice(start, end).trim()}${suffix}`,
  }
}
