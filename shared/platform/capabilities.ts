import type { PlatformCapabilities, PlatformFeatureKey } from './types'

export const IS_WEB = __LEMON_IS_WEB__
export const CAP_BOOKMARKS = !__LEMON_IS_WEB__
export const CAP_TOP_SITES = !__LEMON_IS_WEB__
export const CAP_BROWSER_HISTORY = !__LEMON_IS_WEB__
export const CAP_REMOTE_FAVICONS = !__LEMON_IS_WEB__
export const CAP_REMOTE_IMAGES = !__LEMON_IS_WEB__
export const CAP_YIYAN = !__LEMON_IS_WEB__
export const CAP_WEBDAV_SYNC = !__LEMON_IS_WEB__
export const CAP_RETIRED_CLOUD_SYNC = !__LEMON_IS_WEB__
export const CAP_OPEN_IN_NEW_WINDOW = !__LEMON_IS_WEB__
export const CAP_OPEN_IN_INCOGNITO = !__LEMON_IS_WEB__
export const CAP_EXTENSION_UPDATE = !__LEMON_IS_WEB__
export const CAP_PERMISSIONS = !__LEMON_IS_WEB__
export const CAP_FAVICON_CACHE_HINT = !__LEMON_IS_WEB__

export const platformCapabilities: PlatformCapabilities = {
  platform: IS_WEB ? 'web' : 'extension',
  bookmarks: CAP_BOOKMARKS,
  topSites: CAP_TOP_SITES,
  browserHistory: CAP_BROWSER_HISTORY,
  remoteFavicons: CAP_REMOTE_FAVICONS,
  remoteImages: CAP_REMOTE_IMAGES,
  yiyan: CAP_YIYAN,
  webdavSync: CAP_WEBDAV_SYNC,
  retiredCloudSync: CAP_RETIRED_CLOUD_SYNC,
  openInNewWindow: CAP_OPEN_IN_NEW_WINDOW,
  openInIncognito: CAP_OPEN_IN_INCOGNITO,
  extensionUpdate: CAP_EXTENSION_UPDATE,
  permissions: CAP_PERMISSIONS,
  faviconCacheHint: CAP_FAVICON_CACHE_HINT,
}

export type { PlatformCapabilities, PlatformFeatureKey, PlatformKind } from './types'

export function isFeatureAvailable(feature: PlatformFeatureKey): boolean {
  return platformCapabilities[feature]
}
