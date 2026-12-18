import { jsonEquals } from '@/shared/json'
import { getDB, REQUIRED_STORES } from '@/shared/storage/idb'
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
const migratedVersions = new Map<string, number>()

let kvChannel: BroadcastChannel | null = null
let knownStorageEpoch: string | null = null
let bulkReplaceDepth = 0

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
    migratedVersions.clear()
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
  if (changes.length === 0 || bulkReplaceDepth > 0) return
  dispatchWatchers('local', changes)
  // BroadcastChannel.postMessage 自带结构化克隆，无需在发送前重复深拷贝。
  ensureKvChannel()?.postMessage({
    changes: [...changes],
  } satisfies StorageBroadcastMessage)
}

function readSessionRaw(name: string): unknown {
  if (memorySessionStore.has(name)) {
    return memorySessionStore.get(name)
  }
  if (typeof sessionStorage !== 'undefined') {
    try {
      const raw = sessionStorage.getItem(SESSION_PREFIX + name)
      if (raw === null) return undefined
      const parsed = JSON.parse(raw) as unknown
      memorySessionStore.set(name, parsed)
      return parsed
    } catch {
      // 隐私模式或存储受限时回退到当前标签页内存。
    }
  }
  return undefined
}

function writeSessionRaw(name: string, value: unknown): void {
  const oldValue = readSessionRaw(name)
  const cloned = cloneValue(value)
  if (jsonEquals(oldValue, cloned)) return
  memorySessionStore.set(name, cloned)
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.setItem(SESSION_PREFIX + name, JSON.stringify(cloned))
    } catch {
      // 配额满时清理可能残留的旧持久化值，避免刷新后读到陈旧数据。
      try {
        sessionStorage.removeItem(SESSION_PREFIX + name)
      } catch {
        // 忽略受限环境异常。
      }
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
  if (oldValue !== undefined) {
    dispatchWatchers('session', [{ key: name, newValue: undefined, oldValue }])
  }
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
  const pending = pendingMigrations.get(name)
  if (pending) await pending
  if (isWebWritesSuspended()) return
  const db = await getDB()
  const tx = db.transaction('kv', 'readwrite')
  const metaKey = `${name}$`
  const [epoch, oldValue, oldMeta] = await Promise.all([
    tx.store.get(STORAGE_EPOCH_KEY),
    tx.store.get(name),
    removeMeta ? tx.store.get(metaKey) : Promise.resolve(undefined),
  ])
  if (!checkOrCaptureEpoch(epoch)) {
    await tx.done
    return
  }
  const deletes: Array<Promise<unknown>> = []
  const changes: StorageChangeRecord[] = []
  if (oldValue !== undefined) {
    deletes.push(tx.store.delete(name))
    changes.push({ key: name, newValue: undefined, oldValue })
  }
  if (removeMeta && oldMeta !== undefined) {
    deletes.push(tx.store.delete(metaKey))
    changes.push({ key: metaKey, newValue: undefined, oldValue: oldMeta })
    migratedVersions.delete(name)
  }
  if (deletes.length === 0) {
    await tx.done
    return
  }
  await Promise.all([...deletes, tx.done])
  broadcastLocalChanges(changes)
}

async function withMigrationLock<T>(name: string, task: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request(`lemon:web-migrate:${name}`, task)
  }
  return task()
}

async function ensureMigrated<T>(
  name: string,
  options: DefineStorageItemOptions<T>,
): Promise<void> {
  if (options.version === undefined || !options.migrations) return
  if (migratedVersions.get(name) === options.version) return
  const existingTask = pendingMigrations.get(name)
  if (existingTask) {
    await existingTask
    return
  }

  const targetVersion = options.version
  const migrations = options.migrations
  const task = withMigrationLock(name, async () => {
    if (migratedVersions.get(name) === targetVersion) return
    const db = await getDB()
    const readTx = db.transaction('kv', 'readonly')
    const [raw, rawMeta, readEpoch] = await Promise.all([
      readTx.store.get(name),
      readTx.store.get(`${name}$`),
      readTx.store.get(STORAGE_EPOCH_KEY),
    ])
    await readTx.done
    if (knownStorageEpoch === null) knownStorageEpoch = normalizeEpoch(readEpoch)

    if (raw === undefined || raw === null) {
      migratedVersions.set(name, targetVersion)
      return
    }
    const meta = isPlainObject(rawMeta) ? { ...rawMeta } : {}
    if (typeof meta.v === 'number' && meta.v >= targetVersion) {
      migratedVersions.set(name, targetVersion)
      return
    }
    // 已处于目标版本但缺少 $ 元数据时（例如本地导入直接写入），交由调用方补齐元数据，避免重跑历史迁移。
    if (meta.v === undefined && isPlainObject(raw) && raw.version === targetVersion) {
      migratedVersions.set(name, targetVersion)
      return
    }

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
    const [writeEpoch, latestRaw, latestMeta] = await Promise.all([
      writeTx.store.get(STORAGE_EPOCH_KEY),
      writeTx.store.get(name),
      writeTx.store.get(`${name}$`),
    ])
    if (!checkOrCaptureEpoch(writeEpoch)) {
      await writeTx.done
      return
    }
    // 若迁移期间该键已被其他写入更新或已升至目标版本，放弃覆盖以防丢失新数据。
    if (
      (isPlainObject(latestMeta) &&
        typeof latestMeta.v === 'number' &&
        latestMeta.v >= targetVersion) ||
      !jsonEquals(latestRaw, raw)
    ) {
      await writeTx.done
      migratedVersions.set(name, targetVersion)
      return
    }
    await Promise.all([
      writeTx.store.put(current, name),
      writeTx.store.put(nextMeta, `${name}$`),
      writeTx.done,
    ])
    migratedVersions.set(name, targetVersion)
    broadcastLocalChanges([
      { key: name, newValue: current, oldValue: raw },
      { key: `${name}$`, newValue: nextMeta, oldValue: rawMeta },
    ])
  })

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
        return raw == null ? fallbackClone() : cloneValue(raw as T)
      }
      await ensureMigrated(name, options)
      const raw = await getKvEntry(name)
      // IDB get() 已返回独立副本，无需再次 structuredClone。
      return raw == null ? fallbackClone() : (raw as T)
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
      const pending = pendingMigrations.get(name)
      if (pending) await pending
      if (isWebWritesSuspended()) return

      const cloned = cloneValue(value)
      const db = await getDB()
      const tx = db.transaction('kv', 'readwrite')
      const metaKey = `${name}$`
      const [epoch, oldValue, oldMeta] = await Promise.all([
        tx.store.get(STORAGE_EPOCH_KEY),
        tx.store.get(name),
        options.version !== undefined ? tx.store.get(metaKey) : Promise.resolve(undefined),
      ])
      if (!checkOrCaptureEpoch(epoch)) {
        await tx.done
        return
      }

      const valueChanged = !jsonEquals(oldValue, cloned)
      const needsMetaWrite =
        options.version !== undefined &&
        (!isPlainObject(oldMeta) || oldMeta.v !== options.version)

      if (!valueChanged && !needsMetaWrite) {
        await tx.done
        if (options.version !== undefined) migratedVersions.set(name, options.version)
        return
      }

      const changes: StorageChangeRecord[] = []
      const writes: Array<Promise<unknown>> = []
      if (valueChanged) {
        writes.push(tx.store.put(cloned, name))
        changes.push({ key: name, newValue: cloned, oldValue })
      }
      if (needsMetaWrite && options.version !== undefined) {
        const nextMeta = { ...(isPlainObject(oldMeta) ? oldMeta : {}), v: options.version }
        writes.push(tx.store.put(nextMeta, metaKey))
        changes.push({ key: metaKey, newValue: nextMeta, oldValue: oldMeta })
      }
      await Promise.all([...writes, tx.done])
      if (options.version !== undefined) migratedVersions.set(name, options.version)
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
      return isPlainObject(rawMeta) ? rawMeta : {}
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
          newValue == null ? fallbackClone() : (newValue as T),
          oldValue == null ? fallbackClone() : (oldValue as T),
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
  if (area === 'session') {
    const raw = readSessionRaw(name)
    return raw === undefined ? null : cloneValue(raw as T)
  }
  const raw = await getKvEntry(name)
  return raw === undefined ? null : (raw as T)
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
    if (value !== undefined) result[key] = value
  })
  return result
}

export async function setLocalValues(values: Record<string, unknown>): Promise<void> {
  if (isWebWritesSuspended()) return
  const entries = Object.entries(values).filter(([, value]) => value !== undefined)
  if (entries.length === 0) return

  const pending = entries.map(([key]) => pendingMigrations.get(key)).filter(Boolean)
  if (pending.length > 0) await Promise.all(pending)
  if (isWebWritesSuspended()) return

  const db = await getDB()
  const tx = db.transaction('kv', 'readwrite')
  const [epoch, ...oldValues] = await Promise.all([
    tx.store.get(STORAGE_EPOCH_KEY),
    ...entries.map(([key]) => tx.store.get(key)),
  ])
  if (!checkOrCaptureEpoch(epoch)) {
    await tx.done
    return
  }
  const changed: Array<{ key: string; value: unknown; oldValue: unknown }> = []
  entries.forEach(([key, value], index) => {
    const cloned = cloneValue(value)
    if (!jsonEquals(oldValues[index], cloned)) {
      changed.push({ key, value: cloned, oldValue: oldValues[index] })
    }
  })
  if (changed.length === 0) {
    await tx.done
    return
  }
  await Promise.all([...changed.map((entry) => tx.store.put(entry.value, entry.key)), tx.done])
  for (const entry of changed) {
    migratedVersions.delete(entry.key)
  }

  broadcastLocalChanges(
    changed.map((entry) => ({
      key: entry.key,
      newValue: entry.value,
      oldValue: entry.oldValue,
    })),
  )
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

async function bumpStorageEpochAndNotifyReload(suspendCurrentTab = true): Promise<void> {
  const nextEpoch = crypto.randomUUID()
  const db = await getDB()
  const tx = db.transaction('kv', 'readwrite')
  await Promise.all([tx.store.put(nextEpoch, STORAGE_EPOCH_KEY), tx.done])
  knownStorageEpoch = nextEpoch
  migratedVersions.clear()
  if (suspendCurrentTab) suspendWebWrites()
  broadcastWebAppReload()
}

/** 仅清除本应用自有数据，禁止清空同源其他应用的 localStorage / sessionStorage。 */
export const clearLocalAppStorage: (options?: {
  includeLegacySync?: boolean
}) => Promise<void> = async () => {
  // 先挂起本页后续写入，防止清理窗口内产生新的脏写或抢先重载。
  suspendWebWrites()
  migratedVersions.clear()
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
    // 在同一多 store 原子事务内清空全部数据并推进 epoch，消除清空与写入 epoch 之间的竞态窗口。
    const nextEpoch = crypto.randomUUID()
    const db = await getDB()
    const tx = db.transaction([...REQUIRED_STORES], 'readwrite')
    for (const storeName of REQUIRED_STORES) {
      tx.objectStore(storeName).clear()
    }
    tx.objectStore('kv').put(nextEpoch, STORAGE_EPOCH_KEY)
    await tx.done
    knownStorageEpoch = nextEpoch
    broadcastWebAppReload()
  })
}

/** 批量覆盖存储期间抑制中间态广播，避免导入完成前触发本页及兄弟标签页的过期联动写入。 */
export async function runBulkStorageReplace<T>(task: () => Promise<T>): Promise<T> {
  bulkReplaceDepth += 1
  migratedVersions.clear()
  try {
    return await task()
  } finally {
    bulkReplaceDepth = Math.max(0, bulkReplaceDepth - 1)
  }
}

/** 全量导入覆盖及其收尾工作全部完成后推进 epoch 并广播其他同源标签页重载。 */
export async function finalizeBulkStorageReplace({
  suspendCurrentTab = true,
}: { suspendCurrentTab?: boolean } = {}): Promise<void> {
  await bumpStorageEpochAndNotifyReload(suspendCurrentTab)
}
