import { useTranslation } from 'i18next-vue'

import { CAP_TOP_SITES } from '@/shared/platform/capabilities'
import {
  DEFAULT_QUICK_LINK_GROUP_ID,
  useQuickLinksStore,
  type QuickLink,
} from '@/shared/quickLinks'
import { topSitesFolderKey } from '@/shared/quickLinks/folderViewOrder'
import { useSettingsStore } from '@/shared/settings'

import { showMessage } from '@newtab/shared/feedback'

import { TOP_SITES_DND_GROUP_ID } from './useQuickLinkDnd'
export function useQuickLinkFolders(sites: () => QuickLink[]) {
  const { t } = useTranslation()
  const settings = useSettingsStore()
  const store = useQuickLinksStore()
  const folders = computed(() => {
    const groups = store.groups.filter((g) => g.id !== DEFAULT_QUICK_LINK_GROUP_ID)
    if (CAP_TOP_SITES && settings.quickLinks.topSitesFolder && sites().length) {
      groups.push({
        id: TOP_SITES_DND_GROUP_ID,
        name: t('quickLinks.groups.topSites'),
        items: sites(),
      })
    }
    return groups
  })

  const folder = ref<string>()
  watchEffect(() => {
    const id = folder.value
    if (
      id &&
      (id === TOP_SITES_DND_GROUP_ID
        ? !settings.quickLinks.topSitesFolder || !sites().length
        : !store.getGroup(id))
    )
      folder.value = undefined
  })
  const visibleOrder = computed(() =>
    settings.quickLinks.topSitesFolder && sites().length
      ? store.currentFolderOrder
      : store.currentFolderOrder.filter((k) => k !== topSitesFolderKey),
  )
  const positions = computed(() => new Map(visibleOrder.value.map((key, i) => [key, i])))
  const rootItemCount = computed(
    () =>
      (store.getGroup(DEFAULT_QUICK_LINK_GROUP_ID)?.items.length ?? 0) +
      folders.value.length +
      (settings.quickLinks.topSitesFolder ? 0 : sites().length),
  )
  const move = async (key: string, slot: number) => {
    const keys = visibleOrder.value
    const from = positions.value.get(key)
    if (slot < 0 || slot > keys.length || from === undefined || from === slot || from + 1 === slot)
      return
    const next = keys.filter((k) => k !== key)
    next.splice(slot > from ? slot - 1 : slot, 0, key)
    let i = 0
    try {
      await store.reorderFolderView(
        store.currentFolderOrder.map((k) => (positions.value.has(k) ? next[i++]! : k)),
      )
    } catch (error) {
      console.error('[quick-links] Failed to persist folder order:', error)
      void showMessage.error(t('quickLinks.reorderFailed'))
    }
  }
  return { folder, folders, visibleOrder, positions, rootItemCount, move }
}
