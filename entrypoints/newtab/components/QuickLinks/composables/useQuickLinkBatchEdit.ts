import { useQuickLinksStore } from '@/shared/quickLinks'

import { useAppDialogs } from '@newtab/composables/appDialogs'

import { removeQuickLink } from '../utils/quickLink'

export function useQuickLinkBatchEdit(refresh: () => Promise<void> | void) {
  const active = ref(false)
  const store = useQuickLinksStore()
  const dialogs = useAppDialogs()
  const edit = (event: MouseEvent, id?: string) => {
    if (!active.value || !id) return false
    event.preventDefault()
    const target = store.findQuickLinkTargetById(id)
    if (target !== null) dialogs.open('quickLink', { mode: 'edit', target })
    return true
  }
  const remove = async (id: string) => {
    const target = store.findQuickLinkTargetById(id)
    if (target !== null) await removeQuickLink(target, store, refresh)
  }
  return { active, edit, remove }
}
