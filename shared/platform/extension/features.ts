import { storage } from '#imports'
// 由于 wxt/browser 缺少火狐的 topSites 类型定义，直接用官方的 webextension-polyfill
import polyfillBrowser from 'webextension-polyfill'
import { browser } from 'wxt/browser'

import { warmBookmarkCache as warmExtensionBookmarkCache } from '@/shared/bookmarks/cacheBridge'
import {
  requestExtensionUpdateNotice as requestRawExtensionUpdateNotice,
  subscribeExtensionUpdateAvailable as subscribeRawExtensionUpdateAvailable,
} from '@/shared/extensionUpdate'

import type {
  BookmarkCreateResult,
  BrowserHistoryItem,
  ExtensionUpdateNoticeType,
  TopSiteItem,
} from '../types'

import { IS_CHROMIUM, IS_FIREFOX } from './runtime'

export function warmBookmarkCache(): Promise<void> {
  return warmExtensionBookmarkCache()
}

export async function createBrowserBookmark(
  title: string,
  url: string,
): Promise<BookmarkCreateResult> {
  const res = await browser.bookmarks.search({ url })
  if (res.length !== 0) return { status: 'existing' }

  const created = await browser.bookmarks.create({ title, url })
  if (!created.parentId) return { status: 'created', folderTitle: null }
  const nodes = await browser.bookmarks.get(created.parentId)
  return { status: 'created', folderTitle: nodes[0]?.title ?? null }
}

export async function fetchPlatformTopSites(): Promise<TopSiteItem[]> {
  if (IS_CHROMIUM) {
    return await polyfillBrowser.topSites.get()
  }
  if (IS_FIREFOX) {
    return await polyfillBrowser.topSites.get({ includeFavicon: true })
  }
  throw new Error('Unsupported browser')
}

export async function searchBrowserHistory(
  text: string,
  maxResults = 20,
): Promise<BrowserHistoryItem[]> {
  return await browser.history.search({ text, startTime: 0, maxResults })
}

export function hasAllHostPermission(): Promise<boolean> {
  return browser.permissions.contains({ origins: ['*://*/*'] }).catch(() => false)
}

export function hasHostPermission(origins: string[]): Promise<boolean> {
  return browser.permissions.contains({ origins }).catch(() => false)
}

export function hasHistoryPermission(): Promise<boolean> {
  return browser.permissions.contains({ permissions: ['history'] }).catch(() => false)
}

export function requestHistoryPermission(): Promise<boolean> {
  return browser.permissions.request({ permissions: ['history'] })
}

export function subscribePermissionChanges(
  onAdded: (permissions?: string[]) => void,
  onRemoved: (permissions?: string[]) => void,
): () => void {
  const handleAdded = (change: { permissions?: string[] }) => onAdded(change.permissions)
  const handleRemoved = (change: { permissions?: string[] }) => onRemoved(change.permissions)
  browser.permissions.onAdded.addListener(handleAdded)
  browser.permissions.onRemoved.addListener(handleRemoved)
  return () => {
    browser.permissions.onAdded.removeListener(handleAdded)
    browser.permissions.onRemoved.removeListener(handleRemoved)
  }
}

export async function fetchChromiumNativeFavicon(pageUrl: string): Promise<Blob | null> {
  if (!IS_CHROMIUM) return null
  try {
    const apiUrl = new URL(chrome.runtime.getURL('/_favicon/'))
    apiUrl.searchParams.set('pageUrl', pageUrl)
    apiUrl.searchParams.set('size', '128')
    const resp = await fetch(apiUrl.toString())
    if (!resp.ok) return null
    const blob = await resp.blob()
    return blob.size > 0 ? blob : null
  } catch {
    return null
  }
}

export function requestExtensionUpdateNotice(): Promise<ExtensionUpdateNoticeType> {
  return requestRawExtensionUpdateNotice()
}

export function subscribeExtensionUpdateAvailable(onAvailable: () => void): () => void {
  return subscribeRawExtensionUpdateAvailable(onAvailable)
}

export function getRetiredCloudSnapshot(): Promise<Record<string, unknown>> {
  return storage.snapshot('sync')
}

export function clearRetiredCloudStorage(): Promise<void> {
  return storage.clear('sync')
}

export function clearRetiredLocalSyncMeta(): Promise<void> {
  return storage.removeItem('local:syncMeta')
}
