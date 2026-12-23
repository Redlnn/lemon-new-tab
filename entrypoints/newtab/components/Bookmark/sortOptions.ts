import { SortMode } from '@/shared/enums'

export const BOOKMARK_SORT_MODE_OPTIONS = [
  { labelKey: 'ext:bookmark.sortMode.origin', value: SortMode.Original },
  { labelKey: 'ext:bookmark.sortMode.nameAsc', value: SortMode.NameAsc },
  { labelKey: 'ext:bookmark.sortMode.nameDesc', value: SortMode.NameDesc },
  { labelKey: 'ext:bookmark.sortMode.createdAsc', value: SortMode.CreatedAsc },
  { labelKey: 'ext:bookmark.sortMode.createdDesc', value: SortMode.CreatedDesc },
] as const
