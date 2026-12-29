import { canonicalize, isJsonObject, jsonEquals } from '../json.ts'

import type { JsonObject, JsonValue, SyncConflict, SyncSnapshotV1 } from './types.ts'

export interface SyncDifference {
  category: SyncConflict['category']
  path: string
  current?: JsonValue
  target?: JsonValue
}

export interface SyncDifferenceResult {
  differences: SyncDifference[]
  truncated: boolean
}

export function compareSyncSnapshots(
  current: SyncSnapshotV1,
  target: SyncSnapshotV1,
  limit = 200,
): SyncDifferenceResult {
  const result: SyncDifferenceResult = { differences: [], truncated: false }
  const sections: Array<[SyncConflict['category'], string, unknown, unknown]> = [
    ['scope', 'scope', current.scope, target.scope],
    ['settings', 'settings', current.settings, target.settings],
    ['quick-links', 'quickLinks', current.quickLinks, target.quickLinks],
    ['notes', 'notes', current.notes, target.notes],
    [
      'search-engines',
      'customSearchEngines',
      current.customSearchEngines,
      target.customSearchEngines,
    ],
    ['ui', 'ui', current.ui, target.ui],
    [
      'blocked-top-sites',
      'optional.blockedTopSites',
      current.optional?.blockedTopSites,
      target.optional?.blockedTopSites,
    ],
    ['wallpaper', 'optional.wallpapers', current.optional?.wallpapers, target.optional?.wallpapers],
    [
      'settings',
      'optional.onlineWallpaperUrl',
      current.optional?.onlineWallpaperUrl,
      target.optional?.onlineWallpaperUrl,
    ],
  ]

  for (const [category, path, left, right] of sections) {
    compareValue(category, path, left, right, result, limit)
  }
  return result
}

function compareValue(
  category: SyncConflict['category'],
  path: string,
  current: unknown,
  target: unknown,
  result: SyncDifferenceResult,
  limit: number,
): void {
  if (jsonEquals(current, target)) return
  if (result.differences.length >= limit) {
    result.truncated = true
    return
  }
  if (isJsonObject(current) && isJsonObject(target)) {
    const keys = new Set([...Object.keys(current), ...Object.keys(target)])
    for (const key of [...keys].sort()) {
      compareValue(
        category,
        `${path}.${key}`,
        Object.hasOwn(current, key) ? current[key] : undefined,
        Object.hasOwn(target, key) ? target[key] : undefined,
        result,
        limit,
      )
    }
    return
  }
  if (isEntityArray(current) && isEntityArray(target)) {
    compareEntityArray(category, path, current, target, result, limit)
    return
  }
  result.differences.push({
    category,
    path,
    ...(current === undefined ? {} : { current: canonicalize(current) }),
    ...(target === undefined ? {} : { target: canonicalize(target) }),
  })
}

function compareEntityArray(
  category: SyncConflict['category'],
  path: string,
  current: Array<JsonObject & { id: string }>,
  target: Array<JsonObject & { id: string }>,
  result: SyncDifferenceResult,
  limit: number,
): void {
  const currentMap = new Map(current.map((item) => [item.id, item]))
  const targetMap = new Map(target.map((item) => [item.id, item]))
  for (const id of [...new Set([...currentMap.keys(), ...targetMap.keys()])].sort()) {
    compareValue(category, `${path}.${id}`, currentMap.get(id), targetMap.get(id), result, limit)
  }
  compareValue(
    category,
    `${path}.__order`,
    current.map((item) => item.id),
    target.map((item) => item.id),
    result,
    limit,
  )
}

function isEntityArray(value: unknown): value is Array<JsonObject & { id: string }> {
  return (
    Array.isArray(value) && value.every((item) => isJsonObject(item) && typeof item.id === 'string')
  )
}
