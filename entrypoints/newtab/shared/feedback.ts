import { nextTick } from 'vue'

import type {
  ElMessageBoxOptions,
  MessageBoxData,
  MessageHandler,
  MessageParams,
  MessageParamsWithType,
  NotificationHandle,
  NotificationParams,
  NotificationParamsTyped,
} from 'element-plus'

function createLazyLoader<T>(loader: () => Promise<T>): () => Promise<T> {
  let task: Promise<T> | null = null
  return () => {
    if (!task) {
      task = loader().catch((error) => {
        task = null
        throw error
      })
    }
    return task
  }
}

const loadMessageBox = createLazyLoader(() =>
  Promise.all([
    import('element-plus/es/components/message-box/index'),
    import('element-plus/es/components/message-box/style/index'),
  ]).then(([mod]) => mod.ElMessageBox),
)

const loadMessage = createLazyLoader(() =>
  Promise.all([
    import('element-plus/es/components/message/index'),
    import('element-plus/es/components/message/style/index'),
  ]).then(([mod]) => mod.ElMessage),
)

const loadNotification = createLazyLoader(() =>
  Promise.all([
    import('element-plus/es/components/notification/index'),
    import('element-plus/es/components/notification/style/index'),
  ]).then(([mod]) => mod.ElNotification),
)

export async function alertMessageBox(
  message: string,
  title: string,
  options?: ElMessageBoxOptions,
): Promise<MessageBoxData> {
  return (await loadMessageBox()).alert(message, title, options)
}

export async function confirmMessageBox(
  message: string,
  title: string,
  options?: ElMessageBoxOptions,
): Promise<MessageBoxData> {
  return (await loadMessageBox()).confirm(message, title, options)
}

async function openMessage(options?: MessageParams): Promise<MessageHandler> {
  return (await loadMessage())(options)
}

export const showMessage = Object.assign(openMessage, {
  primary: async (options?: MessageParamsWithType): Promise<MessageHandler> =>
    (await loadMessage()).primary(options),
  success: async (options?: MessageParamsWithType): Promise<MessageHandler> =>
    (await loadMessage()).success(options),
  warning: async (options?: MessageParamsWithType): Promise<MessageHandler> =>
    (await loadMessage()).warning(options),
  info: async (options?: MessageParamsWithType): Promise<MessageHandler> =>
    (await loadMessage()).info(options),
  error: async (options?: MessageParamsWithType): Promise<MessageHandler> =>
    (await loadMessage()).error(options),
})

let notificationQueue: Promise<unknown> = Promise.resolve()

/**
 * ElNotification 创建时同步读取已存在通知的 offsetHeight 计算纵向偏移；
 * 但组件初始 visible=false（display: none），需等 nextTick 刷新可见后才有真实高度。
 * 串行化并等待一轮 nextTick，避免并发弹出（如首次启动双通知）时因高度为 0 互相重叠。
 */
function enqueueNotification<T>(task: () => Promise<T>): Promise<T> {
  const run = notificationQueue.then(task)
  notificationQueue = run.then(
    () => nextTick(),
    () => {},
  )
  return run
}

async function openNotification(options?: NotificationParams): Promise<NotificationHandle> {
  return enqueueNotification(async () => (await loadNotification())(options))
}

export const showNotification = Object.assign(openNotification, {
  primary: (options?: NotificationParamsTyped): Promise<NotificationHandle> =>
    enqueueNotification(async () => (await loadNotification()).primary(options)),
  success: (options?: NotificationParamsTyped): Promise<NotificationHandle> =>
    enqueueNotification(async () => (await loadNotification()).success(options)),
  warning: (options?: NotificationParamsTyped): Promise<NotificationHandle> =>
    enqueueNotification(async () => (await loadNotification()).warning(options)),
  info: (options?: NotificationParamsTyped): Promise<NotificationHandle> =>
    enqueueNotification(async () => (await loadNotification()).info(options)),
  error: (options?: NotificationParamsTyped): Promise<NotificationHandle> =>
    enqueueNotification(async () => (await loadNotification()).error(options)),
})
