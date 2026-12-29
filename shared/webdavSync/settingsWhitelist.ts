import { isJsonObject, jsonEquals } from '../json.ts'
import type { CURRENT_CONFIG_SCHEMA } from '../settings/current.ts'
import { projectSettings } from '../settings/projection.ts'

import type { JsonObject } from './types.ts'

export function pickSyncSettings(settings: unknown): JsonObject {
  return projectSettings(settings, { syncOnly: true }) as JsonObject
}

export function completeSyncSettings(settings: unknown): JsonObject {
  return projectSettings(settings, { syncOnly: true, defaults: true }) as JsonObject
}

export function syncSettingsChanged(previous: unknown, next: unknown): boolean {
  return !jsonEquals(pickSyncSettings(previous ?? {}), pickSyncSettings(next ?? {}))
}

export function syncWallpaperSettingsChanged(previous: unknown, next: unknown): boolean {
  const before = previous as { background?: { rotation?: unknown; online?: { url?: unknown } } }
  const after = next as typeof before
  return (
    !jsonEquals(before?.background?.rotation ?? null, after?.background?.rotation ?? null) ||
    !jsonEquals(before?.background?.online?.url ?? null, after?.background?.online?.url ?? null)
  )
}

/** Both trees are owned by the caller's projection. */
export function mergeProjectedSettings<T extends object>(target: T, incoming: JsonObject): T {
  for (const [key, value] of Object.entries(incoming)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue
    const current: unknown = Reflect.get(target, key)
    if (isJsonObject(current) && isJsonObject(value)) mergeProjectedSettings(current, value)
    else Reflect.set(target, key, value)
  }
  return target
}

export function applySyncSettings(
  current: CURRENT_CONFIG_SCHEMA,
  incoming: JsonObject,
): CURRENT_CONFIG_SCHEMA {
  // 应用时同步清理本机已废弃字段；本机专用字段沿用当前值。
  const settings = projectSettings(current, { defaults: true, strict: false })
  return mergeProjectedSettings(settings, pickSyncSettings(incoming))
}

/** 缺少字段表示旧发布尚未携带，沿用比较基线；未知字段不会进入工作数据。 */
export function normalizeRemoteSyncSettings(baseline: JsonObject, remote: JsonObject): JsonObject {
  return mergeProjectedSettings(completeSyncSettings(baseline), pickSyncSettings(remote))
}

/** 只合并同步字段，不引入完整设置或本机元数据。 */
export function mergeSyncSettingValues(base: JsonObject, incoming: JsonObject): JsonObject {
  return mergeProjectedSettings(pickSyncSettings(base), pickSyncSettings(incoming))
}
