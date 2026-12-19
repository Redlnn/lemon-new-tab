import { getLocalWebDavSyncState, watchLocalWebDavSyncState } from '@platform/sync'

import { platformCapabilities } from '@/shared/platform/capabilities'
import { DEFAULT_SYNC_SCOPE } from '@/shared/webdavSync/domains'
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
  state.value = value
}

export function useWebDavSyncState() {
  if (!initialized && platformCapabilities.webdavSync) {
    initialized = true
    void getLocalWebDavSyncState().then(setWebDavSyncState)
    watchLocalWebDavSyncState(setWebDavSyncState)
  }
  return readonly(state)
}
