import { openBrowserInternalUrl } from '@platform/runtime'

import { IS_WEB } from '@/shared/platform/capabilities'
import type { OpenUrlMode } from '@/shared/platform/types'
import { isBrowserInternalUrl, isValidUrl } from '@/shared/url'

function resolveClickOpenMode(event: MouseEvent, openInNewTab?: boolean): OpenUrlMode | null {
  if (event.type === 'auxclick') {
    if (event.button !== 1) return null
    return event.shiftKey ? 'new-tab' : 'background-tab'
  }
  if (event.button !== 0 || event.altKey) return null
  if (event.ctrlKey || event.metaKey) {
    return event.shiftKey ? 'new-tab' : 'background-tab'
  }
  if (event.shiftKey) return 'new-window'
  return openInNewTab ? 'new-tab' : 'current-tab'
}

const handledBrowserInternalClicks = new WeakSet<MouseEvent>()

export function isBrowserInternalLinkClickHandled(event: MouseEvent): boolean {
  return handledBrowserInternalClicks.has(event)
}

/**
 * 拦截扩展环境下的浏览器内部协议链接点击，并转交 Tabs / Windows API 打开。
 * 普通网页链接与外部应用协议均保持原生 <a> 导航行为。
 */
export function tryHandleBrowserInternalLinkClick(
  event: MouseEvent,
  url: string | undefined,
  options?: { openInNewTab?: boolean },
): boolean {
  if (IS_WEB || event.defaultPrevented || !url || !isBrowserInternalUrl(url)) return false
  const mode = resolveClickOpenMode(event, options?.openInNewTab)
  if (!mode) return false
  event.preventDefault()
  handledBrowserInternalClicks.add(event)
  void openBrowserInternalUrl(url, mode)
  return true
}

/** 统一按当前/新标签页打开链接；扩展环境下自动通过 Tabs API 打开浏览器内部协议。 */
export function openLinkUrl(url: string, target: '_blank' | '_self'): void {
  if (!isValidUrl(url)) return
  if (!IS_WEB && isBrowserInternalUrl(url)) {
    void openBrowserInternalUrl(url, target === '_blank' ? 'new-tab' : 'current-tab')
    return
  }
  window.open(url, target, target === '_blank' ? 'noopener,noreferrer' : undefined)
}
