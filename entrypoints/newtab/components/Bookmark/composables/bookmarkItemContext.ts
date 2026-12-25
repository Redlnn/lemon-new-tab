import type { ComputedRef, InjectionKey, Ref, ShallowRef } from 'vue'

export interface BookmarkItemContext {
  expandedSets: ComputedRef<Readonly<Record<number, ReadonlySet<string>>>>
  isSelectMode: Ref<boolean>
  selectedIds: ShallowRef<ReadonlySet<string>>
  folderSelectedCounts: ComputedRef<ReadonlyMap<string, number>>
  toggleSelection: (id: string, options?: { shiftKey?: boolean }) => void
}

const BOOKMARK_ITEM_CONTEXT: InjectionKey<BookmarkItemContext> = Symbol('bookmarkItemContext')

export function provideBookmarkItemContext(context: BookmarkItemContext) {
  provide(BOOKMARK_ITEM_CONTEXT, context)
}

export function useBookmarkItemContext() {
  const context = inject(BOOKMARK_ITEM_CONTEXT)
  if (!context) {
    throw new Error('BookmarkItem must be rendered under the Bookmark component')
  }
  return context
}
