const HAS_EXPLICIT_SCHEME_RE = /^(?:[a-z][a-z\d+.-]*:\/\/|(?:about|view-source):)/i

const BROWSER_INTERNAL_PROTOCOLS = new Set([
  'chrome:',
  'edge:',
  'brave:',
  'opera:',
  'vivaldi:',
  'arc:',
  'chrome-extension:',
  'chrome-search:',
  'chrome-untrusted:',
  'devtools:',
  'view-source:',
  'file:',
  'about:',
])

function parseExplicitUrlProtocol(url: string): string | null {
  const trimmed = url.trim()
  if (!trimmed || !HAS_EXPLICIT_SCHEME_RE.test(trimmed)) return null
  try {
    return new URL(trimmed).protocol.toLowerCase()
  } catch {
    return null
  }
}

export function normalizeUrlForDedup(url: string): string {
  let normalized = url.trim().toLowerCase()
  normalized = normalized.replace(/^https?:\/\//, '')
  normalized = normalized.replace(/^www\./, '')
  normalized = normalized.replace(/\/+$/, '')
  return normalized
}

/** 校验 URL 是否合法。 */
export function isValidUrl(url: string): boolean {
  const trimmed = url.trim()
  if (!trimmed) return false
  try {
    const urlToCheck = HAS_EXPLICIT_SCHEME_RE.test(trimmed) ? trimmed : `http://${trimmed}`
    new URL(urlToCheck)
    return true
  } catch {
    return false
  }
}

/** 校验是否为安全 URL（http/https/ftp/ftps），用于书签、窗口创建等浏览器敏感 API。 */
export function isSafeUrl(url: string): boolean {
  const trimmed = url.trim()
  if (!trimmed) return false
  try {
    const urlToCheck = HAS_EXPLICIT_SCHEME_RE.test(trimmed) ? trimmed : `http://${trimmed}`
    const parsed = new URL(urlToCheck)
    return (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'ftp:' ||
      parsed.protocol === 'ftps:'
    )
  } catch {
    return false
  }
}

/** 是否为浏览器内部或受限协议（如 chrome://、edge://、file://、view-source:、about:）。 */
export function isBrowserInternalUrl(url: string): boolean {
  const protocol = parseExplicitUrlProtocol(url)
  return protocol !== null && BROWSER_INTERNAL_PROTOCOLS.has(protocol)
}

/** 校验是否为可交由浏览器标签页、窗口或书签 API 处理的 URL。 */
export function isBrowserNavigableUrl(url: string): boolean {
  return isSafeUrl(url) || isBrowserInternalUrl(url)
}

/** 格式化 URL，如果没有协议则自动补全 https://。 */
export function formatUrl(url: string): string {
  const finalUrl = url.trim()
  if (!HAS_EXPLICIT_SCHEME_RE.test(finalUrl)) {
    return `https://${finalUrl}`
  }
  return finalUrl
}
