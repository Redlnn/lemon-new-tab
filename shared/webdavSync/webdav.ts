import {
  canonicalJson,
  fatalUtf8Decoder,
  hashCanonicalJson,
  isPlainRecord,
  jsonEquals,
  sha256Hex,
  utf8Encoder,
} from '../json.ts'

import { classifyWebDavAddress } from './address.ts'
import { MAX_SYNC_WALLPAPER_BYTES } from './catalog.ts'
import { bytesToBase64, MAX_PBKDF2_ITERATIONS, MIN_PBKDF2_ITERATIONS } from './crypto.ts'
import { WebDavError } from './errors.ts'
import {
  HISTORY_RETENTION_MS,
  MAX_HISTORY_VERSIONS,
  MIN_COMPLETE_HISTORY_VERSIONS,
  ORPHAN_RESOURCE_GRACE_MS,
} from './lifecycle.ts'
import type { AssetReferenceV1, CommitRecordV1, SyncRevisionV1, VaultMetadataV1 } from './types.ts'
import {
  ENCRYPTION_ENVELOPE_OVERHEAD_BYTES,
  isUuid,
  MAX_METADATA_BYTES,
  MAX_STORED_REVISION_BYTES,
  validateCommitRecord,
  validateSyncRevision,
} from './validation.ts'
import {
  findDirectChildren,
  findFirstDirectChild,
  parseXmlDocument,
  type XmlElement,
} from './xml.ts'

const MAX_PROPFIND_BYTES = 5 * 1024 * 1024
const MAX_PROPFIND_ENTRIES = 2048
const METADATA_TIMEOUT_MS = 30_000
const ASSET_TIMEOUT_MS = 120_000
const MAX_REDIRECTS = 3
const PRODUCT_ID = 'lemon-new-tab'

export interface WebDavConnection {
  baseUrl: string
  username: string
  password: string
  insecureHttpApproval?: 'local-warning'
}

export interface WebDavEntry {
  url: string
  name: string
  isCollection: boolean
  contentLength?: number
  lastModified?: string
}

export interface WebDavPutOptions {
  contentType?: string
  timeoutMs?: number
}

export interface StoredDevicePayload {
  bytes: Uint8Array<ArrayBuffer>
  deviceId: string
}

export type WebDavMultiStatusParser = (xml: string, requestUrl: URL) => WebDavEntry[]

export interface ObservedWebDavResponse {
  response: Response
  redirectUrl?: string
}

export type WebDavRequestObserver = (
  url: URL,
  method: string,
  request: () => Promise<Response>,
) => Promise<ObservedWebDavResponse>

export type WebDavVaultInspection =
  | { state: 'missing' | 'empty' }
  | { state: 'foreign' }
  | { state: 'ready'; metadata: VaultMetadataV1 }

export type WebDavOrphanKind = 'asset' | 'device' | 'generation' | 'probe' | 'revision'

export interface WebDavOrphanEntry {
  kind: WebDavOrphanKind
  lastModified?: string
  name: string
  path: string
  recent: boolean
  size: number
}

export interface WebDavStorageBucket {
  assetBytes: number
  bytes: number
  fileCount: number
  revisionBytes: number
  revisionCount: number
}

export interface WebDavStorageInspection {
  current: WebDavStorageBucket
  history: WebDavStorageBucket
  orphans: {
    bytes: number
    fileCount: number
    items: WebDavOrphanEntry[]
  }
  totalBytes: number
  totalFileCount: number
}

/** 将“库已删除”与“连接到了另一个库”保留为两个可恢复的状态。 */
export function requireConfiguredVaultInspection(
  inspection: WebDavVaultInspection,
  expected: Partial<Pick<VaultMetadataV1, 'generationId' | 'vaultId'>>,
): Extract<WebDavVaultInspection, { state: 'ready' }> {
  if (inspection.state === 'missing' || inspection.state === 'empty') {
    throw new WebDavError('not-found', 'Configured WebDAV vault was deleted')
  }
  if (
    inspection.state !== 'ready' ||
    (expected.vaultId && inspection.metadata.vaultId !== expected.vaultId) ||
    (expected.generationId && inspection.metadata.generationId !== expected.generationId)
  ) {
    throw new WebDavError('foreign-vault', 'Configured WebDAV vault identity changed')
  }
  return inspection
}

function normalizeBaseUrl(connection: WebDavConnection): URL {
  const assessment = classifyWebDavAddress(connection.baseUrl)
  const approved =
    assessment.transport === 'https' ||
    (assessment.transport === 'local-http' && connection.insecureHttpApproval === 'local-warning')
  if (!approved) {
    throw new WebDavError('insecure-http', 'HTTP WebDAV requires explicit risk confirmation')
  }
  if (connection.username.includes(':')) {
    throw new WebDavError('invalid-response', 'WebDAV username cannot contain a colon')
  }
  const url = new URL(connection.baseUrl)
  if (!url.pathname.endsWith('/')) url.pathname += '/'
  return url
}

export function resolveWebDavRedirect(source: URL, value: string): URL {
  let target: URL
  try {
    target = new URL(value, source)
  } catch {
    throw new WebDavError('invalid-response', 'WebDAV redirect URL is invalid')
  }
  if (target.username || target.password) {
    throw new WebDavError('redirect-cross-origin', 'WebDAV redirect changes origin')
  }
  if (source.protocol === 'https:' && target.protocol === 'http:') {
    throw new WebDavError('redirect-insecure', 'WebDAV redirect downgrades HTTPS')
  }
  const sameOrigin = target.origin === source.origin
  const sameHostUpgrade =
    source.protocol === 'http:' &&
    target.protocol === 'https:' &&
    target.hostname === source.hostname
  if (!sameOrigin && !sameHostUpgrade) {
    throw new WebDavError('redirect-cross-origin', 'WebDAV redirect changes origin')
  }
  return target
}

function encodeBasicCredentials(username: string, password: string): string {
  return `Basic ${bytesToBase64(utf8Encoder.encode(`${username}:${password}`))}`
}

function toRelativePath(path: string): string {
  const segments = path.replace(/\\/g, '/').split('/').filter(Boolean)
  if (segments.length === 0 || segments.some((segment) => segment === '.' || segment === '..')) {
    throw new WebDavError('invalid-response', 'WebDAV path is invalid')
  }
  return (
    segments.map((segment) => encodeURIComponent(segment)).join('/') +
    (path.endsWith('/') ? '/' : '')
  )
}

function statusError(status: number): WebDavError {
  if (status === 401)
    return new WebDavError('authentication', 'WebDAV authentication failed', status)
  if (status === 403) return new WebDavError('forbidden', 'WebDAV access was denied', status)
  if (status === 404) return new WebDavError('not-found', 'WebDAV resource was not found', status)
  if (status === 409) return new WebDavError('conflict', 'WebDAV directory state changed', status)
  if (status === 412)
    return new WebDavError('precondition', 'WebDAV request precondition failed', status)
  if (status === 423)
    return new WebDavError('locked', 'WebDAV resource is temporarily locked', status)
  if (status === 429)
    return new WebDavError('rate-limited', 'WebDAV rate limit was reached', status)
  if (status === 507) return new WebDavError('storage-full', 'WebDAV storage is full', status)
  if (status >= 500) return new WebDavError('server', 'WebDAV server failed', status)
  return new WebDavError('invalid-response', 'WebDAV returned an unexpected status', status)
}

async function readBoundedBytes(
  response: Response,
  maximum: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const declaredLength = Number(response.headers.get('content-length'))
  if (Number.isFinite(declaredLength) && declaredLength > maximum) {
    throw new WebDavError('response-too-large', 'WebDAV response exceeds its size limit')
  }
  if (!response.body) return new Uint8Array()

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > maximum) {
      await reader.cancel()
      throw new WebDavError('response-too-large', 'WebDAV response exceeds its size limit')
    }
    chunks.push(value)
  }
  const result = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.byteLength
  }
  return result
}

function directText(element: XmlElement | undefined): string | undefined {
  const value = element?.text.trim()
  return value || undefined
}

function isDavNamespace(namespaceUri: string): boolean {
  return namespaceUri === 'DAV:' || namespaceUri === ''
}

function davChildren(parent: XmlElement, localName: string): XmlElement[] {
  const dav = findDirectChildren(parent, localName, 'DAV:')
  return dav.length > 0 ? dav : findDirectChildren(parent, localName, '')
}

function firstDavChild(parent: XmlElement, localName: string): XmlElement | undefined {
  return (
    findFirstDirectChild(parent, localName, 'DAV:') ?? findFirstDirectChild(parent, localName, '')
  )
}

function parseHttpStatusCode(statusText: string | undefined): number | undefined {
  const match = statusText?.match(/^HTTP\/\d+(?:\.\d+)?\s+(\d{3})(?:\s|$)/)
  return match ? Number(match[1]) : undefined
}

function decodeXmlBytes(bytes: Uint8Array, contentType: string | null): string {
  let encoding: string | undefined
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    encoding = 'utf-8'
  } else if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    encoding = 'utf-16le'
  } else if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    encoding = 'utf-16be'
  } else {
    const charsetMatch = contentType?.match(/;\s*charset\s*=\s*(?:"([^"]+)"|([^;\s]+))/i)
    const declared = (charsetMatch?.[1] ?? charsetMatch?.[2])?.trim().toLowerCase()
    if (declared === 'utf-16') {
      encoding =
        bytes.length >= 2 && bytes[0] === 0x00 && bytes[1] === 0x3c ? 'utf-16be' : 'utf-16le'
    } else if (declared) {
      encoding = declared
    } else if (bytes.length >= 2 && bytes[0] === 0x3c && bytes[1] === 0x00) {
      encoding = 'utf-16le'
    } else if (bytes.length >= 2 && bytes[0] === 0x00 && bytes[1] === 0x3c) {
      encoding = 'utf-16be'
    } else {
      encoding = 'utf-8'
    }
  }

  try {
    if (encoding === 'utf-8' || encoding === 'utf8') {
      return fatalUtf8Decoder.decode(bytes)
    }
    return new TextDecoder(encoding, { fatal: true }).decode(bytes)
  } catch {
    throw new WebDavError('invalid-response', 'WebDAV returned malformed XML')
  }
}

function parseMultiStatusResponses(xml: string): XmlElement[] {
  let root: XmlElement
  try {
    root = parseXmlDocument(xml)
  } catch {
    throw new WebDavError('invalid-response', 'WebDAV returned malformed XML')
  }
  if (root.localName !== 'multistatus' || !isDavNamespace(root.namespaceUri)) {
    throw new WebDavError('invalid-response', 'WebDAV returned no multistatus document')
  }
  const elements = davChildren(root, 'response')
  if (elements.length > MAX_PROPFIND_ENTRIES) {
    throw new WebDavError('response-too-large', 'WebDAV directory contains too many entries')
  }
  return elements
}

export function parseWebDavMultiStatus(xml: string, requestUrl: URL): WebDavEntry[] {
  const entries: WebDavEntry[] = []
  for (const element of parseMultiStatusResponses(xml)) {
    // 资源级错误必须中断枚举，避免清理流程基于不完整的目录列表误删有效数据。
    const resourceStatusEl = firstDavChild(element, 'status')
    if (resourceStatusEl) {
      const resourceStatus = parseHttpStatusCode(directText(resourceStatusEl))
      if (resourceStatus === undefined) {
        throw new WebDavError('invalid-response', 'WebDAV entry status is malformed')
      }
      // 只有整个 PROPFIND 请求返回 404 才能判定目录不存在。
      if (resourceStatus === 404) {
        throw new WebDavError('invalid-response', 'WebDAV directory listing is incomplete', 404)
      }
      if (resourceStatus < 200 || resourceStatus >= 300) {
        throw statusError(resourceStatus)
      }
    }

    const href = directText(firstDavChild(element, 'href'))
    if (!href) throw new WebDavError('invalid-response', 'WebDAV entry is missing its path')
    const entryUrl = new URL(href, requestUrl)
    if (entryUrl.origin !== requestUrl.origin) {
      throw new WebDavError('invalid-response', 'WebDAV entry points outside the server origin')
    }
    const pathname = entryUrl.pathname.replace(/\/$/, '')
    let name = pathname.slice(pathname.lastIndexOf('/') + 1)
    try {
      name = decodeURIComponent(name)
    } catch {
      throw new WebDavError('invalid-response', 'WebDAV entry path is malformed')
    }

    let isCollection = false
    let contentLength: number | undefined
    let lastModified: string | undefined

    const propstats = davChildren(element, 'propstat')
    let hasSuccessPropstat = false
    let requiredPropError: number | undefined
    let anyPropError: number | undefined

    for (const propstat of propstats) {
      const propStatus = parseHttpStatusCode(directText(firstDavChild(propstat, 'status')))
      const prop = firstDavChild(propstat, 'prop')
      if (propStatus === undefined || !prop) {
        throw new WebDavError('invalid-response', 'WebDAV property result is incomplete')
      }
      if (propStatus < 200 || propStatus >= 300) {
        if (propStatus !== 404) {
          anyPropError ??= propStatus
          if (
            firstDavChild(prop, 'resourcetype') ||
            firstDavChild(prop, 'getcontentlength') ||
            firstDavChild(prop, 'getlastmodified')
          ) {
            requiredPropError ??= propStatus
          }
        } else if (firstDavChild(prop, 'resourcetype')) {
          requiredPropError ??= 404
        }
        continue
      }

      hasSuccessPropstat = true

      const resourceType = firstDavChild(prop, 'resourcetype')
      if (resourceType && firstDavChild(resourceType, 'collection')) {
        isCollection = true
      }
      if (contentLength === undefined) {
        const lengthText = directText(firstDavChild(prop, 'getcontentlength'))
        const parsed = lengthText === undefined ? undefined : Number(lengthText)
        if (parsed !== undefined && Number.isFinite(parsed)) {
          contentLength = parsed
        }
      }
      if (lastModified === undefined) {
        lastModified = directText(firstDavChild(prop, 'getlastmodified'))
      }
    }

    if (propstats.length > 0) {
      if (requiredPropError !== undefined) {
        throw requiredPropError === 404
          ? new WebDavError('invalid-response', 'WebDAV entry is missing required resource type')
          : statusError(requiredPropError)
      }
      if (!hasSuccessPropstat) {
        throw anyPropError !== undefined
          ? statusError(anyPropError)
          : new WebDavError('invalid-response', 'WebDAV entry properties could not be read')
      }
    }

    entries.push({
      url: entryUrl.toString(),
      name,
      isCollection,
      lastModified,
      ...(contentLength !== undefined ? { contentLength } : {}),
    })
  }
  return entries
}

export interface WebDavClientOptions {
  fetchImpl?: typeof fetch
  parseMultiStatus?: WebDavMultiStatusParser
  observeRequest?: WebDavRequestObserver
}

export class WebDavClient {
  private readonly baseUrl: URL
  private readonly authorization: string
  private readonly fetchImpl: typeof fetch
  private readonly parseMultiStatus: WebDavMultiStatusParser
  private readonly observeRequest: WebDavRequestObserver

  constructor(connection: WebDavConnection, options: WebDavClientOptions = {}) {
    this.baseUrl = normalizeBaseUrl(connection)
    this.authorization = encodeBasicCredentials(connection.username, connection.password)
    this.fetchImpl = (options.fetchImpl ?? fetch).bind(globalThis)
    this.parseMultiStatus = options.parseMultiStatus ?? parseWebDavMultiStatus
    this.observeRequest =
      options.observeRequest ??
      (async (_url, _method, request) => ({
        response: await request(),
      }))
  }

  resolve(path: string): URL {
    return new URL(toRelativePath(path), this.baseUrl)
  }

  async get(path: string, maximum = MAX_METADATA_BYTES, timeoutMs = METADATA_TIMEOUT_MS) {
    return this.request('GET', path, { timeoutMs }, async (response) => {
      if (!response.ok) throw statusError(response.status)
      return { bytes: await readBoundedBytes(response, maximum) }
    })
  }

  async put(
    path: string,
    body: string | Uint8Array,
    options: WebDavPutOptions = {},
  ): Promise<void> {
    const headers = new Headers({
      'Content-Type': options.contentType ?? 'application/octet-stream',
    })
    await this.request(
      'PUT',
      path,
      { body, headers, timeoutMs: options.timeoutMs ?? METADATA_TIMEOUT_MS },
      async (response) => {
        if (!response.ok) throw statusError(response.status)
        await response.body?.cancel()
      },
    )
  }

  async delete(path: string, ignoreMissing = false): Promise<void> {
    await this.request('DELETE', path, { timeoutMs: METADATA_TIMEOUT_MS }, async (response) => {
      if (!(ignoreMissing && response.status === 404) && !response.ok)
        throw statusError(response.status)
      if (response.status === 207) {
        const bytes = await readBoundedBytes(response, MAX_PROPFIND_BYTES)
        const xml = decodeXmlBytes(bytes, response.headers.get('content-type'))
        const entries = parseMultiStatusResponses(xml)
        if (!entries.length)
          throw new WebDavError('invalid-response', 'WebDAV deletion result is empty')
        for (const entry of entries) {
          const propstat = firstDavChild(entry, 'propstat')
          const code =
            parseHttpStatusCode(directText(firstDavChild(entry, 'status'))) ??
            (propstat
              ? parseHttpStatusCode(directText(firstDavChild(propstat, 'status')))
              : undefined)
          if (code === undefined)
            throw new WebDavError(
              'invalid-response',
              'WebDAV deletion result is missing its status',
            )
          if (!(ignoreMissing && code === 404) && (code < 200 || code >= 300))
            throw statusError(code)
        }
        return
      }
      await response.body?.cancel()
    })
  }

  async makeCollection(path: string): Promise<void> {
    await this.request(
      'MKCOL',
      `${path.replace(/\/$/, '')}/`,
      { timeoutMs: METADATA_TIMEOUT_MS },
      async (response) => {
        if (response.status !== 405 && !response.ok) throw statusError(response.status)
        await response.body?.cancel()
      },
    )
  }

  async ensureCollection(path: string): Promise<void> {
    const parts = path.replace(/\\/g, '/').split('/').filter(Boolean)
    for (let index = 1; index <= parts.length; index += 1) {
      await this.makeCollection(parts.slice(0, index).join('/'))
    }
  }

  async list(path: string): Promise<WebDavEntry[]> {
    const headers = new Headers({ Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' })
    const body =
      '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/><d:getlastmodified/></d:prop></d:propfind>'
    const collectionPath = `${path.replace(/\/$/, '')}/`
    const xml = await this.request(
      'PROPFIND',
      collectionPath,
      {
        body,
        headers,
        timeoutMs: METADATA_TIMEOUT_MS,
      },
      async (response) => {
        if (response.status !== 207) throw statusError(response.status)
        const bytes = await readBoundedBytes(response, MAX_PROPFIND_BYTES)
        return decodeXmlBytes(bytes, response.headers.get('content-type'))
      },
    )
    const entries = this.parseMultiStatus(xml, this.resolve(collectionPath))
    if (entries.length > MAX_PROPFIND_ENTRIES) {
      throw new WebDavError('response-too-large', 'WebDAV directory contains too many entries')
    }
    return entries
  }

  private async request<T>(
    method: string,
    path: string,
    options: { body?: string | Uint8Array; headers?: Headers; timeoutMs: number },
    consume: (response: Response) => Promise<T>,
  ): Promise<T> {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs)
    const headers = new Headers(options.headers)
    const body = typeof options.body === 'string' ? options.body : options.body?.slice().buffer
    headers.set('Authorization', this.authorization)
    try {
      let url = this.resolve(path)
      for (let redirects = 0; ; redirects += 1) {
        const { response, redirectUrl } = await this.observeRequest(url, method, () =>
          this.fetchImpl(url, {
            method,
            headers,
            body,
            redirect: 'manual',
            signal: controller.signal,
          }),
        )
        if (!redirectUrl) {
          if (response.type === 'opaqueredirect') {
            throw new WebDavError('redirect-required', 'Unable to inspect WebDAV redirect')
          }
          return await consume(response)
        }
        await response.body?.cancel()
        if (redirects >= MAX_REDIRECTS) {
          throw new WebDavError('invalid-response', 'WebDAV redirected too many times')
        }
        url = resolveWebDavRedirect(url, redirectUrl)
      }
    } catch (error) {
      if (error instanceof WebDavError) throw error
      if (controller.signal.aborted) throw new WebDavError('timeout', 'WebDAV request timed out')
      throw new WebDavError('network', 'WebDAV network request failed')
    } finally {
      clearTimeout(timeout)
      controller.abort()
    }
  }
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  return (
    left.byteLength === right.byteLength && left.every((value, index) => value === right[index])
  )
}

const PROBE_DIRECTORY_PATTERN = /^probe-[a-f0-9]{6}$/
const PROBE_FILENAME = 'probe.bin'

export async function cleanupWebDavProbe(
  client: WebDavClient,
  vaultDirectory: string,
  directory: string,
): Promise<void> {
  const prefix = `${normalizeVaultDirectory(vaultDirectory)}/`
  if (
    !directory.startsWith(prefix) ||
    !PROBE_DIRECTORY_PATTERN.test(directory.slice(prefix.length))
  ) {
    throw new WebDavError('invalid-response', 'WebDAV probe directory path is invalid')
  }
  await client.delete(`${directory}/`, true)
}

export async function cleanupWebDavProbes(
  client: WebDavClient,
  vaultDirectory: string,
): Promise<void> {
  const root = normalizeVaultDirectory(vaultDirectory)
  let entries: WebDavEntry[]
  try {
    entries = await client.list(root)
  } catch (error) {
    if (error instanceof WebDavError && error.category === 'not-found') return
    throw error
  }
  const rootUrl = client.resolve(root).href
  for (const entry of entries) {
    if (entry.url.replace(/\/$/, '') === rootUrl) continue
    if (!entry.isCollection || !PROBE_DIRECTORY_PATTERN.test(entry.name)) continue
    const directory = `${root}/${entry.name}`
    if (entry.url.replace(/\/$/, '') !== client.resolve(directory).href) {
      throw new WebDavError('invalid-response', 'WebDAV probe entry is outside its directory')
    }
    await cleanupWebDavProbe(client, root, directory)
  }
}

export async function probeWebDavAccess(
  client: WebDavClient,
  vaultDirectory: string,
): Promise<void> {
  const root = normalizeVaultDirectory(vaultDirectory)
  const suffix = Date.now().toString(16).slice(-6).padStart(6, '0')
  const directory = `${root}/probe-${suffix}`
  const filename = PROBE_FILENAME
  const path = `${directory}/${filename}`
  const expected = crypto.getRandomValues(new Uint8Array(32))
  let passed = false

  try {
    await client.ensureCollection(root)
    await client.ensureCollection(directory)
    const directories = await client.list(root)
    if (!directories.some((entry) => entry.isCollection && entry.name === `probe-${suffix}`)) {
      throw new WebDavError('unsupported', 'WebDAV cannot reliably enumerate unique directories')
    }
    await client.put(path, expected)
    const stored = await client.get(path, expected.byteLength)
    if (!sameBytes(stored.bytes, expected)) {
      throw new WebDavError('unsupported', 'WebDAV cannot reliably read a unique test file')
    }
    const listed = await client.list(directory)
    if (!listed.some((entry) => !entry.isCollection && entry.name === filename)) {
      throw new WebDavError('unsupported', 'WebDAV cannot reliably enumerate unique files')
    }
    passed = true
  } finally {
    const cleanup = () => cleanupWebDavProbe(client, root, directory)
    if (passed) await cleanup()
    else await cleanup().catch(() => undefined)
  }
}

function normalizeVaultDirectory(directory: string): string {
  const normalized = directory.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
  if (!normalized || normalized.split('/').some((part) => part === '.' || part === '..')) {
    throw new WebDavError('invalid-response', 'WebDAV vault directory is invalid')
  }
  return normalized
}

export function parseJsonBytes(bytes: Uint8Array, kind: string): unknown {
  try {
    return JSON.parse(fatalUtf8Decoder.decode(bytes))
  } catch {
    throw new WebDavError('corrupted', `${kind} is not valid JSON`)
  }
}

async function hasMatchingIntegrity(
  bytes: Uint8Array<ArrayBuffer>,
  expectedSize: number,
  expectedHash: string,
): Promise<boolean> {
  return bytes.byteLength === expectedSize && (await sha256Hex(bytes)) === expectedHash
}

function generationRelativePath(generationId: string, subPath = ''): string {
  return subPath ? `generations/${generationId}/${subPath}` : `generations/${generationId}`
}

function revisionExtension(metadata: Pick<VaultMetadataV1, 'encrypted'>): 'bin' | 'json' {
  return metadata.encrypted ? 'bin' : 'json'
}

export interface PreparedWallpaperBytes {
  bytes: Uint8Array<ArrayBuffer>
  mimeType: string
  sha256: string
}

async function prepareWallpaperUpload(
  blob: Blob,
  precomputed?: PreparedWallpaperBytes,
): Promise<PreparedWallpaperBytes> {
  if (blob.size > MAX_SYNC_WALLPAPER_BYTES || !blob.type.toLowerCase().startsWith('image/')) {
    throw new WebDavError('response-too-large', 'Wallpaper asset is unsupported or too large')
  }
  if (precomputed) return precomputed
  const bytes = new Uint8Array(await blob.arrayBuffer())
  return { bytes, mimeType: blob.type, sha256: await sha256Hex(bytes) }
}

function validateVaultMetadata(value: unknown): VaultMetadataV1 {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new WebDavError('foreign-vault', 'WebDAV directory has no valid ownership marker')
  }
  const record = value as Record<string, unknown>
  if (record.product !== PRODUCT_ID) {
    throw new WebDavError('foreign-vault', 'WebDAV directory belongs to another application')
  }
  if (typeof record.formatVersion === 'number' && record.formatVersion > 1) {
    throw new WebDavError('format-too-new', 'WebDAV vault format is newer than this extension')
  }
  const encryption = record.encryption as Record<string, unknown> | undefined
  const validEncryption =
    record.encrypted === false
      ? encryption === undefined
      : encryption?.algorithm === 'AES-256-GCM' &&
        encryption.kdf === 'PBKDF2-HMAC-SHA-256' &&
        typeof encryption.iterations === 'number' &&
        Number.isSafeInteger(encryption.iterations) &&
        encryption.iterations >= MIN_PBKDF2_ITERATIONS &&
        encryption.iterations <= MAX_PBKDF2_ITERATIONS &&
        typeof encryption.salt === 'string' &&
        encryption.salt.length >= 20 &&
        encryption.salt.length <= 64 &&
        typeof encryption.keyCheck === 'string' &&
        encryption.keyCheck.length >= 40 &&
        encryption.keyCheck.length <= 256
  const valid =
    record.formatVersion === 1 &&
    isUuid(record.vaultId) &&
    isUuid(record.generationId) &&
    typeof record.encrypted === 'boolean' &&
    validEncryption
  if (!valid) throw new WebDavError('corrupted', 'WebDAV ownership marker is invalid')
  return value as VaultMetadataV1
}

async function buildCommitRecord(
  metadata: VaultMetadataV1,
  revision: SyncRevisionV1,
  storedPayload: Uint8Array<ArrayBuffer>,
): Promise<CommitRecordV1> {
  const revisionPath = generationRelativePath(
    metadata.generationId,
    `revisions/${revision.revisionId}.${revisionExtension(metadata)}`,
  )
  return {
    formatVersion: 1,
    vaultId: metadata.vaultId,
    generationId: metadata.generationId,
    revisionId: revision.revisionId,
    payloadPath: revisionPath,
    payloadHash: await sha256Hex(storedPayload),
    payloadSize: storedPayload.byteLength,
    encrypted: metadata.encrypted,
    scope: { ...revision.snapshot.scope },
    complete: true,
  }
}

const UUID_ASSET_FILE_PATTERN = /^[0-9a-f-]{36}\.(?:blob|bin)$/i
const LEGACY_ASSET_FILE_PATTERN = /^sha256-[a-f0-9]{64}\.blob$/i
const UUID_REVISION_FILE_PATTERN = /^[0-9a-f-]{36}\.(?:json|bin)$/i

export class WebDavVaultRepository {
  readonly directory: string
  private readonly client: WebDavClient

  constructor(client: WebDavClient, directory = 'LemonNewTab') {
    this.client = client
    this.directory = normalizeVaultDirectory(directory)
  }

  private generationPath(metadata: VaultMetadataV1, subPath = ''): string {
    return `${this.directory}/${generationRelativePath(metadata.generationId, subPath)}`
  }

  async inspect(): Promise<WebDavVaultInspection> {
    try {
      const { bytes } = await this.client.get(`${this.directory}/vault.json`)
      return {
        state: 'ready',
        metadata: validateVaultMetadata(parseJsonBytes(bytes, 'Vault marker')),
      }
    } catch (error) {
      if (!(error instanceof WebDavError) || error.category !== 'not-found') throw error
    }

    let entries: WebDavEntry[]
    try {
      entries = await this.client.list(this.directory)
    } catch (error) {
      if (error instanceof WebDavError && error.category === 'not-found')
        return { state: 'missing' }
      throw error
    }
    const collectionUrl = this.client.resolve(this.directory).toString().replace(/\/$/, '')
    const hasChildren = entries.some((entry) => entry.url.replace(/\/$/, '') !== collectionUrl)
    return { state: hasChildren ? 'foreign' : 'empty' }
  }

  async initialize(metadata: VaultMetadataV1): Promise<void> {
    validateVaultMetadata(metadata)
    const inspection = await this.inspect()
    if (inspection.state === 'ready') {
      if (inspection.metadata.vaultId !== metadata.vaultId) {
        throw new WebDavError('foreign-vault', 'WebDAV directory already contains another vault')
      }
      if (!jsonEquals(inspection.metadata, metadata)) {
        throw new WebDavError('precondition', 'WebDAV ownership marker changed')
      }
      await this.prepareVaultDirectories(metadata)
      return
    }
    if (inspection.state === 'foreign') {
      throw new WebDavError('foreign-vault', 'WebDAV directory is not empty')
    }

    await this.client.ensureCollection(this.directory)
    await this.client.put(`${this.directory}/vault.json`, canonicalJson(metadata), {
      contentType: 'application/json',
    })
    await this.prepareVaultDirectories(metadata)
    const verified = await this.inspect()
    if (verified.state !== 'ready' || verified.metadata.vaultId !== metadata.vaultId) {
      throw new WebDavError('corrupted', 'WebDAV ownership marker could not be verified')
    }
  }

  async prepareGeneration(metadata: VaultMetadataV1): Promise<void> {
    validateVaultMetadata(metadata)
    const generationRoot = this.generationPath(metadata)
    await this.client.ensureCollection(`${generationRoot}/commits`)
    await this.client.ensureCollection(`${generationRoot}/revisions`)
    await this.client.ensureCollection(`${generationRoot}/assets`)
    await this.client.ensureCollection(`${generationRoot}/devices`)
  }

  private async prepareVaultDirectories(metadata: VaultMetadataV1): Promise<void> {
    await this.prepareGeneration(metadata)
    await this.client.ensureCollection(`${this.directory}/control`)
  }

  async publishRevision(
    metadata: VaultMetadataV1,
    revision: SyncRevisionV1,
    storedPayload = utf8Encoder.encode(canonicalJson(revision)),
  ): Promise<CommitRecordV1> {
    const validation = validateSyncRevision(revision)
    if (!validation.ok) throw new WebDavError('corrupted', validation.error)
    if ((await hashCanonicalJson(revision.snapshot)) !== revision.snapshotHash) {
      throw new WebDavError('corrupted', 'Revision snapshot hash is invalid')
    }
    if (revision.vaultId !== metadata.vaultId || revision.generationId !== metadata.generationId) {
      throw new WebDavError('corrupted', 'Revision does not belong to the active vault generation')
    }
    if (storedPayload.byteLength > MAX_STORED_REVISION_BYTES) {
      throw new WebDavError('response-too-large', 'Revision payload exceeds its size limit')
    }

    const commit = await buildCommitRecord(metadata, revision, storedPayload)
    const commitPath = this.generationPath(metadata, `commits/${revision.revisionId}.json`)
    await this.putImmutable(
      `${this.directory}/${commit.payloadPath}`,
      storedPayload,
      commit.payloadHash,
      ASSET_TIMEOUT_MS,
    )
    const commitText = canonicalJson(commit)
    await this.putImmutable(commitPath, utf8Encoder.encode(commitText), await sha256Hex(commitText))
    return commit
  }

  async hasPublishedRevision(
    metadata: VaultMetadataV1,
    revision: SyncRevisionV1,
    storedPayload = utf8Encoder.encode(canonicalJson(revision)),
  ): Promise<boolean> {
    const commit = (await this.listCommits(metadata)).find(
      (item) => item.revisionId === revision.revisionId,
    )
    if (!commit) return false
    const expected = await buildCommitRecord(metadata, revision, storedPayload)
    if (!jsonEquals(commit, expected)) return false
    await this.readCommittedPayload(commit)
    return true
  }

  async publishAsset(
    metadata: VaultMetadataV1,
    role: AssetReferenceV1['role'],
    blob: Blob,
    precomputed?: PreparedWallpaperBytes,
  ): Promise<AssetReferenceV1> {
    const prepared = await prepareWallpaperUpload(blob, precomputed)
    const id = `sha256-${prepared.sha256}`
    const path = generationRelativePath(metadata.generationId, `assets/${crypto.randomUUID()}.blob`)
    await this.putImmutable(
      `${this.directory}/${path}`,
      prepared.bytes,
      prepared.sha256,
      ASSET_TIMEOUT_MS,
    )
    return {
      id,
      path,
      role,
      size: prepared.bytes.byteLength,
      mimeType: prepared.mimeType,
      sha256: prepared.sha256,
    }
  }

  async publishEncryptedAsset(
    metadata: VaultMetadataV1,
    role: AssetReferenceV1['role'],
    blob: Blob,
    storageId: string,
    storedPayload: Uint8Array<ArrayBuffer>,
    precomputed?: PreparedWallpaperBytes,
  ): Promise<AssetReferenceV1> {
    if (!metadata.encrypted || !isUuid(storageId)) {
      throw new WebDavError('invalid-response', 'Encrypted wallpaper target is invalid')
    }
    const prepared = await prepareWallpaperUpload(blob, precomputed)
    if (storedPayload.byteLength > prepared.bytes.byteLength + ENCRYPTION_ENVELOPE_OVERHEAD_BYTES) {
      throw new WebDavError('response-too-large', 'Encrypted wallpaper exceeds its size limit')
    }
    const id = `sha256-${prepared.sha256}`
    const path = generationRelativePath(metadata.generationId, `assets/${storageId}.bin`)
    await this.putImmutable(
      `${this.directory}/${path}`,
      storedPayload,
      await sha256Hex(storedPayload),
      ASSET_TIMEOUT_MS,
    )
    return {
      id,
      path,
      role,
      size: prepared.bytes.byteLength,
      mimeType: prepared.mimeType,
      sha256: prepared.sha256,
    }
  }

  async readAsset(asset: AssetReferenceV1): Promise<Blob> {
    const { bytes } = await this.client.get(
      `${this.directory}/${asset.path}`,
      asset.size,
      ASSET_TIMEOUT_MS,
    )
    if (!(await hasMatchingIntegrity(bytes, asset.size, asset.sha256))) {
      throw new WebDavError('corrupted', 'Wallpaper asset failed integrity validation')
    }
    return new Blob([bytes], { type: asset.mimeType })
  }

  async readEncryptedAsset(asset: AssetReferenceV1): Promise<Uint8Array<ArrayBuffer>> {
    const { bytes } = await this.client.get(
      `${this.directory}/${asset.path}`,
      asset.size + ENCRYPTION_ENVELOPE_OVERHEAD_BYTES,
      ASSET_TIMEOUT_MS,
    )
    return bytes
  }

  async readCommittedPayload(commit: CommitRecordV1): Promise<Uint8Array<ArrayBuffer>> {
    let bytes: Uint8Array<ArrayBuffer>
    try {
      bytes = await this.readStoredPayloadUnchecked(commit)
    } catch (error) {
      if (error instanceof WebDavError && error.category === 'not-found') {
        throw new WebDavError('corrupted', 'Committed revision payload is missing')
      }
      throw error
    }
    if (!(await hasMatchingIntegrity(bytes, commit.payloadSize, commit.payloadHash))) {
      throw new WebDavError('corrupted', 'Committed revision payload failed integrity validation')
    }
    return bytes
  }

  async readStoredPayloadUnchecked(commit: CommitRecordV1): Promise<Uint8Array<ArrayBuffer>> {
    const validation = validateCommitRecord(commit)
    if (!validation.ok) throw new WebDavError('corrupted', validation.error)
    const path = `${this.directory}/${commit.payloadPath}`
    return (await this.client.get(path, MAX_STORED_REVISION_BYTES)).bytes
  }

  async writeDevicePayload(
    metadata: VaultMetadataV1,
    deviceId: string,
    bytes: Uint8Array<ArrayBuffer>,
  ): Promise<void> {
    if (!isUuid(deviceId) || bytes.byteLength > MAX_METADATA_BYTES) {
      throw new WebDavError('invalid-response', 'Device record is invalid')
    }
    const path = this.generationPath(metadata, `devices/${deviceId}.${revisionExtension(metadata)}`)
    await this.client.put(path, bytes, { timeoutMs: METADATA_TIMEOUT_MS })
    const stored = await this.client.get(path, bytes.byteLength, METADATA_TIMEOUT_MS)
    if (!sameBytes(stored.bytes, bytes)) {
      throw new WebDavError('corrupted', 'Device record could not be verified')
    }
  }

  async listDevicePayloads(metadata: VaultMetadataV1): Promise<StoredDevicePayload[]> {
    const root = this.generationPath(metadata, 'devices')
    const extension = revisionExtension(metadata)
    const entries = (await this.client.list(root)).filter(
      (entry) => !entry.isCollection && entry.name.endsWith(`.${extension}`),
    )
    if (entries.length > 256) throw new WebDavError('response-too-large', 'Too many device records')
    const result: StoredDevicePayload[] = []
    for (const entry of entries) {
      const deviceId = entry.name.slice(0, -(extension.length + 1))
      if (!isUuid(deviceId)) {
        throw new WebDavError('corrupted', 'Device record name is invalid')
      }
      const { bytes } = await this.client.get(`${root}/${entry.name}`, MAX_METADATA_BYTES)
      result.push({ bytes, deviceId })
    }
    return result
  }

  async listCommitIds(metadata: VaultMetadataV1): Promise<Set<string>> {
    const entries = await this.client.list(this.generationPath(metadata, 'commits'))
    return new Set(
      entries
        .filter((entry) => !entry.isCollection && /\.json$/i.test(entry.name))
        .map((entry) => entry.name.slice(0, -5)),
    )
  }

  async listCommits(metadata: VaultMetadataV1): Promise<CommitRecordV1[]> {
    const path = this.generationPath(metadata, 'commits')
    const entries = await this.client.list(path).catch(async (error) => {
      if (!(error instanceof WebDavError) || error.category !== 'not-found') throw error
      await this.prepareVaultDirectories(metadata)
      return this.client.list(path)
    })
    const files = entries.filter((entry) => !entry.isCollection && /\.json$/i.test(entry.name))
    const commits: CommitRecordV1[] = []
    for (const entry of files) {
      const { bytes } = await this.client.get(`${path}/${entry.name}`)
      const raw = parseJsonBytes(bytes, 'Commit record')
      if (isPlainRecord(raw) && typeof raw.formatVersion === 'number' && raw.formatVersion > 1) {
        throw new WebDavError('format-too-new', 'Commit format is newer than this extension')
      }
      const validation = validateCommitRecord(raw)
      if (!validation.ok) throw new WebDavError('corrupted', validation.error)
      if (
        validation.value.vaultId !== metadata.vaultId ||
        validation.value.generationId !== metadata.generationId
      ) {
        throw new WebDavError('corrupted', 'Commit record belongs to another vault generation')
      }
      const expectedPayloadPath = generationRelativePath(
        metadata.generationId,
        `revisions/${validation.value.revisionId}.${revisionExtension(metadata)}`,
      )
      if (
        entry.name !== `${validation.value.revisionId}.json` ||
        validation.value.payloadPath !== expectedPayloadPath ||
        validation.value.encrypted !== metadata.encrypted
      ) {
        throw new WebDavError('corrupted', 'Commit record does not point to its expected payload')
      }
      commits.push(validation.value)
    }
    return commits
  }

  async deleteOwnedVault(expectedVaultId: string, deleteDirectory = false): Promise<void> {
    const inspection = await this.inspect()
    if (inspection.state !== 'ready' || inspection.metadata.vaultId !== expectedVaultId) {
      throw new WebDavError('foreign-vault', 'WebDAV vault ownership could not be verified')
    }
    await this.deleteVaultContents()
    const markerPath = `${this.directory}/vault.json`
    try {
      await this.client.delete(markerPath, true)
      if (deleteDirectory) await this.client.delete(`${this.directory}/`)
    } catch (error) {
      // 最后一步失败时恢复标记，保留本机连接可重试删除。
      await this.client
        .put(markerPath, canonicalJson(inspection.metadata), { contentType: 'application/json' })
        .catch(() => undefined)
      throw error
    }
  }

  private async deleteVaultContents(): Promise<void> {
    const collectionUrl = this.client.resolve(`${this.directory}/`)
    const collectionPath = decodeURIComponent(collectionUrl.pathname).replace(/\/$/, '')
    const children = (await this.client.list(this.directory)).filter((entry) => {
      const url = new URL(entry.url)
      const pathname = decodeURIComponent(url.pathname).replace(/\/$/, '')
      if (url.origin === collectionUrl.origin && pathname === collectionPath) return false
      if (
        url.origin !== collectionUrl.origin ||
        !entry.name ||
        entry.name === '.' ||
        entry.name === '..' ||
        /[/\\]/.test(entry.name) ||
        pathname !== `${collectionPath}/${entry.name}`
      ) {
        throw new WebDavError('invalid-response', 'WebDAV deletion entry is outside its directory')
      }
      return entry.name !== 'vault.json'
    })
    for (const entry of children) {
      const childPath = `${this.directory}/${entry.name}`
      await this.client.delete(`${childPath}${entry.isCollection ? '/' : ''}`, true)
    }
  }

  async deleteRevision(metadata: VaultMetadataV1, revisionId: string): Promise<void> {
    const root = this.generationPath(metadata)
    await this.client.delete(`${root}/commits/${revisionId}.json`, true)
    await this.client.delete(`${root}/revisions/${revisionId}.${revisionExtension(metadata)}`, true)
  }

  async deleteAsset(asset: AssetReferenceV1): Promise<void> {
    if (!asset.path.includes('/assets/')) {
      throw new WebDavError('invalid-response', 'Asset path is outside the asset directory')
    }
    await this.client.delete(`${this.directory}/${asset.path}`, true)
  }

  async pruneHistory(
    metadata: VaultMetadataV1,
    revisions: readonly SyncRevisionV1[],
  ): Promise<void> {
    const parentIds = new Set(revisions.flatMap((revision) => revision.parentRevisionIds))
    const headRevisions = revisions.filter((revision) => !parentIds.has(revision.revisionId))
    if (headRevisions.length !== 1) {
      return
    }

    const root = this.generationPath(metadata)
    const commitEntries = (await this.client.list(`${root}/commits`)).filter(
      (entry) => !entry.isCollection && entry.name.endsWith('.json'),
    )
    const commitEntryById = new Map(commitEntries.map((entry) => [entry.name.slice(0, -5), entry]))
    const expectedIds = new Set(revisions.map((revision) => revision.revisionId))
    if (
      commitEntryById.size !== expectedIds.size ||
      [...expectedIds].some((id) => !commitEntryById.has(id))
    ) {
      return
    }

    const byId = new Map(revisions.map((revision) => [revision.revisionId, revision]))
    const distances = new Map<string, number>([[headRevisions[0]!.revisionId, 0]])
    const queue = [headRevisions[0]!.revisionId]
    while (queue.length) {
      const id = queue.shift()!
      const distance = distances.get(id)!
      for (const parent of byId.get(id)?.parentRevisionIds ?? []) {
        const previous = distances.get(parent)
        if (previous === undefined || previous > distance + 1) {
          distances.set(parent, distance + 1)
          queue.push(parent)
        }
      }
    }
    const ordered = [...revisions].sort(
      (left, right) =>
        (distances.get(left.revisionId) ?? Number.MAX_SAFE_INTEGER) -
          (distances.get(right.revisionId) ?? Number.MAX_SAFE_INTEGER) ||
        left.revisionId.localeCompare(right.revisionId),
    )
    const protectedIds = new Set(
      ordered.slice(0, MIN_COMPLETE_HISTORY_VERSIONS).map((revision) => revision.revisionId),
    )
    const countKeep = new Set(
      ordered.slice(0, MAX_HISTORY_VERSIONS).map((revision) => revision.revisionId),
    )
    const cutoff = Date.now() - HISTORY_RETENTION_MS
    const removing: string[] = []
    const keep = new Set<string>()
    for (const { revisionId } of revisions) {
      if (!protectedIds.has(revisionId)) {
        if (!countKeep.has(revisionId)) {
          removing.push(revisionId)
          continue
        }
        const modified = Date.parse(commitEntryById.get(revisionId)?.lastModified ?? '')
        if (Number.isFinite(modified) && modified < cutoff) {
          removing.push(revisionId)
          continue
        }
      }
      keep.add(revisionId)
    }
    for (const revisionId of removing) await this.deleteRevision(metadata, revisionId)
    const retainedAssets = new Set(
      revisions
        .filter((revision) => keep.has(revision.revisionId))
        .flatMap((revision) => revision.assets.map((asset) => asset.path)),
    )
    const graceCutoff = Date.now() - ORPHAN_RESOURCE_GRACE_MS
    const assetRoot = `${root}/assets`
    const orphanAssets: string[] = []
    for (const entry of await this.client.list(assetRoot)) {
      // 仅清理按单次上传生成的 UUID 素材；跳过遗留内容寻址文件，避免与旧客户端复用路径竞争。
      if (entry.isCollection || !UUID_ASSET_FILE_PATTERN.test(entry.name)) continue
      const path = generationRelativePath(metadata.generationId, `assets/${entry.name}`)
      const modified = Date.parse(entry.lastModified ?? '')
      if (!retainedAssets.has(path) && Number.isFinite(modified) && modified < graceCutoff) {
        orphanAssets.push(`${assetRoot}/${entry.name}`)
      }
    }
    const revisionRoot = `${root}/revisions`
    const orphanRevisions: string[] = []
    for (const entry of await this.client.list(revisionRoot)) {
      if (entry.isCollection) continue
      const id = entry.name.replace(/\.(?:bin|json)$/i, '')
      const modified = Date.parse(entry.lastModified ?? '')
      if (!keep.has(id) && Number.isFinite(modified) && modified < graceCutoff) {
        orphanRevisions.push(`${revisionRoot}/${entry.name}`)
      }
    }
    if (orphanAssets.length > 0 || orphanRevisions.length > 0) {
      const remainingCommitIds = await this.listCommitIds(metadata)
      if (
        remainingCommitIds.size !== keep.size ||
        [...remainingCommitIds].some((id) => !keep.has(id))
      ) {
        return
      }
      for (const path of orphanAssets) await this.client.delete(path, true)
      for (const path of orphanRevisions) await this.client.delete(path, true)
    }
    const deviceCutoff = Date.now() - HISTORY_RETENTION_MS
    const deviceRoot = `${root}/devices`
    for (const entry of await this.client.list(deviceRoot)) {
      const modified = Date.parse(entry.lastModified ?? '')
      if (!entry.isCollection && Number.isFinite(modified) && modified < deviceCutoff) {
        await this.client.delete(`${deviceRoot}/${entry.name}`, true)
      }
    }
  }

  private async listOptional(path: string): Promise<WebDavEntry[]> {
    try {
      return await this.client.list(path)
    } catch (error) {
      if (error instanceof WebDavError && error.category === 'not-found') return []
      throw error
    }
  }

  private isDirectChild(parentPath: string, entry: WebDavEntry): boolean {
    if (!entry.name || entry.name === '.' || entry.name === '..' || /[/\\]/.test(entry.name)) {
      return false
    }
    const parentUrl = this.client.resolve(`${parentPath.replace(/\/$/, '')}/`)
    const entryUrl = new URL(entry.url)
    if (entryUrl.origin !== parentUrl.origin) return false
    const parentPathname = decodeURIComponent(parentUrl.pathname).replace(/\/$/, '')
    const entryPathname = decodeURIComponent(entryUrl.pathname).replace(/\/$/, '')
    return entryPathname === `${parentPathname}/${entry.name}`
  }

  private async measureTree(dirPath: string, depth = 0): Promise<number> {
    if (depth > 3) return 0
    let total = 0
    for (const entry of await this.listOptional(dirPath)) {
      if (!this.isDirectChild(dirPath, entry)) continue
      if (entry.isCollection) {
        total += await this.measureTree(`${dirPath}/${entry.name}`, depth + 1)
      } else {
        total += entry.contentLength ?? 0
      }
    }
    return total
  }

  async inspectStorage(
    metadata: VaultMetadataV1,
    revisions: readonly SyncRevisionV1[],
    currentDeviceId?: string,
  ): Promise<WebDavStorageInspection> {
    const parentIds = new Set(revisions.flatMap((revision) => revision.parentRevisionIds))
    const headRevisions = revisions.filter((revision) => !parentIds.has(revision.revisionId))
    const headIds = new Set(headRevisions.map((revision) => revision.revisionId))
    const committedIds = new Set(revisions.map((revision) => revision.revisionId))
    const activeDeviceIds = new Set(revisions.map((revision) => revision.device.id))
    if (currentDeviceId) activeDeviceIds.add(currentDeviceId)
    const headAssetPaths = new Set<string>()
    const historyAssetPaths = new Set<string>()
    const assetFallbackSizes = new Map<string, number>()
    for (const revision of revisions) {
      const target = headIds.has(revision.revisionId) ? headAssetPaths : historyAssetPaths
      for (const asset of revision.assets) {
        target.add(asset.path)
        assetFallbackSizes.set(asset.path, asset.size)
      }
    }

    const generationsRoot = `${this.directory}/generations`
    const root = this.generationPath(metadata)
    const commitRoot = `${root}/commits`
    const revisionRoot = `${root}/revisions`
    const assetRoot = `${root}/assets`
    const deviceRoot = `${root}/devices`
    const [
      rootEntries,
      generationEntries,
      commitEntries,
      revisionEntries,
      assetEntries,
      deviceEntries,
    ] = await Promise.all([
      this.listOptional(this.directory),
      this.listOptional(generationsRoot),
      this.listOptional(commitRoot),
      this.listOptional(revisionRoot),
      this.listOptional(assetRoot),
      this.listOptional(deviceRoot),
    ])

    const current: WebDavStorageBucket = {
      assetBytes: 0,
      bytes: 0,
      fileCount: 0,
      revisionBytes: 0,
      revisionCount: headIds.size,
    }
    const history: WebDavStorageBucket = {
      assetBytes: 0,
      bytes: 0,
      fileCount: 0,
      revisionBytes: 0,
      revisionCount: Math.max(0, committedIds.size - headIds.size),
    }
    const orphanItems: WebDavOrphanEntry[] = []
    const now = Date.now()
    const graceCutoff = now - ORPHAN_RESOURCE_GRACE_MS
    const deviceCutoff = now - HISTORY_RETENTION_MS
    const expectedExt = revisionExtension(metadata)

    const isRecent = (lastModified?: string) => {
      const modified = Date.parse(lastModified ?? '')
      return Number.isFinite(modified) && modified >= graceCutoff
    }

    const addBucketFile = (
      bucket: WebDavStorageBucket,
      size: number,
      kind: 'asset' | 'revision',
    ) => {
      bucket.bytes += size
      bucket.fileCount += 1
      if (kind === 'asset') bucket.assetBytes += size
      else bucket.revisionBytes += size
    }

    for (const entry of rootEntries) {
      if (!this.isDirectChild(this.directory, entry)) continue
      if (!entry.isCollection && entry.name === 'vault.json') {
        addBucketFile(current, entry.contentLength ?? 0, 'revision')
      } else if (entry.isCollection && PROBE_DIRECTORY_PATTERN.test(entry.name)) {
        const probePath = `${this.directory}/${entry.name}`
        orphanItems.push({
          kind: 'probe',
          lastModified: entry.lastModified,
          name: entry.name,
          path: probePath,
          recent: isRecent(entry.lastModified),
          size: await this.measureTree(probePath),
        })
      }
    }

    for (const entry of generationEntries) {
      if (
        !entry.isCollection ||
        !this.isDirectChild(generationsRoot, entry) ||
        !isUuid(entry.name) ||
        entry.name === metadata.generationId
      ) {
        continue
      }
      const staleGenPath = `${generationsRoot}/${entry.name}`
      orphanItems.push({
        kind: 'generation',
        lastModified: entry.lastModified,
        name: entry.name,
        path: staleGenPath,
        recent: isRecent(entry.lastModified),
        size: await this.measureTree(staleGenPath),
      })
    }

    const listedCommitIds = new Set<string>()
    for (const entry of commitEntries) {
      if (
        entry.isCollection ||
        !this.isDirectChild(commitRoot, entry) ||
        !/\.json$/i.test(entry.name)
      ) {
        continue
      }
      const revisionId = entry.name.slice(0, -5)
      listedCommitIds.add(revisionId)
      if (!committedIds.has(revisionId)) continue
      addBucketFile(
        headIds.has(revisionId) ? current : history,
        entry.contentLength ?? 0,
        'revision',
      )
    }

    for (const entry of revisionEntries) {
      if (
        entry.isCollection ||
        !this.isDirectChild(revisionRoot, entry) ||
        !UUID_REVISION_FILE_PATTERN.test(entry.name)
      ) {
        continue
      }
      const hasExpectedExt = entry.name.endsWith(`.${expectedExt}`)
      const revisionId = entry.name.replace(/\.(?:json|bin)$/i, '')
      const size = entry.contentLength ?? 0
      if (hasExpectedExt && headIds.has(revisionId)) {
        addBucketFile(current, size, 'revision')
      } else if (hasExpectedExt && committedIds.has(revisionId)) {
        addBucketFile(history, size, 'revision')
      } else if (hasExpectedExt && listedCommitIds.has(revisionId)) {
        // 并发刚提交的新版本不误判为孤立文件
        addBucketFile(current, size, 'revision')
      } else {
        orphanItems.push({
          kind: 'revision',
          lastModified: entry.lastModified,
          name: entry.name,
          path: `${revisionRoot}/${entry.name}`,
          recent: isRecent(entry.lastModified),
          size,
        })
      }
    }

    for (const entry of assetEntries) {
      if (entry.isCollection || !this.isDirectChild(assetRoot, entry)) continue
      const relativePath = generationRelativePath(metadata.generationId, `assets/${entry.name}`)
      const size = entry.contentLength ?? assetFallbackSizes.get(relativePath) ?? 0
      if (headAssetPaths.has(relativePath)) {
        addBucketFile(current, size, 'asset')
      } else if (historyAssetPaths.has(relativePath)) {
        addBucketFile(history, size, 'asset')
      } else if (
        UUID_ASSET_FILE_PATTERN.test(entry.name) ||
        LEGACY_ASSET_FILE_PATTERN.test(entry.name)
      ) {
        orphanItems.push({
          kind: 'asset',
          lastModified: entry.lastModified,
          name: entry.name,
          path: `${assetRoot}/${entry.name}`,
          recent: isRecent(entry.lastModified),
          size,
        })
      }
    }

    for (const entry of deviceEntries) {
      if (entry.isCollection || !this.isDirectChild(deviceRoot, entry)) continue
      const size = entry.contentLength ?? 0
      if (UUID_REVISION_FILE_PATTERN.test(entry.name)) {
        const hasExpectedExt = entry.name.endsWith(`.${expectedExt}`)
        const deviceId = entry.name.replace(/\.(?:json|bin)$/i, '')
        const modified = Date.parse(entry.lastModified ?? '')
        const expired =
          Number.isFinite(modified) && modified < deviceCutoff && !activeDeviceIds.has(deviceId)
        if (!hasExpectedExt || expired) {
          orphanItems.push({
            kind: 'device',
            lastModified: entry.lastModified,
            name: entry.name,
            path: `${deviceRoot}/${entry.name}`,
            recent: isRecent(entry.lastModified),
            size,
          })
          continue
        }
      }
      addBucketFile(current, size, 'revision')
    }

    orphanItems.sort((left, right) => right.size - left.size || left.name.localeCompare(right.name))
    const orphanBytes = orphanItems.reduce((sum, item) => sum + item.size, 0)
    return {
      current,
      history,
      orphans: {
        bytes: orphanBytes,
        fileCount: orphanItems.length,
        items: orphanItems,
      },
      totalBytes: current.bytes + history.bytes + orphanBytes,
      totalFileCount: current.fileCount + history.fileCount + orphanItems.length,
    }
  }

  async deleteOrphans(
    metadata: VaultMetadataV1,
    revisions: readonly SyncRevisionV1[],
    paths: readonly string[],
    currentDeviceId?: string,
  ): Promise<{ deletedCount: number; freedBytes: number }> {
    const requested = new Set(paths)
    if (requested.size === 0) return { deletedCount: 0, freedBytes: 0 }

    const inspection = await this.inspectStorage(metadata, revisions, currentDeviceId)
    const targets = inspection.orphans.items.filter((item) => requested.has(item.path))
    if (targets.length === 0) return { deletedCount: 0, freedBytes: 0 }

    const expectedIds = new Set(revisions.map((revision) => revision.revisionId))
    const currentCommitIds = await this.listCommitIds(metadata)
    if (
      currentCommitIds.size !== expectedIds.size ||
      [...expectedIds].some((id) => !currentCommitIds.has(id))
    ) {
      throw new WebDavError(
        'precondition',
        'Committed revisions changed before orphaned resources were deleted',
      )
    }

    let deletedCount = 0
    let freedBytes = 0
    for (const item of targets) {
      if (item.kind === 'probe') {
        await cleanupWebDavProbe(this.client, this.directory, item.path)
      } else if (item.kind === 'generation') {
        await this.client.delete(`${item.path}/`, true)
      } else {
        await this.client.delete(item.path, true)
      }
      deletedCount += 1
      freedBytes += item.size
    }
    return { deletedCount, freedBytes }
  }

  private async putImmutable(
    path: string,
    bytes: Uint8Array,
    expectedHash: string,
    timeoutMs = METADATA_TIMEOUT_MS,
  ): Promise<void> {
    try {
      const stored = await this.client.get(path, bytes.byteLength, timeoutMs)
      if (await hasMatchingIntegrity(stored.bytes, bytes.byteLength, expectedHash)) {
        return
      }
      throw new WebDavError('precondition', 'Immutable WebDAV object already exists')
    } catch (error) {
      if (!(error instanceof WebDavError) || error.category !== 'not-found') throw error
    }
    try {
      await this.client.put(path, bytes, { timeoutMs })
    } catch (error) {
      // PUT 响应丢失时核实不可变身份；确认已保存便继续提交。
      try {
        const saved = await this.client.get(path, bytes.byteLength, timeoutMs)
        if (await hasMatchingIntegrity(saved.bytes, bytes.byteLength, expectedHash)) return
      } catch {
        /* 保留原请求的错误分类。 */
      }
      throw error
    }
    const stored = await this.client.get(path, bytes.byteLength, timeoutMs)
    if (!(await hasMatchingIntegrity(stored.bytes, bytes.byteLength, expectedHash))) {
      throw new WebDavError(
        'corrupted',
        'Immutable WebDAV object does not match the pending upload',
      )
    }
  }
}
