export function normalizeUrlForDedup(url: string): string {
  let normalized = url.trim().toLowerCase()
  normalized = normalized.replace(/^https?:\/\//, '')
  normalized = normalized.replace(/^www\./, '')
  normalized = normalized.replace(/\/+$/, '')
  return normalized
}

/** 校验 URL 是否合法。 */
export function isValidUrl(url: string): boolean {
  try {
    const urlToCheck = url.includes('://') ? url : `http://${url}`
    new URL(urlToCheck)
    return true
  } catch {
    return false
  }
}

/** 校验是否为安全 URL（http/https/ftp/ftps），用于书签、窗口创建等浏览器敏感 API。 */
export function isSafeUrl(url: string): boolean {
  try {
    const urlToCheck = url.includes('://') ? url : `http://${url}`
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

/** 格式化 URL，如果没有协议则自动补全 https://。 */
export function formatUrl(url: string): string {
  let finalUrl = url.trim()
  if (!finalUrl.includes('://')) {
    finalUrl = `https://${finalUrl}`
  }
  return finalUrl
}
