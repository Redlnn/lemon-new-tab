import i18next from 'i18next'

import { version } from '@/package.json'

import type { IncognitoOpenResult, OpenUrlMode } from '../types'

import { broadcastWebAppReload, suspendWebWrites } from './controlChannel'

export const IS_CHROME: boolean = false
export const IS_FIREFOX: boolean = false
export const IS_CHROMIUM: boolean = false
export const MANIFEST_VERSION: 2 | 3 | null = null

export function getAppVersion(): string {
  return version
}

export function getDefaultUiLanguage(): string {
  if (typeof navigator === 'undefined') return 'en'
  return navigator.languages?.[0] || navigator.language || 'en'
}

export function getAppName(): string {
  return i18next.t('web:app.name', { defaultValue: 'Lemon New Tab' })
}

export function createPlatformWorker(workerUrl: string): Worker {
  return new Worker(workerUrl, import.meta.env.DEV ? { type: 'module' } : undefined)
}

/** 广播重载同源其他标签页，并挂起本页写入后交由调用方重载当前页。 */
export async function reloadAppInstances(): Promise<boolean> {
  suspendWebWrites()
  broadcastWebAppReload()
  return false
}

export function subscribeWindowFocus(onChange: (focused: boolean) => void): () => void {
  const report = () => {
    onChange(document.visibilityState === 'visible' && document.hasFocus())
  }
  const onFocus = () => {
    onChange(document.visibilityState === 'visible')
  }

  window.addEventListener('focus', onFocus)
  window.addEventListener('blur', report)
  window.addEventListener('pageshow', report)
  window.addEventListener('pointerdown', report, { capture: true, passive: true })
  document.addEventListener('visibilitychange', report)
  report()

  return () => {
    window.removeEventListener('focus', onFocus)
    window.removeEventListener('blur', report)
    window.removeEventListener('pageshow', report)
    window.removeEventListener('pointerdown', report, { capture: true })
    document.removeEventListener('visibilitychange', report)
  }
}

export const openBrowserInternalUrl: (
  url: string,
  mode?: OpenUrlMode,
) => Promise<boolean> = async () => false

export const openUrlInNewWindow: (url: string) => Promise<void> = async () => {}

export const openUrlInIncognito: (url: string) => Promise<IncognitoOpenResult> = async () =>
  'unavailable'

let webOnlyStylesTask: Promise<void> | null = null

/** 仅网页版按需加载专属弹窗与提示样式，避免进入扩展产物和网页首屏预加载。 */
export function ensureWebOnlyStyles(): Promise<void> {
  if (!webOnlyStylesTask) {
    webOnlyStylesTask = import('@newtab/styles/webOnly.css')
      .then(() => undefined)
      .catch(() => {
        webOnlyStylesTask = null
      })
  }
  return webOnlyStylesTask
}
