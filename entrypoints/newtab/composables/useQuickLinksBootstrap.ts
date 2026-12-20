import { getLocalValues } from '@platform/storage'

import { CAP_TOP_SITES } from '@/shared/platform/capabilities'
import { useQuickLinksStore } from '@/shared/quickLinks'
import { useSettingsStore } from '@/shared/settings'

import { getTopSites } from '@newtab/components/QuickLinks/utils/topSites'

export function useQuickLinksBootstrap() {
  const settings = useSettingsStore()
  const quickLinksStore = useQuickLinksStore()
  const quickLinksReady = ref(false)
  const quickLinksSettled = ref(false)
  let initTask: Promise<void> | null = null

  const shouldLoadTopSites = () =>
    CAP_TOP_SITES &&
    ((settings.quickLinks.enabled && settings.quickLinks.topSites) ||
      (settings.dock.enabled && settings.dock.topSites))

  const loadTopSites = async (force = false) => {
    if (!CAP_TOP_SITES || !shouldLoadTopSites()) return
    await getTopSites(force).catch((error) => {
      console.warn('[quick-links] Failed to load top sites:', error)
    })
  }

  const initialize = async () => {
    if (quickLinksReady.value) return
    if (initTask) return await initTask

    initTask = (async () => {
      // 与快捷链接存储并行读取，避免等待 Top Sites 增加初始化耗时。
      const topSitesTask = loadTopSites()
      const legacy = await getLocalValues(['quickLinks', 'bookmark'])
      await quickLinksStore.init()
      // 仅没有任何历史快速导航存储的新安装才注入，删除入口后不会再次出现。
      if (!legacy.quickLinks && !legacy.bookmark && quickLinksStore.items.length === 0) {
        await quickLinksStore.setBuiltInAppEnabled('note', true)
      }
      await topSitesTask
      quickLinksReady.value = true
    })()

    try {
      await initTask
    } finally {
      quickLinksSettled.value = true
      initTask = null
    }
  }

  watch(
    () => settings.quickLinks.enabled || settings.dock.enabled,
    (enabled) => {
      if (!enabled) return
      void initialize().catch((error) => {
        console.error('[quick-links] Failed to initialize:', error)
      })
    },
    { immediate: true },
  )

  if (CAP_TOP_SITES) {
    watch(shouldLoadTopSites, (enabled, wasEnabled) => {
      if (quickLinksReady.value && enabled && !wasEnabled) {
        loadTopSites(true)
      }
    })
  }

  return {
    quickLinksReady: readonly(quickLinksReady),
    quickLinksSettled: readonly(quickLinksSettled),
  }
}
