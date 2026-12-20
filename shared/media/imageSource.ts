export function resolvePublicAssetUrl(path: string): string {
  const cleanPath = path.replace(/^\/+/, '')
  const base = import.meta.env.BASE_URL || '/'
  if (base === './' || base === '.') return `./${cleanPath}`
  return `${base.endsWith('/') ? base : `${base}/`}${cleanPath}`
}

export const DEFAULT_FAVICON_URL = resolvePublicAssetUrl('favicon.png')
export const NOTE_FOOTER_ICON_URL = resolvePublicAssetUrl('note-icon.png')

const DATA_IMAGE_RE =
  /^data:image\/[a-z0-9.+-]+(?:;\s*(?:[a-z0-9.+-]+=[^;,]+|utf-?8))*(?:;\s*base64)?,/i
const registeredBundledAssets = new Set<string>([DEFAULT_FAVICON_URL, NOTE_FOOTER_ICON_URL])
let normalizedBundledAssets: Set<string> | null = null

function normalizeAssetUrl(raw: string): string | null {
  if (typeof location === 'undefined') return null
  try {
    return new URL(raw, location.href).href
  } catch {
    return null
  }
}

function getNormalizedBundledAssets(): Set<string> | null {
  if (typeof location === 'undefined') return null
  if (!normalizedBundledAssets) {
    normalizedBundledAssets = new Set<string>()
    for (const asset of registeredBundledAssets) {
      const resolved = normalizeAssetUrl(asset)
      if (resolved) normalizedBundledAssets.add(resolved)
    }
  }
  return normalizedBundledAssets
}

export function registerBundledAssetUrl(url: string): string {
  if (!url) return url
  registeredBundledAssets.add(url)
  if (normalizedBundledAssets) {
    const resolved = normalizeAssetUrl(url)
    if (resolved) normalizedBundledAssets.add(resolved)
  }
  return url
}

function isRegisteredBundledAsset(raw: string): boolean {
  if (registeredBundledAssets.has(raw)) return true
  const resolved = normalizeAssetUrl(raw)
  return Boolean(resolved && getNormalizedBundledAssets()?.has(resolved))
}

function isLocalBlobUrl(raw: string): boolean {
  if (!/^blob:/i.test(raw)) return false
  if (typeof location === 'undefined') return true
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'blob:' && parsed.origin === location.origin
  } catch {
    return false
  }
}

export function isAllowedLocalImageUrl(raw: string | null | undefined): boolean {
  if (!raw) return false
  const value = raw.trim()
  if (!value) return false
  if (DATA_IMAGE_RE.test(value)) return true
  if (isLocalBlobUrl(value)) return true
  return isRegisteredBundledAsset(value)
}

/** 将 Blob 转换为 base64 数据 URL */
export function blobToDataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('Failed to read blob as data URL'))
    }
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

/**
 * 统一解析可安全用于展示的图标/图片 URL。
 * 扩展端放行已有地址；网页端仅放行显式登记的随包资源、合法 data:image/* 与本机 blob: URL。
 */
export function resolveDisplayImageUrl(raw: string | null | undefined): string | null {
  if (!raw) return null
  const value = raw.trim()
  if (!value) return null
  if (!__LEMON_IS_WEB__) return value
  return isAllowedLocalImageUrl(value) ? value : null
}
