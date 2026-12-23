<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

import { BgType } from '@/shared/enums'
import { CAP_PERMISSIONS } from '@/shared/platform/capabilities'
import { useSettingsStore } from '@/shared/settings'

import {
  PermissionContext,
  PermissionResult,
  usePermission,
} from '@newtab/composables/usePermission'
import { isOnlyTouchDevice } from '@newtab/shared/touch'

import SyncAvailabilityIcon from './SyncAvailabilityIcon.vue'

defineProps<{
  showNote?: boolean
}>()

const { t } = useTranslation('settings')
const settings = useSettingsStore()
const { checkAndRequestPermission } = usePermission()

const isDisabled = computed(
  () => settings.background.bgType !== BgType.Online && !settings.background.online.cache.enabled,
)

const beforeCacheChange = async (): Promise<boolean> => {
  // 已经开了就是想要关，所以允许关
  if (settings.background.online.cache.enabled) return true
  // 不是在线壁纸不允许开
  if (settings.background.bgType !== BgType.Online) return false
  // 没有在线壁纸 url 不给开
  if (!settings.background.online.url) return false

  if (!CAP_PERMISSIONS) {
    ElMessage.success({
      message: `${t('settings:background.cache.nextStartup')} · ${t('web:settings.background.cache.nextStartupNote')}`,
      duration: 5000,
    })
    return true
  }

  let hostname: string
  try {
    hostname = new URL(settings.background.online.url).hostname
  } catch {
    return false
  }
  const result = await checkAndRequestPermission(hostname, true, PermissionContext.WallpaperCache)
  const res = result === PermissionResult.GrantedAll
  if (res) ElMessage.success(t('settings:background.cache.nextStartup'))
  else ElMessage.warning(t('settings:background.warning.cacheDisabled'))
  return res
}
</script>

<template>
  <div
    class="settings__item settings__item--horizontal"
    :class="{ 'settings__item--with-note': showNote }"
  >
    <div class="settings__label">
      {{ t('background.cache.label') }}
      <SyncAvailabilityIcon catalog-key="onlineWallpaperCache" />
    </div>
    <el-tooltip
      :content="t('background.cache.disabledTip')"
      :disabled="!isDisabled || showNote"
      placement="top"
      :trigger="isOnlyTouchDevice ? 'click' : 'hover'"
      popper-class="settings-tip-popper"
    >
      <span class="settings__switch-tooltip-trigger">
        <el-switch
          v-model="settings.background.online.cache.enabled"
          :disabled="isDisabled"
          :before-change="beforeCacheChange"
        />
      </span>
    </el-tooltip>
    <p v-if="showNote" class="settings__item-note">{{ t('background.cache.disabledTip') }}</p>
  </div>
</template>
