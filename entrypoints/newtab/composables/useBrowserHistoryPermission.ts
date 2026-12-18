import {
  hasHistoryPermission,
  requestHistoryPermission,
  subscribePermissionChanges,
} from '@platform/features'

import { platformCapabilities } from '@/shared/platform/capabilities'

/** 授权是设备状态，不能由同步设置或查询过程隐式申请。 */
export function useBrowserHistoryPermission() {
  const granted = ref(false)
  if (!platformCapabilities.browserHistory || !platformCapabilities.permissions) {
    return {
      granted,
      request: async () => false,
    }
  }

  let revision = 0
  const refresh = async () => {
    const current = ++revision
    const value = await hasHistoryPermission().catch(() => false)
    if (current === revision) granted.value = value
  }
  const stopListening = subscribePermissionChanges(
    (permissions) => {
      if (permissions?.includes('history')) void refresh()
    },
    (permissions) => {
      if (!permissions?.includes('history')) return
      revision++
      granted.value = false
    },
  )
  void refresh()
  onScopeDispose(() => {
    revision++
    stopListening()
  })
  return {
    granted,
    request: () =>
      requestHistoryPermission().then((allowed) => {
        revision++
        granted.value = allowed
        return allowed
      }),
  }
}
