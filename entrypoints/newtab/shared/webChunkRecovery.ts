import { IS_WEB } from '@/shared/platform/capabilities'

const STALE_CHUNK_RELOAD_KEY = 'lemon-web-chunk-reload-at'
const STALE_CHUNK_RELOAD_COOLDOWN_MS = 30_000
const SW_UPDATE_WAIT_MS = 5_000
const STALE_CHUNK_ERROR_RE =
  /Failed to fetch dynamically imported module|Importing a module script failed|Unable to preload CSS|error loading dynamically imported module/i

let chunkRecoveryInstalled = false
let inflightRecovery: Promise<boolean> | null = null

export function isStaleChunkError(error: unknown): boolean {
  if (!IS_WEB) return false
  const message = error instanceof Error ? error.message : String(error ?? '')
  return STALE_CHUNK_ERROR_RE.test(message)
}

function canAttemptRecovery(): boolean {
  if (!IS_WEB || !import.meta.env.PROD || typeof window === 'undefined') return false
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false
  try {
    const now = Date.now()
    const last = Number(sessionStorage.getItem(STALE_CHUNK_RELOAD_KEY) || 0)
    if (last > 0 && now - last < STALE_CHUNK_RELOAD_COOLDOWN_MS) return false
    return true
  } catch {
    return false
  }
}

function markRecoveryReloaded(): boolean {
  try {
    const now = Date.now()
    const last = Number(sessionStorage.getItem(STALE_CHUNK_RELOAD_KEY) || 0)
    if (last > 0 && now - last < STALE_CHUNK_RELOAD_COOLDOWN_MS) return false
    sessionStorage.setItem(STALE_CHUNK_RELOAD_KEY, String(now))
    return true
  } catch {
    return false
  }
}

function resolveSwScopeUrl(): string | undefined {
  if (typeof location === 'undefined') return undefined
  const rawBase = import.meta.env.BASE_URL || './'
  const isAbsoluteBase = rawBase.startsWith('/')
  const normalizedBase = isAbsoluteBase ? (rawBase.endsWith('/') ? rawBase : `${rawBase}/`) : './'
  try {
    return new URL(normalizedBase, location.href).href
  } catch {
    return undefined
  }
}

async function waitForServiceWorkerUpdate(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  try {
    const scopeUrl = resolveSwScopeUrl()
    const registration = scopeUrl
      ? await navigator.serviceWorker.getRegistration(scopeUrl)
      : await navigator.serviceWorker.getRegistration()
    if (!registration) return

    await Promise.race([
      registration.update().catch(() => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, SW_UPDATE_WAIT_MS)),
    ])

    const pendingWorker = registration.installing ?? registration.waiting
    if (!pendingWorker || pendingWorker.state === 'activated') return

    await new Promise<void>((resolve) => {
      let settled = false
      const done = () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        pendingWorker.removeEventListener('statechange', onStateChange)
        navigator.serviceWorker.removeEventListener('controllerchange', done)
        resolve()
      }
      const onStateChange = () => {
        if (pendingWorker.state === 'activated' || pendingWorker.state === 'redundant') {
          done()
        }
      }
      const timer = setTimeout(done, SW_UPDATE_WAIT_MS)
      pendingWorker.addEventListener('statechange', onStateChange)
      navigator.serviceWorker.addEventListener('controllerchange', done, { once: true })
    })
  } catch {
    // 非安全上下文或受限环境跳过 SW 等待，直接走刷新兜底。
  }
}

/**
 * 网页生产环境遇到跨版本旧分包加载失败时，先拉起并等待新 SW 激活，再刷新一次恢复新版。
 */
export function recoverFromStaleChunk(): Promise<boolean> {
  if (!IS_WEB) return Promise.resolve(false)
  if (inflightRecovery) return inflightRecovery
  if (!canAttemptRecovery()) return Promise.resolve(false)

  inflightRecovery = (async () => {
    await waitForServiceWorkerUpdate()
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false
    if (!markRecoveryReloaded()) return false
    window.location.reload()
    return true
  })().finally(() => {
    inflightRecovery = null
  })

  return inflightRecovery
}

/** 在应用最早期安装 Vite 预加载失败监听，覆盖启动阶段与运行时懒加载分包。 */
export function installWebChunkErrorRecovery(): void {
  if (!IS_WEB || !import.meta.env.PROD || chunkRecoveryInstalled || typeof window === 'undefined') {
    return
  }
  chunkRecoveryInstalled = true
  window.addEventListener('vite:preloadError', (event) => {
    if (!canAttemptRecovery()) return
    event.preventDefault()
    void recoverFromStaleChunk()
  })
}

function getCurrentPageBuildId(): string | null {
  if (typeof document === 'undefined') return null
  return document.querySelector('meta[name="lemon-build-id"]')?.getAttribute('content') || null
}

/**
 * 监听网页版 Service Worker 后台完成新版本预缓存与激活，通知旧页提示用户刷新。
 */
export function subscribeWebUpdateReady(onReady: (buildId: string) => void): () => void {
  if (
    !IS_WEB ||
    !import.meta.env.PROD ||
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator)
  ) {
    return () => {}
  }

  const currentBuildId = getCurrentPageBuildId()
  if (!currentBuildId) return () => {}

  let disposed = false
  const notifiedBuildIds = new Set<string>()
  const handleMessage = (event: MessageEvent) => {
    if (disposed) return
    const data = event.data as { type?: unknown; buildId?: unknown } | null
    if (
      !data ||
      (data.type !== 'lemon-sw-updated' && data.type !== 'lemon-sw-build-id') ||
      typeof data.buildId !== 'string'
    ) {
      return
    }
    if (!data.buildId || data.buildId === currentBuildId || notifiedBuildIds.has(data.buildId)) {
      return
    }
    notifiedBuildIds.add(data.buildId)
    onReady(data.buildId)
  }

  navigator.serviceWorker.addEventListener('message', handleMessage)

  // 主动询问当前已激活的 SW 构建版本，覆盖“新 SW 在本页打开前已完成激活”的场景。
  const scopeUrl = resolveSwScopeUrl()
  const registrationTask = scopeUrl
    ? navigator.serviceWorker.getRegistration(scopeUrl)
    : navigator.serviceWorker.getRegistration()
  void registrationTask
    .then((registration) => {
      if (disposed) return
      registration?.active?.postMessage({ type: 'lemon-sw-query-build-id' })
    })
    .catch(() => {})

  return () => {
    disposed = true
    navigator.serviceWorker.removeEventListener('message', handleMessage)
  }
}
