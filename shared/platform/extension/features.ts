// 由于 wxt/browser 缺少火狐的 topSites 类型定义，直接用官方的 webextension-polyfill
import polyfillBrowser from 'webextension-polyfill'

import { storage } from '#imports'
import { browser } from 'wxt/browser'

import { warmBookmarkCache as warmExtensionBookmarkCache } from '@/shared/bookmarks/cacheBridge'
import {
  requestExtensionUpdateNotice as requestRawExtensionUpdateNotice,
  subscribeExtensionUpdateAvailable as subscribeRawExtensionUpdateAvailable,
} from '@/shared/extensionUpdate'

import type {
  BookmarkCreateResult,
  BrowserBookmarkItem,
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

export async function searchBrowserBookmarks(query: string): Promise<BrowserBookmarkItem[]> {
  return await browser.bookmarks.search(query)
}

export function subscribeBookmarkChanges(onChange: () => void): () => void {
  const handleChange = () => onChange()
  browser.bookmarks.onCreated.addListener(handleChange)
  browser.bookmarks.onRemoved.addListener(handleChange)
  browser.bookmarks.onChanged.addListener(handleChange)
  browser.bookmarks.onMoved.addListener(handleChange)
  browser.bookmarks.onImportEnded?.addListener(handleChange)
  return () => {
    browser.bookmarks.onCreated.removeListener(handleChange)
    browser.bookmarks.onRemoved.removeListener(handleChange)
    browser.bookmarks.onChanged.removeListener(handleChange)
    browser.bookmarks.onMoved.removeListener(handleChange)
    browser.bookmarks.onImportEnded?.removeListener(handleChange)
  }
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

const CHROMIUM_DEFAULT_FAVICON_PROBE_URL = 'https://__lemon_default_favicon_probe__.invalid/'
let cachedDefaultFaviconProbe: { dark: boolean; bytes: Uint8Array | null } | null = null
let pendingDefaultFaviconProbe: { dark: boolean; task: Promise<Uint8Array | null> } | null = null

async function readChromiumFaviconBytes(
  pageUrl: string,
): Promise<{ blob: Blob; bytes: Uint8Array } | null> {
  try {
    const apiUrl = new URL(chrome.runtime.getURL('/_favicon/'))
    apiUrl.searchParams.set('pageUrl', pageUrl)
    apiUrl.searchParams.set('size', '128')
    const resp = await fetch(apiUrl.toString())
    if (!resp.ok) return null
    const blob = await resp.blob()
    if (blob.size <= 0) return null
    return { blob, bytes: new Uint8Array(await blob.arrayBuffer()) }
  } catch {
    return null
  }
}

async function getChromiumDefaultFaviconBytes(): Promise<Uint8Array | null> {
  const dark =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  if (cachedDefaultFaviconProbe?.dark === dark) return cachedDefaultFaviconProbe.bytes
  if (pendingDefaultFaviconProbe?.dark === dark) return pendingDefaultFaviconProbe.task

  const task = readChromiumFaviconBytes(CHROMIUM_DEFAULT_FAVICON_PROBE_URL).then((res) => {
    const bytes = res?.bytes ?? null
    cachedDefaultFaviconProbe = { dark, bytes }
    if (pendingDefaultFaviconProbe?.task === task) pendingDefaultFaviconProbe = null
    return bytes
  })
  pendingDefaultFaviconProbe = { dark, task }
  return task
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false
  for (let i = 0; i < a.byteLength; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
}

export async function fetchChromiumNativeFavicon(pageUrl: string): Promise<Blob | null> {
  if (!IS_CHROMIUM) return null
  const [target, defaultBytes] = await Promise.all([
    readChromiumFaviconBytes(pageUrl),
    getChromiumDefaultFaviconBytes(),
  ])
  if (!target) return null
  if (defaultBytes && bytesEqual(target.bytes, defaultBytes)) return null
  return target.blob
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
