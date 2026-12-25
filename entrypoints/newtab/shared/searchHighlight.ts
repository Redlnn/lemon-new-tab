export interface HighlightSegment {
  text: string
  matched: boolean
}

export function tokenizeSearchQuery(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0)
}

export function splitHighlightSegments(
  text: string,
  tokens: readonly string[],
): HighlightSegment[] {
  if (!text || tokens.length === 0) return [{ text, matched: false }]

  const escaped = [...new Set(tokens)]
    .sort((a, b) => b.length - a.length)
    .map((tk) => tk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi')

  const segments: HighlightSegment[] = []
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
