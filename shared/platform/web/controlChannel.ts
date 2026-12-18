const CONTROL_CHANNEL_NAME = 'lemon-app-control'

interface ControlMessage {
  type: 'reload'
}

let writesSuspended = false
let reloadScheduled = false
let channel: BroadcastChannel | null = null

export function scheduleWebAppReload(): void {
  writesSuspended = true
  if (!reloadScheduled && typeof window !== 'undefined') {
    reloadScheduled = true
    window.location.reload()
  }
}

function ensureControlChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null
  if (!channel) {
    channel = new BroadcastChannel(CONTROL_CHANNEL_NAME)
    channel.addEventListener('message', (event: MessageEvent<ControlMessage>) => {
      if (event.data?.type !== 'reload') return
      scheduleWebAppReload()
    })
  }
  return channel
}

// 模块初始化即挂载监听，确保其他标签页触发重置或全量导入时当前页立刻停止回写并重载。
ensureControlChannel()

export function isWebWritesSuspended(): boolean {
  return writesSuspended
}

export function suspendWebWrites(): void {
  writesSuspended = true
}

export function broadcastWebAppReload(): void {
  ensureControlChannel()?.postMessage({ type: 'reload' } satisfies ControlMessage)
}
