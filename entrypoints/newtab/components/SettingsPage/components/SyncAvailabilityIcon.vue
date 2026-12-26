<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import CloudOffRound from '~icons/ic/round-cloud-off'

import { CAP_WEBDAV_SYNC } from '@/shared/platform/capabilities'
import {
  getSyncAvailability,
  type SyncCatalogKey,
  type WallpaperAvailabilityContext,
} from '@/shared/webdavSync/catalog'

import { isOnlyTouchDevice } from '@newtab/shared/touch'

import { useWebDavSyncState } from '../composables/useWebDavSyncState'

const props = defineProps<{
  catalogKey: SyncCatalogKey
  pendingPermission?: 'favicon' | 'monet' | 'wallpaper'
  wallpaper?: WallpaperAvailabilityContext
  wallpaperVariant?: 'dark' | 'light'
}>()

const { t } = useTranslation('settings')
const syncState = CAP_WEBDAV_SYNC ? useWebDavSyncState() : null
const availability = computed(() =>
  syncState
    ? getSyncAvailability(props.catalogKey, {
        scope: syncState.value.scope,
        pendingPermissions: props.pendingPermission
          ? new Set([props.pendingPermission])
          : undefined,
        wallpapers:
          props.wallpaper && props.wallpaperVariant
            ? { [props.wallpaperVariant]: props.wallpaper }
            : undefined,
      })
    : { state: 'included' as const },
)
const label = computed(() =>
  availability.value.state === 'included' ? '' : t(availability.value.reasonKey),
)
</script>

<template>
  <el-tooltip
    v-if="availability.state !== 'included'"
    :content="label"
    placement="top"
    :trigger="isOnlyTouchDevice ? 'click' : 'hover'"
  >
    <button type="button" class="sync-availability-btn" :aria-label="label">
      <cloud-off-round class="sync-availability-icon" aria-hidden="true" />
    </button>
  </el-tooltip>
</template>

<style scoped>
.sync-availability-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  margin-inline-start: 0.3em;
  vertical-align: -0.14em;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  background: transparent;
  border: 0;
}

.sync-availability-icon {
  width: 1em;
  height: 1em;
}
</style>
