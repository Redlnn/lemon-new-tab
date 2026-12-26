import type { Ref } from 'vue'
import { unref, watch } from 'vue'

export * from './autoTextIcon'
export * from './verify'
export * from './imageSource'
export { getBuiltinFavicon } from './builtinFavicons'
export {
  clearFaviconCache,
  fetchFaviconWithCache,
  hydrateFaviconCache,
  setFaviconCacheEnabled,
  warmFaviconCache,
} from './faviconFetch'

import { CAP_REMOTE_FAVICONS } from '@/shared/platform/capabilities'

import { getBuiltinFavicon } from './builtinFavicons'
import {
  FAVICON_FETCH_TIMEOUT_MS,
  fetchFaviconWithCache,
  isFaviconCacheHydrating,
  isKnownFaviconFailure,
  loadImageElement,
  markFaviconFetchFailed,
  peekFaviconFromL1,
} from './faviconFetch'
import { createFaviconRequests } from './faviconRequests'

type FaviconDisplayState = 'pending' | 'ready' | 'fallback'

export interface FaviconDisplay {
  src: string
  state: FaviconDisplayState
}

const requestFaviconPreload = CAP_REMOTE_FAVICONS
  ? createFaviconRequests<boolean>(FAVICON_FETCH_TIMEOUT_MS)
  : null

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
 * 返回 favicon 的展示状态。L1 未命中时保持图标位空白，避免兜底文字图标在真实图标到达前闪现。
 */
export function getFaviconDisplay(url: string | Ref<string | null>): Ref<FaviconDisplay> {
  const display = ref<FaviconDisplay>({ src: '', state: 'pending' })
  let seq = 0

  const resolve = async (u: string | null | undefined) => {
    const currentSeq = ++seq
    if (!u) {
      display.value = { src: '', state: 'fallback' }
      return
    }
    if (!CAP_REMOTE_FAVICONS) {
      const builtin = getBuiltinFavicon(u)
      display.value = builtin
        ? { src: builtin, state: 'ready' }
        : { src: '', state: 'fallback' }
      return
    }

    const useCachedFavicon = () => {
      const cached = peekFaviconFromL1(u)
      if (!cached) return false
      display.value = { src: cached, state: 'ready' }
      return true
    }

    if (useCachedFavicon()) return
    if (isKnownFaviconFailure(u)) {
      display.value = { src: '', state: 'fallback' }
      return
    }
    display.value = { src: '', state: 'pending' }

    // 仅在启动阶段 L1 水合进行中时让出两帧，避免水合完成后平白增加 ~33ms 延迟。
    if (isFaviconCacheHydrating()) {
      await waitForAnimationFrames(2)
      if (currentSeq !== seq) return
      if (useCachedFavicon()) return
    }

    const favicon = await fetchFaviconWithCache(u).catch(() => null)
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
      display.value = { src: '', state: 'fallback' }
      return
    }

    requestAnimationFrame(() => {
      if (currentSeq === seq) display.value = { src: favicon, state: 'ready' }
    })
  }

  resolve(unref(url))
  if (isRef(url)) watch(url, resolve)

  return display
}
