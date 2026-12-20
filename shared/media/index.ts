import type { Ref } from 'vue'
import { unref, watch } from 'vue'

export * from './verify'
export * from './imageSource'
export { getBuiltinFavicon } from './builtinFavicons'
export {
  clearFaviconCache,
  fetchFaviconWithCache,
  hydrateFaviconCache,
  markFaviconFetchFailed,
  setFaviconCacheEnabled,
  warmFaviconCache,
} from './faviconFetch'

import { platformCapabilities } from '@/shared/platform/capabilities'

import { getBuiltinFavicon } from './builtinFavicons'
import {
  fetchFaviconWithCache,
  isFaviconCacheHydrating,
  loadImageElement,
  markFaviconFetchFailed,
  peekFaviconFromL1,
} from './faviconFetch'
import { createFaviconRequests } from './faviconRequests'
import { DEFAULT_FAVICON_URL } from './imageSource'

export function getFaviconURL(url: string | Ref<string | null>): Ref<string> {
  const iconUrl = ref(DEFAULT_FAVICON_URL)
  let seq = 0

  const resolve = (u: string | null | undefined) => {
    const currentSeq = ++seq
    if (!u) {
      iconUrl.value = DEFAULT_FAVICON_URL
      return
    }
    if (__LEMON_IS_WEB__) {
      iconUrl.value = getBuiltinFavicon(u) ?? DEFAULT_FAVICON_URL
      return
    }
    // 同步检查 L1 缓存：有则直接复用，避免翻页等场景中组件重建时出现图标闪烁；
    // 无则重置为占位图，等待异步获取完成后再更新
    iconUrl.value = peekFaviconFromL1(u) ?? DEFAULT_FAVICON_URL
    if (!platformCapabilities.remoteFavicons) return

    fetchFaviconWithCache(u)
      .then((data) => {
        if (!data) return
        requestAnimationFrame(() => {
          if (currentSeq === seq) iconUrl.value = data
        })
      })
      .catch(() => {})
  }

  const initial = unref(url)
  resolve(initial)

  if (isRef(url)) {
    watch(url, (v) => resolve(v))
  }

  return iconUrl
}

export function createFaviconUrlResolver() {
  const faviconRefMap = new Map<string, Ref<string>>()

  return (url: string, cacheKey = url): string => {
    if (!faviconRefMap.has(cacheKey)) {
      faviconRefMap.set(cacheKey, getFaviconURL(url))
    }
    return faviconRefMap.get(cacheKey)!.value
  }
}

export type FaviconDisplayState = 'pending' | 'ready' | 'fallback'

export interface FaviconDisplay {
  src: string
  state: FaviconDisplayState
}

const requestFaviconPreload = __LEMON_IS_WEB__ ? null : createFaviconRequests<boolean>(5_000)

function waitForAnimationFrames(count: number): Promise<void> {
  return new Promise((resolve) => {
    const next = () => {
      if (count-- <= 1) {
        resolve()
        return
      }
      requestAnimationFrame(next)
    }
    requestAnimationFrame(next)
  })
}

/**
 * 返回 favicon 的展示状态。L1 未命中时保持图标位空白，避免默认图标在真实图标到达前闪现。
 */
export function getFaviconDisplay(
  url: string | Ref<string | null>,
  allowChromiumNativeFallback: boolean | Ref<boolean> = false,
): Ref<FaviconDisplay> {
  const display = ref<FaviconDisplay>({ src: '', state: 'pending' })
  let seq = 0

  const resolve = async (u: string | null | undefined) => {
    const currentSeq = ++seq
    if (!u) {
      display.value = { src: DEFAULT_FAVICON_URL, state: 'fallback' }
      return
    }
    if (__LEMON_IS_WEB__) {
      const builtin = getBuiltinFavicon(u)
      display.value = builtin
        ? { src: builtin, state: 'ready' }
        : { src: DEFAULT_FAVICON_URL, state: 'fallback' }
      return
    }

    const useCachedFavicon = () => {
      const cached = peekFaviconFromL1(u)
      if (!cached) return false
      display.value = { src: cached, state: 'ready' }
      return true
    }

    if (useCachedFavicon()) return
    if (!platformCapabilities.remoteFavicons) {
      display.value = { src: DEFAULT_FAVICON_URL, state: 'fallback' }
      return
    }
    display.value = { src: '', state: 'pending' }

    // 仅在启动阶段 L1 水合进行中时让出两帧，避免水合完成后平白增加 ~33ms 延迟。
    if (isFaviconCacheHydrating()) {
      await waitForAnimationFrames(2)
      if (currentSeq !== seq) return
      if (useCachedFavicon()) return
    }

    const favicon = await fetchFaviconWithCache(u, unref(allowChromiumNativeFallback)).catch(
      () => null,
    )
    if (currentSeq !== seq) return
    const loaded =
      favicon && requestFaviconPreload
        ? await requestFaviconPreload(favicon, (signal) =>
            loadImageElement(favicon, signal, { decode: true }),
          )
        : undefined
    if (currentSeq !== seq) return
    if (!favicon || !loaded) {
      if (loaded === false) markFaviconFetchFailed(u)
      display.value = { src: DEFAULT_FAVICON_URL, state: 'fallback' }
      return
    }

    requestAnimationFrame(() => {
      if (currentSeq === seq) display.value = { src: favicon, state: 'ready' }
    })
  }

  resolve(unref(url))
  if (isRef(url)) watch(url, resolve)
  if (!__LEMON_IS_WEB__ && isRef(allowChromiumNativeFallback)) {
    watch(allowChromiumNativeFallback, () => resolve(unref(url)))
  }

  return display
}
