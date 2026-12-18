import { platformCapabilities } from '@platform/capabilities'

import type { PlatformFeatureKey } from './types'

export { platformCapabilities }
export type { PlatformCapabilities, PlatformFeatureKey, PlatformKind } from './types'

export function isFeatureAvailable(feature: PlatformFeatureKey): boolean {
  return platformCapabilities[feature]
}
