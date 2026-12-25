import type { ComputedRef, Ref, ShallowRef } from 'vue'

export interface SelectableBookmarkNode {
  id: string
  url?: string
  parentId?: string
  children?: readonly SelectableBookmarkNode[]
}

export function isSelectableBookmarkLink(node: SelectableBookmarkNode | null | undefined): boolean {
  return Boolean(node && !node.children && node.url !== undefined)
}

export interface UseBookmarkSelectionOptions<TNode extends SelectableBookmarkNode> {
  tree: Readonly<Ref<readonly TNode[]>>
  visibleRows: ComputedRef<readonly { node: TNode }[]>
  getNode: (id: string) => TNode | null
}

export interface UseBookmarkSelectionReturn<TNode extends SelectableBookmarkNode> {
  isSelectMode: Ref<boolean>
  selectedIds: ShallowRef<ReadonlySet<string>>
  selectedCount: ComputedRef<number>
  folderSelectedCounts: ComputedRef<ReadonlyMap<string, number>>
  getSelectedLinks: () => TNode[]
  exitSelectMode: () => void
  toggleSelectMode: () => void
  clearSelection: () => void
  setSelectedIds: (ids: Iterable<string>) => void
  toggleSelection: (id: string, options?: { shiftKey?: boolean }) => void
}

export function useBookmarkSelection<TNode extends SelectableBookmarkNode>(
  options: UseBookmarkSelectionOptions<TNode>,
): UseBookmarkSelectionReturn<TNode> {
  const isSelectMode = ref(false)
  const selectedIds = shallowRef<ReadonlySet<string>>(new Set())
  const lastToggledId = ref<string | null>(null)

  const selectedCount = computed(() => selectedIds.value.size)

  // 仅在多选且有勾选项时沿 parentId 向上累计祖先文件夹已选数量，避免遍历整棵书签树。
  const folderSelectedCounts = computed<ReadonlyMap<string, number>>(() => {
    const counts = new Map<string, number>()
    if (!isSelectMode.value || selectedIds.value.size === 0) return counts

    for (const id of selectedIds.value) {
      const node = options.getNode(id)
      if (!node) continue
      let parentId = node.parentId
      const visited = new Set<string>([id])
      while (parentId && !visited.has(parentId)) {
        visited.add(parentId)
        counts.set(parentId, (counts.get(parentId) ?? 0) + 1)
        parentId = options.getNode(parentId)?.parentId
      }
    }
    return counts
  })

  function clearSelection() {
    if (selectedIds.value.size > 0) selectedIds.value = new Set()
    lastToggledId.value = null
  }

  function getSelectedLinks(): TNode[] {
    const result: TNode[] = []
    for (const id of selectedIds.value) {
      const node = options.getNode(id)
      if (node && isSelectableBookmarkLink(node)) result.push(node)
    }
    return result
  }

  function exitSelectMode() {
    isSelectMode.value = false
    clearSelection()
  }

  function toggleSelectMode() {
    if (isSelectMode.value) exitSelectMode()
    else isSelectMode.value = true
  }

  function setSelectedIds(ids: Iterable<string>) {
    const next = new Set<string>()
    for (const id of ids) {
      if (isSelectableBookmarkLink(options.getNode(id))) next.add(id)
    }
    selectedIds.value = next
    if (lastToggledId.value && !next.has(lastToggledId.value)) {
      lastToggledId.value = null
    }
  }

  function toggleSelection(id: string, toggleOptions?: { shiftKey?: boolean }) {
    if (!isSelectMode.value || !isSelectableBookmarkLink(options.getNode(id))) return

    const targetChecked = !selectedIds.value.has(id)
    const next = new Set(selectedIds.value)

    if (toggleOptions?.shiftKey && lastToggledId.value) {
      const selectableIds = options.visibleRows.value
        .filter((row) => isSelectableBookmarkLink(row.node))
        .map((row) => row.node.id)
      const fromIndex = selectableIds.indexOf(lastToggledId.value)
      const toIndex = selectableIds.indexOf(id)
      if (fromIndex >= 0 && toIndex >= 0) {
        const start = Math.min(fromIndex, toIndex)
        const end = Math.max(fromIndex, toIndex)
        for (let i = start; i <= end; i++) {
          const currentId = selectableIds[i]!
          if (targetChecked) next.add(currentId)
          else next.delete(currentId)
        }
        selectedIds.value = next
        lastToggledId.value = id
        return
      }
    }

    if (targetChecked) next.add(id)
    else next.delete(id)
    selectedIds.value = next
    lastToggledId.value = id
  }

  watch(options.tree, () => {
    if (selectedIds.value.size === 0) return
    let changed = false
    const next = new Set<string>()
    for (const id of selectedIds.value) {
      if (isSelectableBookmarkLink(options.getNode(id))) next.add(id)
      else changed = true
    }
    if (changed) selectedIds.value = next
    if (lastToggledId.value && !isSelectableBookmarkLink(options.getNode(lastToggledId.value))) {
      lastToggledId.value = null
    }
  })

  return {
    isSelectMode,
    selectedIds,
    selectedCount,
    folderSelectedCounts,
    getSelectedLinks,
    exitSelectMode,
    toggleSelectMode,
    clearSelection,
    setSelectedIds,
    toggleSelection,
  }
}
