import type { IDBPObjectStore } from 'idb'

import { createRandomId } from '@/shared/id'
import { isPlainRecord, jsonEquals } from '@/shared/json'
import { getDB, type LemonDBSchema, REQUIRED_STORES } from '@/shared/storage/idb'
import { withNamedLock, withSyncWriteLock } from '@/shared/storage/syncWrite'

import type { DefineStorageItemOptions, PlatformStorageItem, StorageKey } from '../types'

import {
  broadcastWebAppReload,
  isWebWritesSuspended,
  scheduleWebAppReload,
  suspendWebWrites,
} from './controlChannel'

const KV_CHANNEL_NAME = 'lemon-storage-kv'
const SESSION_PREFIX = 'lemon:session:'
const APP_LOCAL_STORAGE_KEYS = [
  'vueuse-color-scheme',
  'i18nextLng',
  'jinrishici-token',
  'lemon-theme-color:light',
  'lemon-theme-color:dark',
  'lemon-primary-color:light',
  'lemon-primary-color:dark',
  'lemon-theme-hint',
] as const
const STORAGE_EPOCH_KEY = '__lemonStorageEpoch__'

type StorageArea = 'local' | 'session'
type RawWatcher = (newValue: unknown, oldValue: unknown) => void
type KvWriteStore = IDBPObjectStore<LemonDBSchema, ['kv'], 'kv', 'readwrite'>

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
  if (knownStorageEpoch !== null) return db.get('kv', name)
  const tx = db.transaction('kv', 'readonly')
  const [value, epoch] = await Promise.all([tx.store.get(name), tx.store.get(STORAGE_EPOCH_KEY)])
  await tx.done
  if (knownStorageEpoch === null) knownStorageEpoch = normalizeEpoch(epoch)
  return value
}

async function withKvWriteTx(
  waitKeys: readonly string[],
  run: (store: KvWriteStore) => Promise<{
    changes: StorageChangeRecord[]
    afterCommit?: () => void
  } | null>,
): Promise<boolean> {
  if (waitKeys.length > 0) {
    const pending = waitKeys.map((key) => pendingMigrations.get(key)).filter(Boolean)
    if (pending.length > 0) await Promise.all(pending)
  }
  if (isWebWritesSuspended()) return false
  const db = await getDB()
  const tx = db.transaction('kv', 'readwrite')
  // 避免 store 请求先抛错导致 tx.done 产生未捕获拒绝。
  const txDone = tx.done
  void txDone.catch(() => {})
  try {
    const epoch = await tx.store.get(STORAGE_EPOCH_KEY)
    // 在事务内复检挂起状态与 epoch，杜绝同标签页已排队写入覆盖清空或全量导入结果。
    if (isWebWritesSuspended() || !checkOrCaptureEpoch(epoch)) {
      await txDone
      return false
    }
    const outcome = await run(tx.store)
    await txDone
    if (!outcome) return true
    outcome.afterCommit?.()
    broadcastLocalChanges(outcome.changes)
    return true
  } catch (error) {
    try {
      tx.abort()
    } catch {
      // 事务已自动中止或完成时忽略。
    }
    throw error
  }
}

async function deleteKvEntry(name: string, removeMeta = false): Promise<void> {
  await withKvWriteTx([name], async (store) => {
    const metaKey = `${name}$`
    const [oldValue, oldMeta] = await Promise.all([
      store.get(name),
      removeMeta ? store.get(metaKey) : Promise.resolve(undefined),
    ])
    const deletes: Array<Promise<unknown>> = []
    const changes: StorageChangeRecord[] = []
    if (oldValue !== undefined) {
      deletes.push(store.delete(name))
      changes.push({ key: name, newValue: undefined, oldValue })
    }
    if (removeMeta && oldMeta !== undefined) {
      deletes.push(store.delete(metaKey))
      changes.push({ key: metaKey, newValue: undefined, oldValue: oldMeta })
    }
    if (deletes.length === 0) return null
    await Promise.all(deletes)
    return {
      changes,
      afterCommit:
        removeMeta && oldMeta !== undefined ? () => migratedVersions.delete(name) : undefined,
    }
  })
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
  const task = withNamedLock(`lemon:web-migrate:${name}`, async () => {
    if (migratedVersions.get(name) === targetVersion) return
    const db = await getDB()
    const readTx = db.transaction('kv', 'readonly')
    const [raw, rawMeta, readEpoch] = await Promise.all([
      readTx.store.get(name),
      readTx.store.get(`${name}$`),
      knownStorageEpoch === null ? readTx.store.get(STORAGE_EPOCH_KEY) : Promise.resolve(undefined),
    ])
    await readTx.done
    if (knownStorageEpoch === null) knownStorageEpoch = normalizeEpoch(readEpoch)

    if (raw === undefined || raw === null) {
      migratedVersions.set(name, targetVersion)
      return
    }
    const meta = isPlainRecord(rawMeta) ? { ...rawMeta } : {}
    if (typeof meta.v === 'number' && meta.v >= targetVersion) {
      migratedVersions.set(name, targetVersion)
      return
    }
    // 已处于目标或更高版本但缺少 $ 元数据时（例如本地导入直接写入），交由调用方处理，避免重跑迁移或回写旧版本。
    if (
      meta.v === undefined &&
      isPlainRecord(raw) &&
      typeof raw.version === 'number' &&
      raw.version >= targetVersion
    ) {
      migratedVersions.set(name, targetVersion)
      return
    }

    const fromVersion =
      typeof meta.v === 'number'
        ? meta.v
        : isPlainRecord(raw) && typeof raw.version === 'number'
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

    const nextMeta = { ...meta, v: targetVersion }
    await withKvWriteTx([], async (store) => {
      const [latestRaw, latestMeta] = await Promise.all([store.get(name), store.get(`${name}$`)])
      const latestUpToDate =
        isPlainRecord(latestMeta) &&
        typeof latestMeta.v === 'number' &&
        latestMeta.v >= targetVersion
      // 若迁移期间该键已被其他写入更新或已升至目标版本，放弃覆盖以防丢失新数据。
      if (latestUpToDate || !jsonEquals(latestRaw, raw)) {
        if (latestUpToDate) migratedVersions.set(name, targetVersion)
        return null
      }
      await Promise.all([store.put(current, name), store.put(nextMeta, `${name}$`)])
      return {
        changes: [
          { key: name, newValue: current, oldValue: raw },
          { key: `${name}$`, newValue: nextMeta, oldValue: rawMeta },
        ],
        afterCommit: () => {
          migratedVersions.set(name, targetVersion)
        },
      }
    })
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

      const cloned = cloneValue(value)
      await withKvWriteTx([name], async (store) => {
        const metaKey = `${name}$`
        const [oldValue, oldMeta] = await Promise.all([
          store.get(name),
          options.version !== undefined ? store.get(metaKey) : Promise.resolve(undefined),
        ])
        const valueChanged = !jsonEquals(oldValue, cloned)
        const needsMetaWrite =
          options.version !== undefined &&
          (!isPlainRecord(oldMeta) || oldMeta.v !== options.version)
        if (!valueChanged && !needsMetaWrite) {
          if (options.version !== undefined) migratedVersions.set(name, options.version)
          return null
        }

        const changes: StorageChangeRecord[] = []
        const writes: Array<Promise<unknown>> = []
        if (valueChanged) {
          writes.push(store.put(cloned, name))
          changes.push({ key: name, newValue: cloned, oldValue })
        }
        if (needsMetaWrite && options.version !== undefined) {
          const nextMeta = { ...(isPlainRecord(oldMeta) ? oldMeta : {}), v: options.version }
          writes.push(store.put(nextMeta, metaKey))
          changes.push({ key: metaKey, newValue: nextMeta, oldValue: oldMeta })
        }
        await Promise.all(writes)
        return {
          changes,
          afterCommit:
            options.version !== undefined
              ? () => {
                  migratedVersions.set(name, options.version!)
                }
              : undefined,
        }
      })
    },
    async updateValue(updater: (current: T) => T): Promise<{ value: T; skipped?: boolean }> {
      if (area === 'session') {
        const raw = readSessionRaw(name)
        const current = raw == null ? fallbackClone() : cloneValue(raw as T)
        const next = updater(current)
        if (next === null || next === undefined) deleteSessionRaw(name)
        else writeSessionRaw(name, next)
        return { value: next == null ? fallbackClone() : cloneValue(next) }
      }

      await ensureMigrated(name, options)
      let result: T = fallbackClone()
      const executed = await withKvWriteTx([name], async (store) => {
        const metaKey = `${name}$`
        const [oldValue, oldMeta] = await Promise.all([
          store.get(name),
          options.version !== undefined ? store.get(metaKey) : Promise.resolve(undefined),
        ])
        const current = oldValue == null ? fallbackClone() : (oldValue as T)
        const next = updater(current)
        if (next === null || next === undefined) {
          result = fallbackClone()
          const deletes: Array<Promise<unknown>> = []
          const changes: StorageChangeRecord[] = []
          if (oldValue !== undefined) {
            deletes.push(store.delete(name))
            changes.push({ key: name, newValue: undefined, oldValue })
          }
          if (options.version !== undefined && oldMeta !== undefined) {
            deletes.push(store.delete(metaKey))
            changes.push({ key: metaKey, newValue: undefined, oldValue: oldMeta })
          }
          if (deletes.length === 0) return null
          await Promise.all(deletes)
          return {
            changes,
            afterCommit:
              options.version !== undefined && oldMeta !== undefined
                ? () => migratedVersions.delete(name)
                : undefined,
          }
        }

        const cloned = cloneValue(next)
        result = cloned
        const valueChanged = !jsonEquals(oldValue, cloned)
        const needsMetaWrite =
          options.version !== undefined &&
          (!isPlainRecord(oldMeta) || oldMeta.v !== options.version)
        if (!valueChanged && !needsMetaWrite) {
          if (options.version !== undefined) migratedVersions.set(name, options.version)
          return null
        }

        const changes: StorageChangeRecord[] = []
        const writes: Array<Promise<unknown>> = []
        if (valueChanged) {
          writes.push(store.put(cloned, name))
          changes.push({ key: name, newValue: cloned, oldValue })
        }
        if (needsMetaWrite && options.version !== undefined) {
          const nextMeta = { ...(isPlainRecord(oldMeta) ? oldMeta : {}), v: options.version }
          writes.push(store.put(nextMeta, metaKey))
          changes.push({ key: metaKey, newValue: nextMeta, oldValue: oldMeta })
        }
        await Promise.all(writes)
        return {
          changes,
          afterCommit:
            options.version !== undefined
              ? () => {
                  migratedVersions.set(name, options.version!)
                }
              : undefined,
        }
      })
      return executed ? { value: result } : { value: result, skipped: true }
    },
    async getMeta(): Promise<Record<string, unknown>> {
      if (area === 'session') return {}
      await ensureMigrated(name, options)
      const rawMeta = await getKvEntry(`${name}$`)
      return isPlainRecord(rawMeta) ? rawMeta : {}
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

export async function getLocalValues(keys: readonly string[]): Promise<Record<string, unknown>> {
  if (keys.length === 0) return {}
  const db = await getDB()
  const tx = db.transaction('kv', 'readonly')
  const needEpoch = knownStorageEpoch === null
  const [epoch, ...values] = await Promise.all([
    needEpoch ? tx.store.get(STORAGE_EPOCH_KEY) : Promise.resolve(undefined),
    ...keys.map((key) => tx.store.get(key)),
  ])
  await tx.done
  if (needEpoch && knownStorageEpoch === null) knownStorageEpoch = normalizeEpoch(epoch)
  const result: Record<string, unknown> = {}
  keys.forEach((key, index) => {
    const value = values[index]
    if (value !== undefined) result[key] = value
  })
  return result
}

export async function setLocalValues(values: Record<string, unknown>): Promise<void> {
  const entries = Object.entries(values).filter(([, value]) => value !== undefined)
  if (entries.length === 0) return
  const advanceEpoch = bulkReplaceDepth > 0

  await withKvWriteTx(
    entries.map(([key]) => key),
    async (store) => {
      const oldValues = await Promise.all(entries.map(([key]) => store.get(key)))
      const changed: Array<{ key: string; value: unknown; oldValue: unknown }> = []
      entries.forEach(([key, value], index) => {
        const cloned = cloneValue(value)
        if (!jsonEquals(oldValues[index], cloned)) {
          changed.push({ key, value: cloned, oldValue: oldValues[index] })
        }
      })
      if (changed.length === 0 && !advanceEpoch) return null
      const writes: Array<Promise<unknown>> = changed.map((entry) =>
        store.put(entry.value, entry.key),
      )
      // 批量导入覆盖期间与新数据在同一事务内推进 storage epoch，确保即便中途崩溃也能阻止其他旧标签页写回过期状态。
      const nextEpoch = advanceEpoch ? createRandomId() : null
      if (nextEpoch !== null) {
        writes.push(store.put(nextEpoch, STORAGE_EPOCH_KEY))
      }
      await Promise.all(writes)
      return {
        changes: changed.map((entry) => ({
          key: entry.key,
          newValue: entry.value,
          oldValue: entry.oldValue,
        })),
        afterCommit: () => {
          if (nextEpoch !== null) {
            knownStorageEpoch = nextEpoch
            migratedVersions.clear()
            return
          }
          for (const entry of changed) migratedVersions.delete(entry.key)
        },
      }
    },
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
  const nextEpoch = createRandomId()
  const db = await getDB()
  const tx = db.transaction('kv', 'readwrite')
  await Promise.all([tx.store.put(nextEpoch, STORAGE_EPOCH_KEY), tx.done])
  if (suspendCurrentTab) suspendWebWrites()
  knownStorageEpoch = nextEpoch
  migratedVersions.clear()
  broadcastWebAppReload()
}

const SW_CACHE_PREFIX = 'lemon-web-'

function resolveAppScopeUrl(): URL | null {
  if (typeof location === 'undefined') return null
  const rawBase = import.meta.env.BASE_URL || './'
  const isAbsoluteBase = rawBase.startsWith('/')
  const normalizedBase = isAbsoluteBase ? (rawBase.endsWith('/') ? rawBase : `${rawBase}/`) : './'
  try {
    return new URL(normalizedBase, location.href)
  } catch {
    return null
  }
}

async function clearWebServiceWorkerCache(): Promise<void> {
  const scopeUrl = resolveAppScopeUrl()
  const prefixes = new Set<string>()
  if (scopeUrl) {
    prefixes.add(`${SW_CACHE_PREFIX}${encodeURIComponent(scopeUrl.pathname)}-`)
  }

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && scopeUrl) {
    try {
      const expectedSwHref = new URL('sw.js', scopeUrl).href
      const registration = await navigator.serviceWorker.getRegistration(scopeUrl.href)
      if (registration) {
        const regScopePath = new URL(registration.scope).pathname
        const workerUrls = [
          registration.active?.scriptURL,
          registration.waiting?.scriptURL,
          registration.installing?.scriptURL,
        ].filter((url): url is string => Boolean(url))
        const isOwnRegistration =
          workerUrls.length === 0
            ? regScopePath === scopeUrl.pathname
            : workerUrls.some((url) => url === expectedSwHref)
        if (isOwnRegistration) {
          prefixes.add(`${SW_CACHE_PREFIX}${encodeURIComponent(regScopePath)}-`)
          await registration.unregister().catch(() => false)
        }
      }
    } catch {
      // 非安全上下文或受限环境可能禁止访问 Service Worker。
    }
  }

  if (typeof caches !== 'undefined' && prefixes.size > 0) {
    try {
      const keys = await caches.keys()
      const prefixList = [...prefixes]
      await Promise.all(
        keys
          .filter((key) => prefixList.some((prefix) => key.startsWith(prefix)))
          .map((key) => caches.delete(key).catch(() => false)),
      )
    } catch {
      // 忽略隐私模式或受限环境的 Cache Storage 异常。
    }
  }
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
    const nextEpoch = createRandomId()
    const db = await getDB()
    const tx = db.transaction([...REQUIRED_STORES], 'readwrite')
    const ops: Array<Promise<unknown>> = REQUIRED_STORES.map((storeName) =>
      tx.objectStore(storeName).clear(),
    )
    ops.push(tx.objectStore('kv').put(nextEpoch, STORAGE_EPOCH_KEY))
    await Promise.all([...ops, tx.done])
    knownStorageEpoch = nextEpoch
    await clearWebServiceWorkerCache()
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
