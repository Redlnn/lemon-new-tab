/// <reference lib="webworker" />
import type { Browser } from 'wxt/browser'

import { SortMode } from '@/shared/enums'

type BookmarkTreeNode = Browser.bookmarks.BookmarkTreeNode

export interface BookmarkResultNode {
  id: string
  children?: BookmarkResultNode[]
}

let treeVersion = 0

function resultNodes(nodes: BookmarkTreeNode[]): BookmarkResultNode[] {
  return nodes.map((node) => ({
    id: node.id,
    ...(node.children ? { children: resultNodes(node.children) } : {}),
  }))
}

let tree: BookmarkTreeNode[] = []
// 扁平索引：id -> { node, parents, titleLower, urlLower }
type BookmarkIndexEntry = {
  node: BookmarkTreeNode
  parents: string[]
  titleLower: string
  urlLower: string
}

let indexMap = new Map<string, BookmarkIndexEntry>()

let cachedAllIds: string[] = []
//缓存排序树及其 sortMode 以避免重新计算
let cachedSortedTree: BookmarkTreeNode[] | null = null
let cachedSortedTreeKey: SortMode | null = null
let currentLanguage = 'zh-CN'
let collator: Intl.Collator | undefined

// 缓存最近一次查询的结果 id 列表（用于前缀查询优化）
let lastQuery = ''
let lastResultIds: string[] = []

function sortTree(nodes: BookmarkTreeNode[], mode: SortMode) {
  const compareName =
    mode === SortMode.NameAsc || mode === SortMode.NameDesc
      ? (collator ??= new Intl.Collator(currentLanguage)).compare
      : undefined
  const descending =
    mode === SortMode.NameDesc || mode === SortMode.CreatedDesc || mode === SortMode.ModifiedDesc
  const direction = descending ? -1 : 1
  const compare = (a: BookmarkTreeNode, b: BookmarkTreeNode) => {
    const folder = Array.isArray(a.children)
    if (folder !== Array.isArray(b.children)) return folder ? -1 : 1
    if (compareName) return direction * compareName(a.title || '', b.title || '')
    if (mode === SortMode.CreatedAsc || mode === SortMode.CreatedDesc) {
      return direction * ((a.dateAdded ?? 0) - (b.dateAdded ?? 0))
    }
    return folder ? direction * ((a.dateGroupModified ?? 0) - (b.dateGroupModified ?? 0)) : 0
  }

  // 只对子层排序，保留顶层的浏览器顺序。叶子只读，可共享原节点。
  const withSortedChildren = (node: BookmarkTreeNode): BookmarkTreeNode => {
    return node.children
      ? { ...node, children: node.children.map(withSortedChildren).sort(compare) }
      : node
  }
  return nodes.map(withSortedChildren)
}

function buildIndex() {
  const map = new Map<string, BookmarkIndexEntry>()

  const stack: Array<{ nodes: BookmarkTreeNode[]; parents: string[] }> = [
    { nodes: tree, parents: [] },
  ]

  while (stack.length) {
    const { nodes, parents } = stack.pop()!
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]!
      const isFolder = node.children !== undefined
      map.set(node.id, {
        node,
        parents,
        titleLower: (node.title || '').toLowerCase(),
        urlLower: node.url ? node.url.toLowerCase() : '',
      })

      if (isFolder && node.children!.length) {
        stack.push({ nodes: node.children!, parents: [...parents, node.id] })
      }
    }
  }

  indexMap = map
  cachedAllIds = Array.from(map.keys())

  resetQueryCaches()
}

function resetQueryCaches() {
  lastQuery = ''
  lastResultIds = []
  // 使已排序缓存无效
  cachedSortedTree = null
  cachedSortedTreeKey = null
}

// 只读获取排序树。优先返回已缓存版本（如果存在并匹配 sortMode），
function getSortedTree(mode: SortMode): BookmarkTreeNode[] {
  if (mode === SortMode.Original) return tree

  // 检查缓存
  if (cachedSortedTree && cachedSortedTreeKey === mode) {
    return cachedSortedTree
  }

  const sorted = sortTree(tree, mode)

  // 缓存按当前排序/语言生成的结果
  cachedSortedTree = sorted
  cachedSortedTreeKey = mode

  return sorted
}

function filter(query: string, mode: SortMode) {
  const q = query.trim().toLowerCase()

  if (!q) {
    const source = getSortedTree(mode)
    const firstFolder = source.find((node) => node.children?.length)
    return {
      nodes: mode === SortMode.Original ? null : resultNodes(source),
      firstMatchPath: firstFolder ? [firstFolder.id] : [],
    }
  }

  // 1) 确定候选 id 集（若为前缀查询则使用上次缓存减少扫描）
  let candidateIds: string[] = cachedAllIds
  if (lastQuery && q.startsWith(lastQuery)) {
    candidateIds = lastResultIds
  }

  // 2) 在候选中找出直接匹配的节点 id
  const matchedIds = new Set<string>()
  for (const id of candidateIds) {
    const entry = indexMap.get(id)
    if (!entry) continue
    if (entry.titleLower.includes(q) || (entry.urlLower && entry.urlLower.includes(q))) {
      matchedIds.add(id)
    }
  }

  lastQuery = q
  lastResultIds = Array.from(matchedIds)
  if (!matchedIds.size) return { nodes: [], firstMatchPath: [] }

  const keepIds = new Set(matchedIds)
  for (const id of matchedIds) {
    for (const parent of indexMap.get(id)!.parents) keepIds.add(parent)
  }

  // 直接生成发给主线程的 ID 树。匹配的文件夹保留整棵子树，其余祖先只保留匹配分支。
  let firstMatchPath: string[] | undefined
  const collect = (nodes: BookmarkTreeNode[]): BookmarkResultNode[] => {
    const result: BookmarkResultNode[] = []
    for (const node of nodes) {
      if (!keepIds.has(node.id)) continue
      const matched = matchedIds.has(node.id)
      if (matched && !firstMatchPath) {
        const { parents } = indexMap.get(node.id)!
        firstMatchPath = node.children ? [...parents, node.id] : parents
      }
      const entry: BookmarkResultNode = { id: node.id }
      if (node.children)
        entry.children = matched ? resultNodes(node.children) : collect(node.children)
      result.push(entry)
    }
    return result
  }
  const nodes = collect(getSortedTree(mode))
  return { nodes, firstMatchPath: firstMatchPath ?? [] }
}

// --------------------------------------------------------------------------
// 消息处理
// --------------------------------------------------------------------------

self.onmessage = (e: MessageEvent) => {
  const { type, payload } = e.data

  try {
    if (payload.language && payload.language !== currentLanguage) {
      currentLanguage = payload.language
      collator = undefined
      cachedSortedTree = null
      cachedSortedTreeKey = null
    }
    switch (type) {
      case 'INIT':
        tree = payload.tree
        treeVersion = payload.version
        // 构建扁平索引，供后续搜索使用
        buildIndex()
        postResult('INIT_DONE', payload)
        break

      case 'PATCH': {
        const entry = indexMap.get(payload.id)
        if (payload.baseVersion !== treeVersion || !entry) {
          self.postMessage({ type: 'RESYNC_REQUIRED', version: payload.version })
          break
        }
        const { changes } = payload
        if (changes && typeof changes === 'object') {
          if (typeof changes.title === 'string') entry.node.title = changes.title
          if (typeof changes.url === 'string') entry.node.url = changes.url
        }
        entry.titleLower = (entry.node.title || '').toLowerCase()
        entry.urlLower = (entry.node.url || '').toLowerCase()
        treeVersion = payload.version
        resetQueryCaches()
        postResult('PATCH_DONE', payload)
        break
      }

      case 'FILTER':
        if (payload.version !== treeVersion) {
          self.postMessage({ type: 'RESYNC_REQUIRED', version: payload.version })
          break
        }
        postResult('FILTER_DONE', payload)
        break
    }
  } catch (err) {
    console.error('Worker error:', err)
    self.postMessage({ type: 'ERROR', error: String(err) })
  }
}

function postResult(
  type: string,
  payload: { query: string; sortMode: SortMode; requestId: number },
) {
  const result = filter(payload.query, payload.sortMode)
  self.postMessage({
    type,
    version: treeVersion,
    requestId: payload.requestId,
    ...result,
  })
}

self.postMessage({ type: 'READY' })
