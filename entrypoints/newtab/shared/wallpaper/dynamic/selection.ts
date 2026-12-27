import { computed, ref } from 'vue'

import {
  BgType,
  DynamicBgCategory,
  getDynamicBgTypesByCategory,
  isDynamicBgType,
  type DynamicBgType,
} from '@/shared/enums'
import { useSettingsStore } from '@/shared/settings'

function pickRandomDynamicType(
  scope: DynamicBgCategory = DynamicBgCategory.All,
  excluded?: ReadonlySet<DynamicBgType>,
): DynamicBgType | null {
  const pool = getDynamicBgTypesByCategory(scope)
  const candidates = excluded?.size ? pool.filter((type) => !excluded.has(type)) : pool
  if (!candidates.length) return null
  return candidates[Math.floor(Math.random() * candidates.length)]!
}

function readInitialDynamicScene(): DynamicBgType | null {
  if (typeof window === 'undefined') return null
  const candidate = (window as Window & { __LEMON_INITIAL_DYNAMIC_SCENE__?: unknown })
    .__LEMON_INITIAL_DYNAMIC_SCENE__
  return typeof candidate === 'string' && isDynamicBgType(candidate as BgType)
    ? (candidate as DynamicBgType)
    : null
}

// 页面内状态不写入共享设置，每个新标签页各自选择场景。
// 优先复用 theme-init.js 在首帧前抽中的场景，确保启动瞬间的状态栏着色与实际壁纸一致。
const sessionScene = ref<DynamicBgType>(readInitialDynamicScene() ?? pickRandomDynamicType()!)
const failed = new Set<DynamicBgType>()
const fallbackNone = ref(false)
let syncedInitialScope = false

export function useDynamicSelection() {
  const settings = useSettingsStore()

  // 首次读取设置时若本地无首帧 hint（如跨设备同步后首启）且初始随机场景不在所选范围内，纠正到范围内。
  if (
    !syncedInitialScope &&
    settings.background.dynamic.random &&
    isDynamicBgType(settings.background.bgType)
  ) {
    syncedInitialScope = true
    const pool = getDynamicBgTypesByCategory(settings.background.dynamic.randomScope)
    if (!pool.includes(sessionScene.value)) {
      const next = pickRandomDynamicType(settings.background.dynamic.randomScope)
      if (next) sessionScene.value = next
    }
  }

  // settings.background.bgType 始终作为是否启用动态壁纸的单一事实来源；
  // 页面内状态仅在启用随机动态壁纸时决定本标签页展示的场景。
  const current = computed<BgType>(() => {
    const { bgType } = settings.background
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
    const next = pickRandomDynamicType(settings.background.dynamic.randomScope)
    if (next) select(next)
  }

  const setRandom = (enabled: boolean) => {
    const activeType = current.value
    failed.clear()
    fallbackNone.value = false
    if (isDynamicBgType(activeType)) {
      if (enabled) {
        const pool = getDynamicBgTypesByCategory(settings.background.dynamic.randomScope)
        sessionScene.value = pool.includes(activeType)
          ? activeType
          : (pickRandomDynamicType(settings.background.dynamic.randomScope) ?? activeType)
      } else {
        settings.background.bgType = activeType
      }
    }
    settings.background.dynamic.random = enabled
  }

  const setRandomScope = (scope: DynamicBgCategory) => {
    settings.background.dynamic.randomScope = scope
    failed.clear()
    fallbackNone.value = false
    if (settings.background.dynamic.random && isDynamicBgType(settings.background.bgType)) {
      const pool = getDynamicBgTypesByCategory(scope)
      if (!pool.includes(sessionScene.value)) {
        const next = pickRandomDynamicType(scope)
        if (next) sessionScene.value = next
      }
    }
  }

  const retry = (type: DynamicBgType) => {
    failed.add(type)
    const next =
      pickRandomDynamicType(settings.background.dynamic.randomScope, failed) ??
      pickRandomDynamicType(DynamicBgCategory.All, failed)
    if (next) {
      sessionScene.value = next
      fallbackNone.value = false
      return true
    }
    failed.clear()
    fallbackNone.value = true
    return false
  }

  return { current, select, selectRandom, setRandom, setRandomScope, retry }
}
