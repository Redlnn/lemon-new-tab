import type { Ref } from 'vue'

import {
  buildAutoTextIconPresentation,
  getFaviconDisplay,
  resolveDisplayImageUrl,
  type AutoTextIconPresentation,
  type FaviconDisplay,
} from '@/shared/media'

interface CustomEngine {
  id: string
  name?: string
  url: string
  icon?: string
}

export interface ResolvedEngineIcon {
  src: string | null
  autoTextIcon: AutoTextIconPresentation | null
}

/**
 * 返回用于解析自定义搜索引擎图标的稳定组合函数。
 * 每个组件调用一次；优先使用自定义图片，其次站点 favicon，不可用时回退自动配色文字图标。
 */
export function useCustomEngineFavicon() {
  const displayRefMap = new Map<string, Ref<FaviconDisplay>>()

  const resolveCustomEngineIcon = (engine: CustomEngine): ResolvedEngineIcon => {
    const customIcon = resolveDisplayImageUrl(engine.icon)
    if (customIcon) return { src: customIcon, autoTextIcon: null }

    const cacheKey = `${engine.id}:${engine.url}`
    let displayRef = displayRefMap.get(cacheKey)
    if (!displayRef) {
      displayRef = getFaviconDisplay(engine.url)
      displayRefMap.set(cacheKey, displayRef)
    }

    const display = displayRef.value
    if (display.state === 'ready' && display.src) {
      return { src: display.src, autoTextIcon: null }
    }
    if (display.state === 'fallback') {
      return {
        src: null,
        autoTextIcon: buildAutoTextIconPresentation(engine.url, engine.name),
      }
    }
    return { src: null, autoTextIcon: null }
  }

  return { resolveCustomEngineIcon }
}
