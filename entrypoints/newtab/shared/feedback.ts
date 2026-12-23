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

async function openNotification(options?: NotificationParams): Promise<NotificationHandle> {
  return (await loadNotification())(options)
}

export const showNotification = Object.assign(openNotification, {
  primary: async (options?: NotificationParamsTyped): Promise<NotificationHandle> =>
    (await loadNotification()).primary(options),
  success: async (options?: NotificationParamsTyped): Promise<NotificationHandle> =>
    (await loadNotification()).success(options),
  warning: async (options?: NotificationParamsTyped): Promise<NotificationHandle> =>
    (await loadNotification()).warning(options),
  info: async (options?: NotificationParamsTyped): Promise<NotificationHandle> =>
    (await loadNotification()).info(options),
  error: async (options?: NotificationParamsTyped): Promise<NotificationHandle> =>
    (await loadNotification()).error(options),
})
