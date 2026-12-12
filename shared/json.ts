export type JsonPrimitive = boolean | null | number | string
export type JsonValue = JsonPrimitive | JsonObject | JsonValue[]
export interface JsonObject {
  [key: string]: JsonValue
}

export const utf8Encoder = new TextEncoder()
export const utf8Decoder = new TextDecoder()
export const fatalUtf8Decoder = new TextDecoder('utf-8', { fatal: true })

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function isJsonObject(value: unknown): value is JsonObject {
  return isPlainRecord(value)
}

export function stringArraysEqual(left: readonly string[], right: readonly string[]): boolean {
  if (left === right) return true
  if (left.length !== right.length) return false
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false
  }
  return true
}

function normalizeJsonValue(value: unknown, seen: Set<object>): JsonValue {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('Sync data contains a non-finite number')
    return value
  }
  if (typeof value !== 'object') throw new TypeError('Sync data contains a non-JSON value')
  if (seen.has(value)) throw new TypeError('Sync data contains a cycle')

  seen.add(value)
  try {
    if (Array.isArray(value)) {
      return value.map((item) => normalizeJsonValue(item, seen))
    }

    const result: JsonObject = {}
    for (const key of Object.keys(value).sort()) {
      const item = (value as Record<string, unknown>)[key]
      if (item !== undefined) {
        Object.defineProperty(result, key, {
          configurable: true,
          enumerable: true,
          value: normalizeJsonValue(item, seen),
          writable: true,
        })
      }
    }
    return result
  } finally {
    seen.delete(value)
  }
}

export function canonicalize(value: unknown): JsonValue {
  return normalizeJsonValue(value, new Set())
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalize(value))
}

export function jsonByteLength(value: unknown): number {
  return utf8Encoder.encode(canonicalJson(value)).byteLength
}

export function jsonEquals(left: unknown, right: unknown): boolean {
  if (left === right) return true
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') {
    return false
  }
  const leftIsArray = Array.isArray(left)
  if (leftIsArray !== Array.isArray(right)) return false
  if (leftIsArray) {
    const rightArr = right as unknown[]
    if (left.length !== rightArr.length) return false
    for (let i = 0; i < left.length; i += 1) {
      if (!jsonEquals(left[i], rightArr[i])) return false
    }
    return true
  }
  const leftObj = left as Record<string, unknown>
  const rightObj = right as Record<string, unknown>
  let leftDefinedCount = 0
  for (const key in leftObj) {
    if (!Object.hasOwn(leftObj, key)) continue
    const leftVal = leftObj[key]
    if (leftVal === undefined) continue
    leftDefinedCount += 1
    if (!Object.hasOwn(rightObj, key)) return false
    const rightVal = rightObj[key]
    if (rightVal === undefined || !jsonEquals(leftVal, rightVal)) return false
  }
  let rightDefinedCount = 0
  for (const key in rightObj) {
    if (Object.hasOwn(rightObj, key) && rightObj[key] !== undefined) rightDefinedCount += 1
  }
  return leftDefinedCount === rightDefinedCount
}

export async function sha256Hex(value: ArrayBuffer | ArrayBufferView | string): Promise<string> {
  let bytes: Uint8Array<ArrayBuffer>
  if (typeof value === 'string') {
    bytes = utf8Encoder.encode(value)
  } else if (ArrayBuffer.isView(value)) {
    bytes = new Uint8Array(value.byteLength)
    bytes.set(new Uint8Array(value.buffer, value.byteOffset, value.byteLength))
  } else {
    bytes = new Uint8Array(value)
  }
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function hashCanonicalJson(value: unknown): Promise<string> {
  return sha256Hex(canonicalJson(value))
}
