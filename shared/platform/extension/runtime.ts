import { browser } from 'wxt/browser'

import { isBrowserInternalUrl } from '@/shared/url'

import type { IncognitoOpenResult, OpenUrlMode } from '../types'

export const IS_CHROME = Boolean(import.meta.env.CHROME)
export const IS_FIREFOX = Boolean(import.meta.env.FIREFOX)
export const IS_CHROMIUM = Boolean(
  import.meta.env.CHROME || import.meta.env.EDGE || import.meta.env.OPERA,
)
export const MANIFEST_VERSION: 2 | 3 | null =
  import.meta.env.MANIFEST_VERSION === 2 || import.meta.env.MANIFEST_VERSION === 3
    ? import.meta.env.MANIFEST_VERSION
    : null

export function getAppVersion(): string {
  return browser.runtime.getManifest().version
}

export function getDefaultUiLanguage(): string {
  return browser.i18n.getUILanguage()
}

export function getAppName(): string {
  return browser.i18n.getMessage('extension_name')
}

/**
 * Chromium 开发态先从扩展自身启动 Worker，再由本地引导脚本加载 Vite 模块。
 * Firefox 可直接加载带 CORS 响应头的 Vite 模块 Worker；经 bootstrap 二次动态导入会失败。
 */
export function createPlatformWorker(workerUrl: string): Worker {
  if (!import.meta.env.DEV) return new Worker(workerUrl)
  if (!IS_CHROMIUM) return new Worker(workerUrl, { type: 'module' })

  const bootstrapUrl = new URL('/dev-worker-bootstrap.js', location.href)
  bootstrapUrl.searchParams.set('url', workerUrl)
  return new Worker(bootstrapUrl, { type: 'module' })
}

let cachedNewtabUrls: Set<string> | null = null

function getNewtabUrls(): Set<string> {
  if (!cachedNewtabUrls) {
    cachedNewtabUrls = new Set([
      browser.runtime.getURL('/newtab.html'),
      'chrome://newtab',
      'chrome://newtab/',
      'edge://newtab',
      'edge://newtab/',
    ])
  }
  return cachedNewtabUrls
}

/** 重载所有已打开的新标签页；单个标签页失败不会阻断其他标签页。 */
export async function reloadAppInstances(): Promise<boolean> {
  const newtabUrls = getNewtabUrls()
  const tabs = await browser.tabs.query({})
  const targetIds = tabs.flatMap(({ id, url }) =>
    id !== undefined && url && newtabUrls.has(url) ? [id] : [],
  )
  const results = await Promise.allSettled(targetIds.map((id) => browser.tabs.reload(id)))
  const failed = results.find((result) => result.status === 'rejected')
  if (failed) throw failed.reason
  return targetIds.length > 0
}

export function subscribeWindowFocus(onChange: (focused: boolean) => void): () => void {
  let windowId: number | undefined
  let disposed = false
  let requestId = 0
  let refreshTimer: ReturnType<typeof setTimeout> | undefined

  const refreshFocus = () => {
    const request = ++requestId
    void Promise.all([browser.windows.getCurrent(), browser.windows.getLastFocused()])
      .then(([currentWindow, focusedWindow]) => {
        if (disposed || request !== requestId || currentWindow.id === undefined) return
        windowId = currentWindow.id
        onChange(Boolean(focusedWindow.focused && focusedWindow.id === windowId))
      })
      .catch((error: unknown) => {
        console.warn('[background] Could not determine browser window focus:', error)
      })
  }

  const scheduleRefresh = () => {
    clearTimeout(refreshTimer)
    // The browser window can finish changing focus after the page's blur event.
    refreshTimer = setTimeout(refreshFocus, 100)
  }

  const onFocusChanged = (focusedWindowId: number) => {
    requestId++
    if (windowId !== undefined) onChange(focusedWindowId === windowId)
    else scheduleRefresh()
  }

  const handleWindowFocus = () => {
    clearTimeout(refreshTimer)
    requestId++
    if (document.visibilityState === 'visible') onChange(true)
    if (windowId === undefined) refreshFocus()
  }

  browser.windows.onFocusChanged.addListener(onFocusChanged)
  window.addEventListener('focus', handleWindowFocus)
  window.addEventListener('blur', scheduleRefresh)
  document.addEventListener('visibilitychange', scheduleRefresh)
  refreshFocus()

  return () => {
    disposed = true
    clearTimeout(refreshTimer)
    browser.windows.onFocusChanged.removeListener(onFocusChanged)
    window.removeEventListener('focus', handleWindowFocus)
    window.removeEventListener('blur', scheduleRefresh)
    document.removeEventListener('visibilitychange', scheduleRefresh)
  }
}

export async function openBrowserInternalUrl(
  url: string,
  mode: OpenUrlMode = 'current-tab',
): Promise<boolean> {
  if (!isBrowserInternalUrl(url)) return false
  try {
    if (mode === 'new-window') {
      await browser.windows.create({ url })
      return true
    }

    const currentTab = await browser.tabs.getCurrent().catch(() => undefined)
    if (mode === 'new-tab' || mode === 'background-tab') {
      await browser.tabs.create({
        url,
        active: mode === 'new-tab',
        ...(currentTab?.index !== undefined ? { index: currentTab.index + 1 } : {}),
        ...(currentTab?.id !== undefined ? { openerTabId: currentTab.id } : {}),
      })
      return true
    }

    if (currentTab?.id !== undefined) {
      await browser.tabs.update(currentTab.id, { url })
    } else {
      await browser.tabs.update({ url })
    }
    return true
  } catch (error) {
    console.warn('[runtime] Failed to open browser internal URL:', url, error)
    return false
  }
}

export async function openUrlInNewWindow(url: string): Promise<void> {
  try {
    await browser.windows.create({ url })
  } catch (error) {
    console.warn('[runtime] Failed to open URL in new window:', url, error)
  }
}

export async function openUrlInIncognito(url: string): Promise<IncognitoOpenResult> {
  if (IS_FIREFOX && !(await browser.extension.isAllowedIncognitoAccess())) {
    return 'permission-denied'
  }

  try {
    await browser.windows.create({ incognito: true, url })
    return 'opened'
  } catch (error) {
    console.warn('[runtime] Failed to open URL in incognito window:', url, error)
    return 'unavailable'
  }
}

export async function ensureWebOnlyStyles(): Promise<void> {}
