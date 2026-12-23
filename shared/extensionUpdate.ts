import { storage } from '#imports'
import { browser } from 'wxt/browser'

export type ExtensionUpdateNoticeType = 'prompt' | 'toast' | null

type ExtensionUpdateNotice = {
  version: string
  promptShown: boolean
}

export type ExtensionUpdateMessage = { type: 'extension-update:consume-notice' }

const extensionUpdateNoticeStorage = storage.defineItem<ExtensionUpdateNotice | null>(
  'session:extensionUpdateNotice',
  { fallback: null },
)

export async function markExtensionUpdateAvailable(version: string): Promise<void> {
  await extensionUpdateNoticeStorage.setValue({ version, promptShown: false })
}

export async function consumeExtensionUpdateNotice(): Promise<'prompt' | 'toast' | null> {
  const notice = await extensionUpdateNoticeStorage.getValue()
  if (!notice) return null

  if (!notice.promptShown) {
    await extensionUpdateNoticeStorage.setValue({ ...notice, promptShown: true })
    return 'prompt'
  }

  return 'toast'
}

export function isExtensionUpdateMessage(message: unknown): message is ExtensionUpdateMessage {
  return (
    typeof message === 'object' &&
    message !== null &&
    (message as { type?: unknown }).type === 'extension-update:consume-notice'
  )
}

export function requestExtensionUpdateNotice(): Promise<ExtensionUpdateNoticeType> {
  return browser.runtime.sendMessage({
    type: 'extension-update:consume-notice',
  } satisfies ExtensionUpdateMessage)
}

/** 监听浏览器后台下载好扩展新版本（runtime.onUpdateAvailable），让已打开的标签页实时收到提示。 */
export function subscribeExtensionUpdateAvailable(onAvailable: () => void): () => void {
  return extensionUpdateNoticeStorage.watch((next, prev) => {
    if (next && next.version !== prev?.version) {
      onAvailable()
    }
  })
}
