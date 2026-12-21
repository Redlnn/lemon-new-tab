import { computed, ref } from 'vue'

import { BgType, DYNAMIC_BG_TYPES, isDynamicBgType, type DynamicBgType } from '@/shared/enums'
import { useSettingsStore } from '@/shared/settings'

function pickRandomDynamicType(excluded?: ReadonlySet<DynamicBgType>): DynamicBgType | null {
  const candidates = excluded?.size
    ? DYNAMIC_BG_TYPES.filter((type) => !excluded.has(type))
    : DYNAMIC_BG_TYPES
  if (!candidates.length) return null
  return candidates[Math.floor(Math.random() * candidates.length)]!
}

// 页面内状态不写入共享设置，每个新标签页各自选择场景。
const sessionScene = ref<DynamicBgType>(pickRandomDynamicType()!)
const failed = new Set<DynamicBgType>()
const fallbackNone = ref(false)

export function useDynamicSelection() {
  const settings = useSettingsStore()

  // settings.background.bgType 始终作为是否启用动态壁纸的单一事实来源；
  // 页面内状态仅在启用随机动态壁纸时决定本标签页展示的场景。
  const current = computed<BgType>(() => {
    const bgType = settings.background.bgType
    if (!isDynamicBgType(bgType)) return bgType
    if (!settings.background.dynamic.random) return bgType
    if (fallbackNone.value) return BgType.None
    return sessionScene.value
  })

  const select = (type: DynamicBgType) => {
    failed.clear()
    fallbackNone.value = false
    sessionScene.value = type
    if (!settings.background.dynamic.random || !isDynamicBgType(settings.background.bgType)) {
      settings.background.bgType = type
    }
  }

  const selectRandom = () => {
    const next = pickRandomDynamicType()
    if (next) select(next)
  }

  const setRandom = (enabled: boolean) => {
    const activeType = current.value
    failed.clear()
    fallbackNone.value = false
    if (isDynamicBgType(activeType)) {
      if (enabled) sessionScene.value = activeType
      else settings.background.bgType = activeType
    }
    settings.background.dynamic.random = enabled
  }

  const retry = (type: DynamicBgType) => {
    failed.add(type)
    const next = pickRandomDynamicType(failed)
    if (next) {
      sessionScene.value = next
      fallbackNone.value = false
      return true
    }
    failed.clear()
    fallbackNone.value = true
    return false
  }

  return { current, select, selectRandom, setRandom, retry }
}
