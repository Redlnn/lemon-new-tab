// 搜索框聚焦状态（由 App.vue provide，搜索框及相关组件 inject）
export interface FocusState {
  isFocused: boolean
  focus: () => void
  blur: () => void
}
export const FOCUS_STATE: InjectionKey<FocusState> = Symbol('focusState')

// 获取当前快速导航分组，用于书签添加时预选目标分组
export const GET_ACTIVE_QUICK_LINK_GROUP_ID: InjectionKey<() => string> = Symbol(
  'getActiveQuickLinkGroupId',
)

// 快速导航编辑模式状态（由 App.vue provide，QuickLinks 写入，YiYan 等组件读取）
export const QUICK_LINKS_EDITING: InjectionKey<Ref<boolean>> = Symbol('quickLinksEditing')

// 书签激活状态映射：depth -> 激活节点 id 列表
export const BOOKMARK_ACTIVE_MAP: InjectionKey<Ref<Record<number, string[]>>> =
  Symbol('bookmarkActiveMap')
