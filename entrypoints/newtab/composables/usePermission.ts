import { ref, watch, type Ref } from 'vue'

import { hasAllHostPermission, hasHostPermission } from '@platform/features'

import { CAP_PERMISSIONS } from '@/shared/platform/capabilities'

export const PermissionResult = {
  GrantedAll: 'granted-all',
  GrantedCurrent: 'granted-current',
  DeniedByUser: 'denied-by-user',
  DeniedByBrowser: 'denied-by-browser',
} as const
export type PermissionResult = (typeof PermissionResult)[keyof typeof PermissionResult]

export const PermissionContext = {
  OnlineWallpaper: 'onlineWallpaper',
  WallpaperCache: 'wallpaperCache',
  FaviconCache: 'faviconCache',
  MonetColor: 'monetColor',
} as const
export type PermissionContext = (typeof PermissionContext)[keyof typeof PermissionContext]

interface PermissionState {
  permissionDialogVisible: Ref<boolean>
  currentHostname: Ref<string>
  currentOnlyAll: Ref<boolean>
  currentContext: Ref<PermissionContext>
}

let permissionState: PermissionState | null = null
let permissionResolve: ((value: PermissionResult) => void) | null = null

function getPermissionState(): PermissionState {
  if (!permissionState) {
    const permissionDialogVisible = ref(false)
    permissionState = {
      permissionDialogVisible,
      currentHostname: ref(''),
      currentOnlyAll: ref(false),
      currentContext: ref<PermissionContext>(PermissionContext.OnlineWallpaper),
    }
    if (CAP_PERMISSIONS) {
      watch(
        permissionDialogVisible,
        (visible) => {
          if (visible) return
          const resolve = permissionResolve
          permissionResolve = null
          resolve?.(PermissionResult.DeniedByUser)
        },
        { flush: 'sync' },
      )
    }
  }
  return permissionState
}

export function usePermission() {
  if (!CAP_PERMISSIONS) {
    return {
      permissionDialogVisible: ref(false),
      currentHostname: ref(''),
      currentOnlyAll: ref(false),
      currentContext: ref<PermissionContext>(PermissionContext.OnlineWallpaper),
      onPermissionDialogResult: () => {},
      checkAndRequestPermission: async (): Promise<PermissionResult> =>
        PermissionResult.DeniedByBrowser,
    }
  }

  const state = getPermissionState()

  const onPermissionDialogResult = (result: PermissionResult) => {
    const resolve = permissionResolve
    permissionResolve = null
    state.permissionDialogVisible.value = false
    resolve?.(result)
  }

  const checkAndRequestPermission = async (
    hostname: string,
    onlyAll: boolean = false,
    context: PermissionContext = PermissionContext.OnlineWallpaper,
  ): Promise<PermissionResult> => {
    if (await hasAllHostPermission()) {
      return PermissionResult.GrantedAll
    }
    if (!onlyAll && (await hasHostPermission([`*://${hostname}/*`]))) {
      return PermissionResult.GrantedCurrent
    }

    state.currentHostname.value = hostname
    state.currentOnlyAll.value = onlyAll
    state.currentContext.value = context
    state.permissionDialogVisible.value = true

    return new Promise<PermissionResult>((resolve) => {
      permissionResolve = resolve
    })
  }

  return {
    ...state,
    onPermissionDialogResult,
    checkAndRequestPermission,
  }
}
