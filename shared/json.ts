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

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]

function sha256HexFallback(bytes: Uint8Array): string {
  const bitLen = bytes.length * 8
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64
  const padded = new Uint8Array(paddedLen)
  padded.set(bytes)
  padded[bytes.length] = 0x80
  const view = new DataView(padded.buffer)
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false)
  view.setUint32(paddedLen - 4, bitLen >>> 0, false)

  let h0 = 0x6a09e667
  let h1 = 0xbb67ae85
  let h2 = 0x3c6ef372
  let h3 = 0xa54ff53a
  let h4 = 0x510e527f
  let h5 = 0x9b05688c
  let h6 = 0x1f83d9ab
  let h7 = 0x5be0cd19
  const w = new Uint32Array(64)

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4, false)
    for (let i = 16; i < 64; i += 1) {
      const s0 =
        ((w[i - 15]! >>> 7) | (w[i - 15]! << 25)) ^
        ((w[i - 15]! >>> 18) | (w[i - 15]! << 14)) ^
        (w[i - 15]! >>> 3)
      const s1 =
        ((w[i - 2]! >>> 17) | (w[i - 2]! << 15)) ^
        ((w[i - 2]! >>> 19) | (w[i - 2]! << 13)) ^
        (w[i - 2]! >>> 10)
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0
    }
    let a = h0
    let b = h1
    let c = h2
    let d = h3
    let e = h4
    let f = h5
    let g = h6
    let h = h7
    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))
      const ch = (e & f) ^ (~e & g)
      const t1 = (h + S1 + ch + SHA256_K[i]! + w[i]!) >>> 0
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const t2 = (S0 + maj) >>> 0
      h = g
      g = f
      f = e
      e = (d + t1) >>> 0
      d = c
      c = b
      b = a
      a = (t1 + t2) >>> 0
    }
    h0 = (h0 + a) >>> 0
    h1 = (h1 + b) >>> 0
    h2 = (h2 + c) >>> 0
    h3 = (h3 + d) >>> 0
    h4 = (h4 + e) >>> 0
    h5 = (h5 + f) >>> 0
    h6 = (h6 + g) >>> 0
    h7 = (h7 + h) >>> 0
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7].map((v) => v.toString(16).padStart(8, '0')).join('')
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
  if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
  }
  if (__LEMON_IS_WEB__) {
    return sha256HexFallback(bytes)
  }
  throw new Error('crypto.subtle.digest is unavailable')
}

export function hashCanonicalJson(value: unknown): Promise<string> {
  return sha256Hex(canonicalJson(value))
}
