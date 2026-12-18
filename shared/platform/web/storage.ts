import { getDB, idbClearAll } from '@/shared/storage/idb'
import { withSyncWriteLock } from '@/shared/storage/syncWrite'

import type { DefineStorageItemOptions, PlatformStorageItem, StorageKey } from '../types'

import {
  broadcastWebAppReload,
  isWebWritesSuspended,
  scheduleWebAppReload,
  suspendWebWrites,
} from './controlChannel'

const KV_CHANNEL_NAME = 'lemon-storage-kv'
const SESSION_PREFIX = 'lemon:session:'
const APP_LOCAL_STORAGE_KEYS = ['vueuse-color-scheme', 'i18nextLng', 'jinrishici-token'] as const
const STORAGE_EPOCH_KEY = '__lemonStorageEpoch__'

type StorageArea = 'local' | 'session'
type RawWatcher = (newValue: unknown, oldValue: unknown) => void

interface StorageChangeRecord {
  key: string
  newValue: unknown
  oldValue: unknown
}

interface StorageBroadcastMessage {
  changes: StorageChangeRecord[]
}

const localWatchers = new Map<string, Set<RawWatcher>>()
const sessionWatchers = new Map<string, Set<RawWatcher>>()
const memorySessionStore = new Map<string, unknown>()
const pendingMigrations = new Map<string, Promise<void>>()

let kvChannel: BroadcastChannel | null = null
let knownStorageEpoch: string | null = null

function normalizeEpoch(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function checkOrCaptureEpoch(rawEpoch: unknown): boolean {
  const current = normalizeEpoch(rawEpoch)
  if (knownStorageEpoch === null) {
    knownStorageEpoch = current
    return true
  }
  if (knownStorageEpoch !== current) {
    scheduleWebAppReload()
    return false
  }
  return true
}

function cloneValue<T>(value: T): T {
  if (value === undefined || value === null || typeof value !== 'object') return value
  try {
    return structuredClone(value)
  } catch {
    return JSON.parse(JSON.stringify(value)) as T
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseKey(key: StorageKey): { area: StorageArea; name: string } {
  const separatorIndex = key.indexOf(':')
  const area = key.slice(0, separatorIndex) as StorageArea
  const name = key.slice(separatorIndex + 1)
  return { area, name }
}

function dispatchWatchers(area: StorageArea, changes: readonly StorageChangeRecord[]): void {
  if (changes.length === 0) return
  const map = area === 'local' ? localWatchers : sessionWatchers
  queueMicrotask(() => {
    for (const change of changes) {
      const listeners = map.get(change.key)
      if (!listeners?.size) continue
      for (const listener of Array.from(listeners)) {
        try {
          listener(cloneValue(change.newValue), cloneValue(change.oldValue))
        } catch (error) {
          console.error(`[web-storage] Watcher failed for ${area}:${change.key}:`, error)
        }
      }
    }
  })
}

function ensureKvChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null
  if (!kvChannel) {
    kvChannel = new BroadcastChannel(KV_CHANNEL_NAME)
    kvChannel.addEventListener('message', (event: MessageEvent<StorageBroadcastMessage>) => {
      const changes = event.data?.changes
      if (!Array.isArray(changes) || changes.length === 0) return
      dispatchWatchers('local', changes)
    })
  }
  return kvChannel
}

ensureKvChannel()

function broadcastLocalChanges(changes: readonly StorageChangeRecord[]): void {
  if (changes.length === 0) return
  dispatchWatchers('local', changes)
  ensureKvChannel()?.postMessage({
    changes: changes.map((change) => ({
      key: change.key,
      newValue: cloneValue(change.newValue),
      oldValue: cloneValue(change.oldValue),
    })),
  } satisfies StorageBroadcastMessage)
}

function readSessionRaw(name: string): unknown {
  if (typeof sessionStorage !== 'undefined') {
    try {
      const raw = sessionStorage.getItem(SESSION_PREFIX + name)
      if (raw === null) return undefined
      return JSON.parse(raw) as unknown
    } catch {
      // 隐私模式或存储受限时回退到当前标签页内存。
    }
  }
  return memorySessionStore.get(name)
}

function writeSessionRaw(name: string, value: unknown): void {
  const oldValue = readSessionRaw(name)
  const cloned = cloneValue(value)
  memorySessionStore.set(name, cloned)
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.setItem(SESSION_PREFIX + name, JSON.stringify(cloned))
    } catch {
      // 写入受限时保留内存副本。
    }
  }
  dispatchWatchers('session', [{ key: name, newValue: cloned, oldValue }])
}

function deleteSessionRaw(name: string): void {
  const oldValue = readSessionRaw(name)
  memorySessionStore.delete(name)
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.removeItem(SESSION_PREFIX + name)
    } catch {
      // 忽略受限环境异常。
    }
  }
  dispatchWatchers('session', [{ key: name, newValue: undefined, oldValue }])
}

async function getKvEntry(name: string): Promise<unknown> {
  const db = await getDB()
  const tx = db.transaction('kv', 'readonly')
  const [value, epoch] = await Promise.all([tx.store.get(name), tx.store.get(STORAGE_EPOCH_KEY)])
  await tx.done
  if (knownStorageEpoch === null) knownStorageEpoch = normalizeEpoch(epoch)
  return value
}

async function deleteKvEntry(name: string, removeMeta = false): Promise<void> {
  if (isWebWritesSuspended()) return
  const db = await getDB()
  const tx = db.transaction('kv', 'readwrite')
  const epoch = await tx.store.get(STORAGE_EPOCH_KEY)
  if (!checkOrCaptureEpoch(epoch)) {
    await tx.done
    return
  }
  const metaKey = `${name}$`
  const oldValue = await tx.store.get(name)
  const oldMeta = removeMeta ? await tx.store.get(metaKey) : undefined
  const deletes: Array<Promise<unknown>> = [tx.store.delete(name)]
  const changes: StorageChangeRecord[] = [{ key: name, newValue: undefined, oldValue }]
  if (removeMeta && oldMeta !== undefined) {
    deletes.push(tx.store.delete(metaKey))
    changes.push({ key: metaKey, newValue: undefined, oldValue: oldMeta })
  }
  await Promise.all([...deletes, tx.done])
  broadcastLocalChanges(changes)
}

async function ensureMigrated<T>(
  name: string,
  options: DefineStorageItemOptions<T>,
): Promise<void> {
  if (options.version === undefined || !options.migrations) return
  const existingTask = pendingMigrations.get(name)
  if (existingTask) {
    await existingTask
    return
  }

  const targetVersion = options.version
  const migrations = options.migrations
  const task = (async () => {
    const db = await getDB()
    const readTx = db.transaction('kv', 'readonly')
    const [raw, rawMeta] = await Promise.all([readTx.store.get(name), readTx.store.get(`${name}$`)])
    await readTx.done

    if (raw === undefined) return
    const meta = isPlainObject(rawMeta) ? { ...rawMeta } : {}
    if (typeof meta.v === 'number' && meta.v >= targetVersion) return
    // 已处于目标版本但缺少 $ 元数据时（例如本地导入直接写入），交由调用方补齐元数据，避免重跑历史迁移。
    if (meta.v === undefined && isPlainObject(raw) && raw.version === targetVersion) return

    const fromVersion =
      typeof meta.v === 'number'
        ? meta.v
        : isPlainObject(raw) && typeof raw.version === 'number'
          ? raw.version
          : 1
    const steps = Object.keys(migrations)
      .map(Number)
      .filter((v) => Number.isFinite(v) && v > fromVersion && v <= targetVersion)
      .sort((a, b) => a - b)

    let current: unknown = cloneValue(raw)
    try {
      for (const step of steps) {
        const migrate = migrations[step]
        if (!migrate) continue
        current = await migrate(current as never)
      }
    } catch (error) {
      console.error(`[web-storage] Migration failed for local:${name}:`, error)
      return
    }

    if (isWebWritesSuspended()) return
    const nextMeta = { ...meta, v: targetVersion }
    const writeTx = db.transaction('kv', 'readwrite')
    const writeEpoch = await writeTx.store.get(STORAGE_EPOCH_KEY)
    if (!checkOrCaptureEpoch(writeEpoch)) {
      await writeTx.done
      return
    }
    await Promise.all([
      writeTx.store.put(cloneValue(current), name),
      writeTx.store.put(nextMeta, `${name}$`),
      writeTx.done,
    ])
    broadcastLocalChanges([
      { key: name, newValue: current, oldValue: raw },
      { key: `${name}$`, newValue: nextMeta, oldValue: rawMeta },
    ])
  })()

  pendingMigrations.set(name, task)
  try {
    await task
  } finally {
    if (pendingMigrations.get(name) === task) pendingMigrations.delete(name)
  }
}

export function defineStorageItem<T>(
  key: StorageKey,
  options: DefineStorageItemOptions<T>,
): PlatformStorageItem<T> {
  const { area, name } = parseKey(key)
  const fallbackClone = () => cloneValue(options.fallback)

  return {
    key,
    async getValue(): Promise<T> {
      if (area === 'session') {
        const raw = readSessionRaw(name)
        return raw === undefined ? fallbackClone() : cloneValue(raw as T)
      }
      await ensureMigrated(name, options)
      const raw = await getKvEntry(name)
      return raw === undefined ? fallbackClone() : cloneValue(raw as T)
    },
    async setValue(value: T): Promise<void> {
      if (area === 'session') {
        if (value === null || value === undefined) deleteSessionRaw(name)
        else writeSessionRaw(name, value)
        return
      }
      if (value === null || value === undefined) {
        await deleteKvEntry(name, options.version !== undefined)
        return
      }
      if (isWebWritesSuspended()) return
      const cloned = cloneValue(value)
      const db = await getDB()
      const tx = db.transaction('kv', 'readwrite')
      const epoch = await tx.store.get(STORAGE_EPOCH_KEY)
      if (!checkOrCaptureEpoch(epoch)) {
        await tx.done
        return
      }
      const oldValue = await tx.store.get(name)
      const changes: StorageChangeRecord[] = [{ key: name, newValue: cloned, oldValue }]
      const writes: Array<Promise<unknown>> = [tx.store.put(cloned, name)]
      if (options.version !== undefined) {
        const metaKey = `${name}$`
        const oldMeta = await tx.store.get(metaKey)
        const nextMeta = { ...(isPlainObject(oldMeta) ? oldMeta : {}), v: options.version }
        writes.push(tx.store.put(nextMeta, metaKey))
        changes.push({ key: metaKey, newValue: nextMeta, oldValue: oldMeta })
      }
      await Promise.all([...writes, tx.done])
      broadcastLocalChanges(changes)
    },
    async removeValue(): Promise<void> {
      if (area === 'session') {
        deleteSessionRaw(name)
        return
      }
      await deleteKvEntry(name, options.version !== undefined)
    },
    async getMeta(): Promise<Record<string, unknown>> {
      if (area === 'session') return {}
      await ensureMigrated(name, options)
      const rawMeta = await getKvEntry(`${name}$`)
      return isPlainObject(rawMeta) ? cloneValue(rawMeta) : {}
    },
    watch(callback: (newValue: T, oldValue: T) => void): () => void {
      const map = area === 'local' ? localWatchers : sessionWatchers
      let listeners = map.get(name)
      if (!listeners) {
        listeners = new Set()
        map.set(name, listeners)
      }
      const wrapped: RawWatcher = (newValue, oldValue) => {
        callback(
          newValue === undefined ? fallbackClone() : (newValue as T),
          oldValue === undefined ? fallbackClone() : (oldValue as T),
        )
      }
      listeners.add(wrapped)
      return () => {
        listeners?.delete(wrapped)
        if (listeners?.size === 0) map.delete(name)
      }
    },
  }
}

export async function getRawStorageItem<T>(key: StorageKey): Promise<T | null> {
  const { area, name } = parseKey(key)
  const raw = area === 'session' ? readSessionRaw(name) : await getKvEntry(name)
  return raw === undefined ? null : cloneValue(raw as T)
}

export async function removeStorageItem(key: StorageKey): Promise<void> {
  const { area, name } = parseKey(key)
  if (area === 'session') {
    deleteSessionRaw(name)
    return
  }
  await deleteKvEntry(name)
}

export async function getLocalValues(keys: readonly string[]): Promise<Record<string, unknown>> {
  if (keys.length === 0) return {}
  const db = await getDB()
  const tx = db.transaction('kv', 'readonly')
  const [epoch, ...values] = await Promise.all([
    tx.store.get(STORAGE_EPOCH_KEY),
    ...keys.map((key) => tx.store.get(key)),
  ])
  await tx.done
  if (knownStorageEpoch === null) knownStorageEpoch = normalizeEpoch(epoch)
  const result: Record<string, unknown> = {}
  keys.forEach((key, index) => {
    const value = values[index]
    if (value !== undefined) result[key] = cloneValue(value)
  })
  return result
}

export async function setLocalValues(values: Record<string, unknown>): Promise<void> {
  if (isWebWritesSuspended()) return
  const entries = Object.entries(values).filter(([, value]) => value !== undefined)
  if (entries.length === 0) return

  const db = await getDB()
  const tx = db.transaction('kv', 'readwrite')
  const epoch = await tx.store.get(STORAGE_EPOCH_KEY)
  if (!checkOrCaptureEpoch(epoch)) {
    await tx.done
    return
  }
  const oldValues = await Promise.all(entries.map(([key]) => tx.store.get(key)))
  const clonedEntries = entries.map(([key, value]) => [key, cloneValue(value)] as const)
  await Promise.all([
    ...clonedEntries.map(([key, value]) => tx.store.put(value, key)),
    tx.done,
  ])

  const changes: StorageChangeRecord[] = clonedEntries.map(([key, value], index) => ({
    key,
    newValue: value,
    oldValue: oldValues[index],
  }))
  broadcastLocalChanges(changes)
}

export async function getSessionValue<T>(key: string): Promise<T | undefined> {
  const raw = readSessionRaw(key)
  return raw === undefined ? undefined : cloneValue(raw as T)
}

export async function setSessionValue(key: string, value: unknown): Promise<void> {
  writeSessionRaw(key, value)
}

export async function removeSessionValue(key: string): Promise<void> {
  deleteSessionRaw(key)
}

async function bumpStorageEpochAndNotifyReload(): Promise<void> {
  const nextEpoch = crypto.randomUUID()
  const db = await getDB()
  const tx = db.transaction('kv', 'readwrite')
  await Promise.all([tx.store.put(nextEpoch, STORAGE_EPOCH_KEY), tx.done])
  knownStorageEpoch = nextEpoch
  suspendWebWrites()
  broadcastWebAppReload()
}

/** 仅清除本应用自有数据，禁止清空同源其他应用的 localStorage / sessionStorage。 */
export const clearLocalAppStorage: (options?: {
  includeLegacySync?: boolean
}) => Promise<void> = async () => {
  await withSyncWriteLock(async () => {
    memorySessionStore.clear()
    if (typeof localStorage !== 'undefined') {
      for (const key of APP_LOCAL_STORAGE_KEYS) {
        try {
          localStorage.removeItem(key)
        } catch {
          // 忽略受限环境异常。
        }
      }
    }
    if (typeof sessionStorage !== 'undefined') {
      try {
        const toRemove: string[] = []
        for (let i = 0; i < sessionStorage.length; i++) {
          const key = sessionStorage.key(i)
          if (key?.startsWith(SESSION_PREFIX)) toRemove.push(key)
        }
        for (const key of toRemove) sessionStorage.removeItem(key)
      } catch {
        // 忽略受限环境异常。
      }
    }
    await idbClearAll()
    // 持锁推进 epoch、挂起本页写入并广播重载，彻底阻断其他标签页（含后台节流页）的过期回写。
    await bumpStorageEpochAndNotifyReload()
  })
}

/** 全量导入覆盖及其收尾工作全部完成后推进 epoch 并广播其他同源标签页重载。 */
export async function finalizeBulkStorageReplace(): Promise<void> {
  await bumpStorageEpochAndNotifyReload()
}
