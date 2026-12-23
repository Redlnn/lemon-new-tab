import { defineStorageItem } from '@platform/storage'

import { coordinateStorage } from '@/shared/storage/syncWrite'

import type { ColorModePreference } from './webdavSync/types.ts'

export interface UiPreferencesV1 {
  version: 1
  language?: string
  colorMode?: ColorModePreference
}

const rawStorage = defineStorageItem<UiPreferencesV1>('local:uiPreferences', {
  fallback: { version: 1 },
})

export const uiPreferencesStorage = coordinateStorage(rawStorage)

export function getUiPreferences(): Promise<UiPreferencesV1> {
  return uiPreferencesStorage.getValue()
}

export function patchUiPreferences(patch: Partial<Omit<UiPreferencesV1, 'version'>>) {
  const changes = { ...patch }
  return uiPreferencesStorage.updateValue((current) => ({ ...current, ...changes, version: 1 }))
}
