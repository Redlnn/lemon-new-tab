import { browser } from '#imports'

export async function inspectSettings() {
  const storedSettings: {
    settings$: { v?: number } | null
    settings: { version: string | number | null; [key: string]: unknown } | null
  } = await browser.storage.local.get({
    settings$: null,
    settings: null,
  })

  if (storedSettings['settings$']?.v && storedSettings['settings$'].v <= 6) {
    return { compatible: false, hasSettings: storedSettings.settings !== null }
  }

  if (storedSettings.settings?.version) {
    let isInvalidSettings = false

    if (typeof storedSettings.settings.version === 'string') {
      // 远古配置文件
      isInvalidSettings = true
    } else if (storedSettings.settings.version <= 6) {
      isInvalidSettings = true
    }
    if (!('pluginVersion' in storedSettings.settings)) {
      // 早期版本没有 pluginVersion 字段，说明配置文件非常古老，直接清除重置
      isInvalidSettings = true
    }

    if (isInvalidSettings) {
      return { compatible: false, hasSettings: true }
    }
  }

  return { compatible: true, hasSettings: storedSettings.settings !== null }
}

export async function shouldStartApp() {
  const result = await inspectSettings()
  if (result.compatible) return { canStart: true, hasSettings: result.hasSettings }

  const { handleInvalidSettings } = await import('./handleInvalid')
  await handleInvalidSettings()
  return { canStart: false, hasSettings: result.hasSettings }
}
