import { browser, storage } from '#imports'

import type { DefineStorageItemOptions, PlatformStorageItem, StorageKey } from '../types'

export function defineStorageItem<T>(
  key: StorageKey,
  options: DefineStorageItemOptions<T>,
): PlatformStorageItem<T> {
  const item = storage.defineItem<T>(key, {
    fallback: options.fallback,
    ...(options.version !== undefined ? { version: options.version } : {}),
    ...(options.migrations
      ? { migrations: options.migrations as Record<number, (oldValue: unknown) => unknown> }
      : {}),
  })
  return {
    key,
    getValue: () => item.getValue(),
    setValue: (value: T) => item.setValue(value),
    removeValue: () => item.removeValue(),
    getMeta: () => item.getMeta(),
    watch: (callback) => item.watch(callback),
  }
}

export function getRawStorageItem<T>(key: StorageKey): Promise<T | null> {
  return storage.getItem<T>(key)
}

export function removeStorageItem(key: StorageKey): Promise<void> {
  return storage.removeItem(key)
}

export function getLocalValues(keys: readonly string[]): Promise<Record<string, unknown>> {
  return browser.storage.local.get([...keys])
}

export function setLocalValues(values: Record<string, unknown>): Promise<void> {
  return browser.storage.local.set(values)
}

export async function getSessionValue<T>(key: string): Promise<T | undefined> {
  const result = (await browser.storage.session.get(key).catch(() => ({}))) as Record<
    string,
    unknown
  >
  return result[key] as T | undefined
}

export async function setSessionValue(key: string, value: unknown): Promise<void> {
  await browser.storage.session.set({ [key]: value })
}

export async function removeSessionValue(key: string): Promise<void> {
  await browser.storage.session.remove(key).catch(() => undefined)
}

/** 清除扩展持久化数据；默认保留历史云端数据，避免用户未选择时一并删除。 */
export async function clearLocalAppStorage({
  includeLegacySync = false,
}: { includeLegacySync?: boolean } = {}): Promise<void> {
  const { idbClearAll } = await import('@/shared/storage/idb')

  localStorage.clear()
  sessionStorage.clear()

  const tasks = [idbClearAll(), storage.clear('local'), storage.clear('session')]
  if (includeLegacySync) tasks.push(storage.clear('sync'))
  await Promise.all(tasks)
}

export async function runBulkStorageReplace<T>(task: () => Promise<T>): Promise<T> {
  return await task()
}

export const finalizeBulkStorageReplace: (options?: {
  suspendCurrentTab?: boolean
}) => Promise<void> = async () => {}
