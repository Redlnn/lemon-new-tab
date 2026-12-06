import type MarkdownExit from 'markdown-exit'

/** 扩展内的更新日志隐藏一级标题，并在第六个二级标题处截断。 */
export function changelogPlugin(md: MarkdownExit) {
  md.core.ruler.push('changelog_excerpt', (state) => {
    const excerpt: typeof state.tokens = []
    let sections = 0
    let inTitle = false
    for (const token of state.tokens) {
      if (token.type === 'heading_open') {
        if (token.tag === 'h2' && ++sections === 6) break
        inTitle = token.tag === 'h1'
      }
      if (!inTitle) excerpt.push(token)
      if (token.type === 'heading_close') inTitle = false
    }
    state.tokens = excerpt
  })
}
