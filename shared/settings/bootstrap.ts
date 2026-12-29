import { getLocalValues } from '@platform/storage'

import { isPlainRecord } from '@/shared/json'
import type { MonetColors } from '@/shared/theme/monetStorage'
import type { UiPreferencesV1 } from '@/shared/uiPreferences'

import { type CURRENT_CONFIG_SCHEMA, CURRENT_CONFIG_VERSION } from './current'

function isCurrentSettingsCandidate(
  value: unknown,
  metaVersion: unknown,
): value is CURRENT_CONFIG_SCHEMA {
  return (
    isPlainRecord(value) &&
    'pluginVersion' in value &&
    value.version === CURRENT_CONFIG_VERSION &&
    metaVersion === CURRENT_CONFIG_VERSION
  )
}

export async function inspectSettings() {
  const raw = await getLocalValues(['settings$', 'settings', 'uiPreferences', 'monetColors'])
  const storedSettings = {
    settings$: (raw.settings$ as { v?: number } | null | undefined) ?? null,
    settings:
      (raw.settings as
        | { version: string | number | null; [key: string]: unknown }
        | null
        | undefined) ?? null,
  }
  const uiPreferences: UiPreferencesV1 = (raw.uiPreferences as
    | UiPreferencesV1
    | null
    | undefined) ?? { version: 1 }
  const monetColors: MonetColors | null =
    (raw.monetColors as MonetColors | null | undefined) ?? null

  if (storedSettings['settings$']?.v && storedSettings['settings$'].v <= 6) {
    return {
      compatible: false,
      hasSettings: storedSettings.settings !== null,
      preloadedSettings: undefined,
      uiPreferences,
      monetColors,
    }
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
      return {
        compatible: false,
        hasSettings: true,
        preloadedSettings: undefined,
        uiPreferences,
        monetColors,
      }
    }
  }

  const preloadedSettings = isCurrentSettingsCandidate(raw.settings, storedSettings.settings$?.v)
    ? raw.settings
    : undefined

  return {
    compatible: true,
    hasSettings: storedSettings.settings !== null,
    preloadedSettings,
    uiPreferences,
    monetColors,
  }
}

export async function runInvalidSettingsRecovery() {
  const { handleInvalidSettings } = await import('./handleInvalid')
  await handleInvalidSettings()
}

export async function shouldStartApp() {
  const result = await inspectSettings()
  if (result.compatible) {
    return {
      canStart: true,
      hasSettings: result.hasSettings,
      preloadedSettings: result.preloadedSettings,
      uiPreferences: result.uiPreferences,
      monetColors: result.monetColors,
    }
  }

  await runInvalidSettingsRecovery()
  return {
    canStart: false,
    hasSettings: result.hasSettings,
    preloadedSettings: undefined,
    uiPreferences: result.uiPreferences,
    monetColors: result.monetColors,
  }
}
