import { browser, type Browser } from 'wxt/browser'

export function onInternalMessage<T>(
  guard: (message: unknown) => message is T,
  handler: (message: T, sender: Browser.runtime.MessageSender) => unknown,
): void {
  browser.runtime.onMessage.addListener(
    (message: unknown, sender: Browser.runtime.MessageSender) => {
      if (sender.id && sender.id !== browser.runtime.id) return undefined
      return guard(message) ? handler(message, sender) : undefined
    },
  )
}
