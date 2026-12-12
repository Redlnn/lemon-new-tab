import { DEFAULT_SYNC_SCOPE } from '@/shared/webdavSync/domains'
import { normalizeLocalSyncState, webDavSyncStateStorage } from '@/shared/webdavSync/localState'
import type { LocalSyncStateV1 } from '@/shared/webdavSync/types'

const state = shallowRef<LocalSyncStateV1>({
  configured: false,
  enabled: true,
  paused: false,
  deviceId: '',
  deviceName: '',
  resourceOmissions: [],
  scope: { ...DEFAULT_SYNC_SCOPE },
  encrypted: false,
})

let initialized = false

export function setWebDavSyncState(value: LocalSyncStateV1) {
  state.value = normalizeLocalSyncState(value)
}

export function useWebDavSyncState() {
  if (!initialized) {
    initialized = true
    void webDavSyncStateStorage.getValue().then(setWebDavSyncState)
    webDavSyncStateStorage.watch(setWebDavSyncState)
  }
  return readonly(state)
}
