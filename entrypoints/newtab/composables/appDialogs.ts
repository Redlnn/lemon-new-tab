import { inject, ref, shallowReactive, type InjectionKey } from 'vue'

import { CAP_BOOKMARKS } from '@/shared/platform/capabilities'
import type { QuickLinkTarget } from '@/shared/quickLinks'

export type QuickLinkDialogRequest =
  | { mode: 'add'; groupId?: string; fromFolder?: boolean }
  | { mode: 'edit'; target: QuickLinkTarget }
export interface QuickLinkGroupSelectOptions {
  title?: string
  currentGroupId?: string
  getHint?: (groupId: string) => string
}
export interface QuickLinkGroupSelectRequest extends QuickLinkGroupSelectOptions {
  id: number
}
type DialogRequests = {
  settings: undefined
  changelog: undefined
  faq: undefined
  about: undefined
  searchEngines: undefined
  background: undefined
  bookmark: undefined
  note: undefined
  todo: undefined
  pomodoro: undefined
  timer: undefined
  countdown: undefined
  builtinApps: undefined
  quickLink: QuickLinkDialogRequest
}
export type AppDialogName = keyof DialogRequests
export type SimpleDialogName = Exclude<AppDialogName, 'quickLink'>
type OpenArgs = {
  [K in AppDialogName]: DialogRequests[K] extends undefined
    ? [name: K]
    : [name: K, request: DialogRequests[K]]
}[AppDialogName]

/** 只创建被打开过的状态；关闭保留实例，各弹窗互不排斥。 */
export function createAppDialogs() {
  const states = shallowReactive<Partial<Record<AppDialogName, { visible: boolean }>>>({})
  const quickLink = shallowReactive<{ request: QuickLinkDialogRequest | null }>({ request: null })
  const groupSelect = shallowReactive<{ request: QuickLinkGroupSelectRequest | null }>({
    request: null,
  })
  const groupSelectMounted = ref(false)
  let groupSelectSeq = 0
  let resolveGroupSelect: ((groupId: string | null) => void) | null = null
  const launchpadVisible = ref(false)
  let prefetcher: ((name: AppDialogName) => void) | null = null
  const open = (...[name, request]: OpenArgs) => {
    if (name === 'bookmark' && !CAP_BOOKMARKS) return
    if (name === 'quickLink') quickLink.request = request
    states[name] = { visible: true }
  }
  const close = (name: AppDialogName) => {
    if (states[name]) states[name] = { visible: false }
  }
  const reset = (name: AppDialogName) => {
    delete states[name]
  }
  const selectQuickLinkGroup = (options?: QuickLinkGroupSelectOptions): Promise<string | null> => {
    resolveGroupSelect?.(null)
    groupSelectMounted.value = true
    groupSelect.request = { ...options, id: ++groupSelectSeq }
    return new Promise((resolve) => {
      resolveGroupSelect = resolve
    })
  }
  const finishGroupSelect = (groupId: string | null) => {
    const resolve = resolveGroupSelect
    resolveGroupSelect = null
    groupSelect.request = null
    resolve?.(groupId)
  }
  const resetGroupSelect = () => {
    groupSelectMounted.value = false
    finishGroupSelect(null)
  }
  const setPrefetcher = (fn: ((name: AppDialogName) => void) | null) => {
    prefetcher = fn
  }
  const prefetch = (name: AppDialogName) => {
    prefetcher?.(name)
  }
  return {
    states,
    quickLink,
    groupSelect,
    groupSelectMounted,
    launchpadVisible,
    open,
    close,
    reset,
    selectQuickLinkGroup,
    finishGroupSelect,
    resetGroupSelect,
    setPrefetcher,
    prefetch,
  }
}
export const APP_DIALOGS: InjectionKey<ReturnType<typeof createAppDialogs>> = Symbol('appDialogs')
export function useAppDialogs() {
  const dialogs = inject(APP_DIALOGS)
  if (!dialogs) throw new Error('App dialog host is missing')
  return dialogs
}
