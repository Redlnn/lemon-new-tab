import { SortMode } from '@/shared/enums'

export const BOOKMARK_SORT_MODE_OPTIONS = [
  { labelKey: 'bookmark.sortMode.origin', value: SortMode.Original },
  { labelKey: 'bookmark.sortMode.nameAsc', value: SortMode.NameAsc },
  { labelKey: 'bookmark.sortMode.nameDesc', value: SortMode.NameDesc },
  { labelKey: 'bookmark.sortMode.createdAsc', value: SortMode.CreatedAsc },
  { labelKey: 'bookmark.sortMode.createdDesc', value: SortMode.CreatedDesc },
] as const
