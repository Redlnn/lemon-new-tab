import { isJsonObject, jsonEquals } from '../json.ts'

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
  const sections: Array<
    [SyncConflict['category'], string, JsonValue | undefined, JsonValue | undefined]
  > = [
    ['scope', 'scope', current.scope as unknown as JsonValue, target.scope as unknown as JsonValue],
    ['settings', 'settings', current.settings, target.settings],
    [
      'quick-links',
      'quickLinks',
      current.quickLinks as unknown as JsonValue,
      target.quickLinks as unknown as JsonValue,
    ],
    ['notes', 'notes', current.notes as unknown as JsonValue, target.notes as unknown as JsonValue],
    [
      'search-engines',
      'customSearchEngines',
      current.customSearchEngines as unknown as JsonValue,
      target.customSearchEngines as unknown as JsonValue,
    ],
    ['ui', 'ui', current.ui as unknown as JsonValue, target.ui as unknown as JsonValue],
    [
      'blocked-top-sites',
      'optional.blockedTopSites',
      current.optional?.blockedTopSites as unknown as JsonValue | undefined,
      target.optional?.blockedTopSites as unknown as JsonValue | undefined,
    ],
    [
      'wallpaper',
      'optional.wallpapers',
      current.optional?.wallpapers as unknown as JsonValue | undefined,
      target.optional?.wallpapers as unknown as JsonValue | undefined,
    ],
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
  current: JsonValue | undefined,
  target: JsonValue | undefined,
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
    ...(current === undefined ? {} : { current }),
    ...(target === undefined ? {} : { target }),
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

function isEntityArray(value: JsonValue | undefined): value is Array<JsonObject & { id: string }> {
  return (
    Array.isArray(value) && value.every((item) => isJsonObject(item) && typeof item.id === 'string')
  )
}
