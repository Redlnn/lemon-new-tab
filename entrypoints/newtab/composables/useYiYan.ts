import { CAP_YIYAN } from '@/shared/platform/capabilities'
import { useSettingsStore } from '@/shared/settings'

import { useFocusState } from '@newtab/composables/useFocus'
import { runAfterFirstPaint } from '@newtab/shared/schedule'
import { stableViewportHeight } from '@newtab/shared/viewport'
import { getYiyanCache, isCacheFresh, setYiyanCache, yiyanProviders } from '@newtab/shared/yiyan'

export function useYiYan() {
  const focusStore = useFocusState()
  const settings = useSettingsStore()

  const yiyan = ref<string>()
  const yiyanOrigin = ref<string>()
  let requestVersion = 0
  const invalidate = () => {
    requestVersion++
  }
  watch(() => settings.yiyan.provider, invalidate, { flush: 'sync' })
  onUnmounted(invalidate)

  const load = async () => {
    if (!CAP_YIYAN) return
    const version = ++requestVersion
    const isCurrent = () => version === requestVersion && CAP_YIYAN && settings.yiyan.enabled
    try {
      if (settings.yiyan.provider === 'custom') {
        const lines = settings.yiyan.customLines
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l.length > 0)
        if (lines.length === 0) return
        const line = lines[Math.floor(Math.random() * lines.length)]
        if (line === undefined) return
        yiyan.value = line.replace(/\\n/g, '\n')
        yiyanOrigin.value = undefined
        return
      }

      const { provider } = settings.yiyan
      const cache = await getYiyanCache()
      if (!isCurrent()) return
      const canUseCache = cache?.provider === provider && Boolean(cache.res?.yiyan)

      // 先展示最近一次可用内容；即使需要刷新，也推迟到首屏后，避免启动时阻塞布局。
      if (canUseCache) {
        yiyan.value = cache.res.yiyan
        yiyanOrigin.value = cache.res.yiyanOrigin
      }

      if (canUseCache && isCacheFresh(cache)) {
        return
      }

      const refresh = async () => {
        if (!isCurrent()) return
        const res = await yiyanProviders[provider].load()
        if (!isCurrent() || !res.yiyan) return
        yiyan.value = res.yiyan
        yiyanOrigin.value = res.yiyanOrigin
        await setYiyanCache(provider, res)
      }

      runAfterFirstPaint(refresh)
    } catch (err) {
      console.error('YiYan load error', err)
    }
  }

  const isEnabled = computed(() => {
    if (!yiyan.value) return false
    const bottomDock = settings.dock.enabled && !settings.dock.replaceQuickLinks
    const extraDockHeight = bottomDock ? Math.max(0, settings.dock.iconSize - 40) : 0
    if (settings.yiyan.alwaysShow) {
      if (settings.quickLinks.useScroll) {
        return true
      }

      if (focusStore.isFocused) {
        return stableViewportHeight.value > 500
      }

      // 同时开启快速导航与底部 Dock 时需要更高视口，并随 Dock 图标尺寸增高阈值避免重叠
      const minHeight = (settings.quickLinks.enabled && bottomDock ? 760 : 700) + extraDockHeight
      return stableViewportHeight.value >= minHeight
    } else {
      return focusStore.isFocused && stableViewportHeight.value > 500
    }
  })

  return { yiyan, yiyanOrigin, load, isEnabled }
}
