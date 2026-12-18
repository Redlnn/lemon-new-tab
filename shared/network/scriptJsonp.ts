import { platformCapabilities } from '@/shared/platform/capabilities'

import { EnhancedFetchError } from './fetch'

export interface ScriptJsonpOptions {
  url: string
  callbackParam: string
  charset?: string
  timeout?: number
  signal?: AbortSignal
}

const VALID_CALLBACK_PARAM_RE = /^[a-zA-Z0-9_$-]+$/
let callbackSeq = 0

/**
 * 网页端跨域 JSONP 加载器（仅用于不支持 CORS 的固定搜索建议接口）。
 * 扩展端继续走 fetch，避免触碰 MV3 CSP 对远端脚本的限制。
 */
export function scriptJsonp<T = unknown>(options: ScriptJsonpOptions): Promise<T> {
  const { url, callbackParam, charset, timeout = 2000, signal } = options

  return new Promise<T>((resolve, reject) => {
    if (platformCapabilities.platform !== 'web') {
      reject(new Error('scriptJsonp is only allowed in web builds'))
      return
    }
    if (!VALID_CALLBACK_PARAM_RE.test(callbackParam)) {
      reject(new Error(`Invalid JSONP callback param: ${callbackParam}`))
      return
    }
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
      return
    }

    let requestUrl: URL
    try {
      requestUrl = new URL(url)
    } catch {
      reject(new Error(`Invalid JSONP URL: ${url}`))
      return
    }
    if (requestUrl.protocol !== 'https:') {
      reject(new Error(`JSONP requires HTTPS URL: ${url}`))
      return
    }

    const callbackName = `__lemonJsonp_${Date.now().toString(36)}_${++callbackSeq}`
    requestUrl.searchParams.set(callbackParam, callbackName)

    const script = document.createElement('script')
    script.async = true
    script.referrerPolicy = 'no-referrer'
    if (charset) script.charset = charset

    const win = window as unknown as Record<string, unknown>
    let settled = false
    let cleanupTimer: ReturnType<typeof setTimeout> | undefined

    const removeCallback = () => {
      delete win[callbackName]
      if (cleanupTimer !== undefined) {
        clearTimeout(cleanupTimer)
        cleanupTimer = undefined
      }
    }

    const detach = (keepNoopCallback = false) => {
      clearTimeout(timeoutId)
      signal?.removeEventListener('abort', onAbort)
      script.onload = null
      script.onerror = null
      script.remove()
      if (keepNoopCallback) {
        // 中止或超时后脚本可能稍晚到达，暂留空回调避免全局 ReferenceError，随后自动清理。
        win[callbackName] = () => removeCallback()
        cleanupTimer = setTimeout(removeCallback, 15_000)
      } else {
        removeCallback()
      }
    }

    const onAbort = () => {
      if (settled) return
      settled = true
      detach(true)
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'))
    }

    const timeoutId = setTimeout(() => {
      if (settled) return
      settled = true
      detach(true)
      reject(new EnhancedFetchError(`JSONP timed out after ${timeout}ms: ${url}`, 'timeout', url))
    }, timeout)

    signal?.addEventListener('abort', onAbort, { once: true })

    win[callbackName] = (payload: T) => {
      if (settled) return
      settled = true
      detach(false)
      resolve(payload)
    }

    script.onload = () => {
      if (settled) return
      settled = true
      detach(false)
      reject(new EnhancedFetchError(`Invalid JSONP response from ${url}`, 'invalid-data', url))
    }

    script.onerror = () => {
      if (settled) return
      settled = true
      detach(false)
      reject(new EnhancedFetchError(`JSONP request failed: ${url}`, 'network', url))
    }

    script.src = requestUrl.toString()
    document.head.appendChild(script)
  })
}
