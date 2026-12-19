import { defineStorageItem } from '@platform/storage'

import { coordinateStorage } from '@/shared/storage/syncWrite'

interface CustomSearchEngine {
  id: string
  name: string
  url: string
  icon?: string
}

export interface CustomSearchEngineStorage {
  items: CustomSearchEngine[]
}

export const defaultCustomSearchEngine: CustomSearchEngineStorage = { items: [] }

const rawStorage = defineStorageItem<CustomSearchEngineStorage>('local:customSearchEngine', {
  fallback: { items: [] },
})

export const customSearchEngineStorage = coordinateStorage(rawStorage)
