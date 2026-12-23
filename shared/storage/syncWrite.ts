import { jsonEquals } from '../json.ts'

import { rebaseLocalChanges } from './localChanges.ts'

const fallbackLockQueues = new Map<string, Promise<unknown>>()

/** 优先使用 Web Locks 跨标签页互斥；非安全上下文（如局域网 HTTP）回退到单页串行队列。 */
export function withNamedLock<T>(name: string, operation: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request(name, operation)
  }
  const previous = fallbackLockQueues.get(name) ?? Promise.resolve()
  const current = previous.catch(() => {}).then(operation)
  const tail = current.then(
    () => {},
    () => {},
  )
  fallbackLockQueues.set(name, tail)
  void tail.finally(() => {
    if (fallbackLockQueues.get(name) === tail) fallbackLockQueues.delete(name)
  })
  return current
}

export function withSyncWriteLock<T>(operation: () => Promise<T>): Promise<T> {
  return withNamedLock('lemon-sync-data', operation)
}

interface ValueStorage<T> {
  getValue(): Promise<T>
  setValue(value: T): Promise<void>
  updateValue?(updater: (current: T) => T): Promise<{ value: T; skipped?: boolean }>
}

/** raw 仅供已持有写入锁的事务调用，避免递归获取 Web Lock。 */
export function coordinateStorage<S extends ValueStorage<unknown>>(raw: S) {
  type T = Awaited<ReturnType<S['getValue']>>
  const valueStorage = raw as ValueStorage<T>
  return {
    ...raw,
    raw,
    setValue(value: T) {
      const snapshot = structuredClone(value)
      return withSyncWriteLock(() => raw.setValue(snapshot))
    },
    updateValue(update: (current: T) => T) {
      return withSyncWriteLock(async () => {
        if (valueStorage.updateValue) {
          const result = await valueStorage.updateValue(update)
          return result.value
        }
        const next = update(await valueStorage.getValue())
        await raw.setValue(next)
        return next
      })
    },
  }
}

/** 页面草稿与存储分离：通知和保存完成都不能抹掉下一次编辑。 */
export function createDraftWriter<T>(
  storage: ValueStorage<T>,
  readDraft: () => T,
  applyDraft: (value: T) => void,
  initial: T,
  rebase = rebaseLocalChanges<T>,
) {
  let base = structuredClone(initial)
  let pending = 0
  let receivedVersion = 0
  let received: T
  let failed: { before: T; next: T } | undefined
  const echoes = new Set<string>()
  const rememberEcho = (value: T) => {
    const hash = JSON.stringify(value)
    echoes.add(hash)
    // 通知可能先于 setValue 返回，也可能延后到下一次保存。
    if (echoes.size > 32) echoes.delete(echoes.values().next().value!)
    return hash
  }
  const localChanges = (before: T, next: T) =>
    failed ? { before: failed.before, next: rebase(before, next, failed.next) } : { before, next }
  const receive = (value: T) => {
    const hash = JSON.stringify(value)
    if (echoes.delete(hash)) return
    received = value
    receivedVersion++
    if (pending) return
    const draft = rebase(base, readDraft(), value)
    base = structuredClone(value)
    applyDraft(draft)
  }
  return {
    receive,
    isDirty: () => !!failed || !jsonEquals(readDraft(), base),
    reset(value: T) {
      base = structuredClone(value)
      applyDraft(structuredClone(value))
    },
    /** 调用方持有写入锁；先准备多个草稿，统一写入成功后再回填。 */
    prepareCommit(current: T, transform: (value: T) => T = (value) => value) {
      const draft = structuredClone(readDraft())
      const changes = localChanges(base, draft)
      const value = transform(rebase(changes.before, changes.next, current))
      const hash = jsonEquals(current, value) ? undefined : rememberEcho(value)
      const version = receivedVersion
      let settled = false
      pending++
      return {
        value,
        commit() {
          if (settled) return
          settled = true
          pending--
          failed = undefined
          const nextDraft = transform(rebase(draft, readDraft(), value))
          base = structuredClone(value)
          if (!jsonEquals(readDraft(), nextDraft)) applyDraft(nextDraft)
        },
        cancel() {
          if (settled) return
          settled = true
          pending--
          if (hash) echoes.delete(hash)
          if (!pending && version !== receivedVersion) {
            const nextDraft = rebase(base, readDraft(), received)
            base = structuredClone(received)
            applyDraft(nextDraft)
          }
        },
      }
    },
    async save(value = readDraft()) {
      const before = base
      const next = structuredClone(value)
      base = next
      pending++
      try {
        let savedInLock: T | undefined
        let skippedInLock = false
        let versionAtLockEnd = 0
        await withSyncWriteLock(async () => {
          const changes = localChanges(before, next)
          let hash: string | undefined
          try {
            if (storage.updateValue) {
              const result = await storage.updateValue((current) => {
                const merged = rebase(changes.before, changes.next, current)
                if (jsonEquals(current, merged)) return current
                hash = rememberEcho(merged)
                return merged
              })
              if (result.skipped) {
                if (hash) echoes.delete(hash)
                skippedInLock = true
                failed = undefined
                return
              }
              savedInLock = result.value
              versionAtLockEnd = receivedVersion
              failed = undefined
              return
            }
            const current = await storage.getValue()
            const merged = rebase(changes.before, changes.next, current)
            if (jsonEquals(current, merged)) {
              savedInLock = current
              versionAtLockEnd = receivedVersion
              failed = undefined
              return
            }
            hash = rememberEcho(merged)
            await storage.setValue(merged)
            savedInLock = merged
            versionAtLockEnd = receivedVersion
            failed = undefined
          } catch (error) {
            if (hash) echoes.delete(hash)
            failed = changes
            throw error
          }
        })
        if (skippedInLock) return
        if (pending === 1) {
          let saved: T
          if (savedInLock !== undefined && versionAtLockEnd === receivedVersion) {
            saved = savedInLock
          } else {
            const version = receivedVersion
            const latest = await storage.getValue()
            if (pending !== 1) return
            saved = version === receivedVersion ? latest : received
          }
          const draft = rebase(base, readDraft(), saved)
          base = structuredClone(saved)
          applyDraft(draft)
        }
      } catch (error) {
        if (pending === 1) base = before
        throw error
      } finally {
        pending--
      }
    },
  }
}
