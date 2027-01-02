import type MarkdownExit from 'markdown-exit'
import type { Token } from 'markdown-exit'

const MAX_RELEASE_SECTIONS = 5
const VERSION_HEADING_RE = /^v?(\d+\.\d+\.\d+[^\s(]*)(?:\s*\(([^)]+)\))?$/i
const LEADING_TAG_RE = /^【([^】]+)】\s*/

function createTagToken(
  TokenCtor: new (type: string, tag: string, nesting: -1 | 0 | 1) => Token,
  type: string,
  tag: string,
  nesting: -1 | 0 | 1,
  className?: string,
) {
  const token = new TokenCtor(type, tag, nesting)
  if (className) token.attrSet('class', className)
  return token
}

function classifyGroupHeading(text: string): string {
  if (/新特性|New Features|✨/i.test(text))
    return 'changelog-group-title changelog-group-title--feat'
  if (/调整|Improvements|⚡/i.test(text))
    return 'changelog-group-title changelog-group-title--improve'
  if (/修复|Bug Fixes|🐛/i.test(text)) return 'changelog-group-title changelog-group-title--fix'
  return 'changelog-group-title'
}

function enhanceListItemLeadingTag(
  inlineToken: Token,
  TokenCtor: new (type: string, tag: string, nesting: -1 | 0 | 1) => Token,
) {
  const { children } = inlineToken
  if (!children?.length) return

  let start = 0
  while (start < children.length && children[start]?.type === 'text' && !children[start]?.content) {
    start++
  }
  const first = children[start]
  if (!first) return

  if (first.type === 'text') {
    const match = LEADING_TAG_RE.exec(first.content)
    if (!match) return

    const tagOpen = createTagToken(TokenCtor, 'changelog_tag_open', 'span', 1, 'changelog-tag')
    const tagText = new TokenCtor('text', '', 0)
    tagText.content = match[1]!
    const tagClose = createTagToken(TokenCtor, 'changelog_tag_close', 'span', -1)

    const remainder = first.content.slice(match[0].length)
    if (remainder) {
      first.content = remainder
      children.splice(start, 0, tagOpen, tagText, tagClose)
    } else {
      children.splice(start, 1, tagOpen, tagText, tagClose)
    }
    return
  }

  // 英文更新日志使用 `**Module:** ...` 或 `**Module**: ...` 标注模块前缀。
  const second = children[start + 1]
  const third = children[start + 2]
  if (first.type !== 'strong_open' || second?.type !== 'text' || third?.type !== 'strong_close') {
    return
  }

  const fourth = children[start + 3]
  let tagLabel = ''
  if (second.content.endsWith(':')) {
    tagLabel = second.content.slice(0, -1).trim()
    if (fourth?.type === 'text') fourth.content = fourth.content.replace(/^\s+/, '')
  } else if (fourth?.type === 'text' && /^:\s*/.test(fourth.content)) {
    tagLabel = second.content.trim()
    fourth.content = fourth.content.replace(/^:\s*/, '')
  }
  if (!tagLabel) return

  const tagOpen = createTagToken(TokenCtor, 'changelog_tag_open', 'span', 1, 'changelog-tag')
  const tagText = new TokenCtor('text', '', 0)
  tagText.content = tagLabel
  const tagClose = createTagToken(TokenCtor, 'changelog_tag_close', 'span', -1)
  children.splice(start, 3, tagOpen, tagText, tagClose)
}

function enhanceInlineLinks(inlineToken: Token) {
  for (const child of inlineToken.children ?? []) {
    if (child.type === 'link_open') {
      child.attrSet('target', '_blank')
      child.attrSet('rel', 'noopener noreferrer')
    }
  }
}

/** 扩展内的更新日志隐藏一级标题、按版本分卡，并在第五个版本条目后截断。 */
export function changelogPlugin(md: MarkdownExit) {
  md.core.ruler.push('changelog_excerpt', (state) => {
    const TokenCtor = state.Token
    const { tokens } = state
    const output: Token[] = []

    let inH1 = false
    let releaseCount = 0
    let sectionOpen = false
    let preambleOpen = false
    let listItemDepth = 0
    let expectingFirstListItemInline = false

    const closeSection = () => {
      if (!sectionOpen) return
      output.push(createTagToken(TokenCtor, 'changelog_section_close', 'section', -1))
      sectionOpen = false
    }

    const closePreamble = () => {
      if (!preambleOpen) return
      output.push(createTagToken(TokenCtor, 'changelog_preamble_close', 'div', -1))
      preambleOpen = false
    }

    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i]!

      if (token.type === 'heading_open' && token.tag === 'h1') {
        inH1 = true
        continue
      }
      if (inH1) {
        if (token.type === 'heading_close' && token.tag === 'h1') inH1 = false
        continue
      }

      if (token.type === 'heading_open' && token.tag === 'h2') {
        const inlineToken = tokens[i + 1]
        const headingClose = tokens[i + 2]
        const rawTitle = inlineToken?.type === 'inline' ? inlineToken.content.trim() : ''
        const versionMatch = VERSION_HEADING_RE.exec(rawTitle)

        if (versionMatch && releaseCount >= MAX_RELEASE_SECTIONS) break

        closePreamble()
        closeSection()

        if (versionMatch) {
          releaseCount++
          const isLatest = releaseCount === 1
          const sectionClass = isLatest
            ? 'changelog-entry changelog-entry--release changelog-entry--latest'
            : 'changelog-entry changelog-entry--release'
          output.push(
            createTagToken(TokenCtor, 'changelog_section_open', 'section', 1, sectionClass),
          )
          sectionOpen = true

          token.attrSet('class', 'changelog-entry__header')
          output.push(token)

          const verInline = new TokenCtor('inline', '', 0)
          const verChildren: Token[] = []
          const verOpen = createTagToken(
            TokenCtor,
            'changelog_version_open',
            'span',
            1,
            'changelog-entry__version',
          )
          const verText = new TokenCtor('text', '', 0)
          verText.content = `v${versionMatch[1]!}`
          const verClose = createTagToken(TokenCtor, 'changelog_version_close', 'span', -1)
          verChildren.push(verOpen, verText, verClose)

          if (versionMatch[2]) {
            const dateOpen = createTagToken(
              TokenCtor,
              'changelog_date_open',
              'span',
              1,
              'changelog-entry__date',
            )
            const dateText = new TokenCtor('text', '', 0)
            dateText.content = versionMatch[2].trim()
            const dateClose = createTagToken(TokenCtor, 'changelog_date_close', 'span', -1)
            verChildren.push(dateOpen, dateText, dateClose)
          }

          verInline.children = verChildren
          output.push(verInline)
          if (headingClose) output.push(headingClose)
          i += 2
          continue
        }

        output.push(
          createTagToken(
            TokenCtor,
            'changelog_section_open',
            'section',
            1,
            'changelog-entry changelog-entry--notice',
          ),
        )
        sectionOpen = true
        token.attrSet('class', 'changelog-entry__header changelog-entry__header--notice')
        output.push(token)
        if (inlineToken) {
          enhanceInlineLinks(inlineToken)
          output.push(inlineToken)
        }
        if (headingClose) output.push(headingClose)
        i += 2
        continue
      }

      if (!sectionOpen && !preambleOpen) {
        output.push(
          createTagToken(TokenCtor, 'changelog_preamble_open', 'div', 1, 'changelog-preamble'),
        )
        preambleOpen = true
      }

      if (token.type === 'heading_open' && token.tag === 'h3') {
        const next = tokens[i + 1]
        const text = next?.type === 'inline' ? next.content.trim() : ''
        token.attrSet('class', classifyGroupHeading(text))
      }

      if (token.type === 'list_item_open') {
        listItemDepth++
        expectingFirstListItemInline = true
      } else if (token.type === 'list_item_close') {
        listItemDepth = Math.max(0, listItemDepth - 1)
        expectingFirstListItemInline = false
      } else if (token.type === 'inline') {
        enhanceInlineLinks(token)
        if (listItemDepth > 0 && expectingFirstListItemInline) {
          enhanceListItemLeadingTag(token, TokenCtor)
          expectingFirstListItemInline = false
        }
      }

      output.push(token)
    }

    closePreamble()
    closeSection()
    state.tokens = output
  })
}
