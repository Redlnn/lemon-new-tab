<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import BubbleChartRound from '~icons/ic/round-bubble-chart'

import { hasHostPermission } from '@platform/features'

import { BgType, isDynamicBgType } from '@/shared/enums'
import { platformCapabilities } from '@/shared/platform/capabilities'
import { useEffectiveSettings, useSettingsStore } from '@/shared/settings'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import {
  PermissionContext,
  PermissionResult,
  usePermission,
} from '@newtab/composables/usePermission'
import { isOnlyTouchDevice } from '@newtab/shared/touch'
import { useLocalWallpaperStore } from '@newtab/shared/wallpaper'

import FeatureUnavailableTrigger from '../components/FeatureUnavailableTrigger.vue'
import SyncAvailabilityIcon from '../components/SyncAvailabilityIcon.vue'

import SettingsSection from './SettingsSection.vue'
import SettingsSwitch from './SettingsSwitch.vue'

const { t } = useTranslation('settings')

const settings = useSettingsStore()
const effective = useEffectiveSettings()

const predefineMaskColor = ['#f2f3f5', '#000']

const dialogs = useAppDialogs()

const { checkAndRequestPermission } = usePermission()
const library = useLocalWallpaperStore()
const onlinePermissionPending = ref(false)

const localWallpaper = computed(() => {
  const items = [...library.library.light.items, ...library.library.dark.items]
  return {
    selected: items.length > 0,
    partial: items.some(
      (item) =>
        item.mediaType === 'video' ||
        item.metadataFailed ||
        item.syncEligible === false ||
        (item.size ?? 0) > 20 * 1024 * 1024,
    ),
  }
})

async function refreshBackgroundAvailability() {
  await library.init()
  if (
    !platformCapabilities.onlineWallpaper ||
    !platformCapabilities.permissions ||
    effective.bgType.value !== BgType.Online ||
    !settings.background.online.url
  ) {
    onlinePermissionPending.value = false
    return
  }
  try {
    const origin = `${new URL(settings.background.online.url).origin}/*`
    onlinePermissionPending.value = !(await hasHostPermission([origin]))
  } catch {
    onlinePermissionPending.value = false
  }
}

watch(
  () => [effective.bgType.value, settings.background.online.url],
  refreshBackgroundAvailability,
  { immediate: true },
)

const beforeCacheChange = async () => {
  if (!platformCapabilities.onlineWallpaper) return false
  // 已经开了就是想要关，所以允许关
  if (settings.background.online.cache.enabled) return true
  // 不是在线壁纸不允许开
  if (effective.bgType.value !== BgType.Online) return false
  // 没有在线壁纸url不给开
  if (!settings.background.online.url) return false

  if (!platformCapabilities.permissions) {
    ElMessage.success(t('settings:background.cache.nextStartup'))
    return true
  }

  const { hostname } = new URL(settings.background.online.url)
  const result = await checkAndRequestPermission(hostname, true, PermissionContext.WallpaperCache)
  const res = result === PermissionResult.GrantedAll
  if (res) ElMessage.success(t('settings:background.cache.nextStartup'))
  else ElMessage.warning(t('settings:background.warning.cacheDisabled'))
  return res
}
</script>

<template>
  <div class="settings-page-grid">
    <SettingsSection section="source" mobile-open>
      <div class="settings__item settings__item--horizontal">
        <div class="settings__label">
          {{ t('background.change') }}
          <SyncAvailabilityIcon
            v-if="effective.bgType.value === BgType.Local"
            catalog-key="wallpaper.light"
            wallpaper-variant="light"
            :wallpaper="localWallpaper"
          />
          <SyncAvailabilityIcon
            v-else-if="effective.bgType.value === BgType.Online"
            catalog-key="onlineWallpaperUrl"
          />
          <SyncAvailabilityIcon
            v-if="onlinePermissionPending"
            catalog-key="permission.wallpaper"
            pending-permission="wallpaper"
          />
        </div>
        <el-button :icon="BubbleChartRound" @click="dialogs.open('background')">
          {{ t('search.clickToChange') }}
        </el-button>
      </div>
      <SettingsSwitch
        v-model="settings.background.showDownloadBtn"
        :label="t('background.showDownloadBtn')"
        :tip="
          t(
            platformCapabilities.bingWallpaper
              ? 'background.showDownloadBtnNote'
              : 'background.showDownloadBtnNoteWeb',
          )
        "
      />
    </SettingsSection>

    <SettingsSection section="behavior" grid>
      <SettingsSwitch
        v-model="settings.background.pauseWhenHidden"
        :label="t('background.pauseWhenHidden')"
        :tip="t('background.video.blurTip')"
      />
      <SettingsSwitch
        v-model="settings.background.pauseOnBlur"
        :disabled="!settings.background.pauseWhenHidden"
        :disabled-tip="
          t('common.enableOptionFirstTip', { option: t('background.pauseWhenHidden') })
        "
        :label="t('background.pauseWhenBlur')"
      />
      <SettingsSwitch
        v-model="settings.background.fastAnimation"
        :disabled="isDynamicBgType(effective.bgType.value)"
        :disabled-tip="t('background.dynamicUnsupportedTip')"
        :label="t('background.fasterBgAnim')"
      />
      <SettingsSwitch
        :class="{ 'settings__item--with-note': isOnlyTouchDevice }"
        v-model="settings.background.parallax"
        :disabled="isOnlyTouchDevice || isDynamicBgType(effective.bgType.value)"
        :disabled-tip="!isOnlyTouchDevice ? t('background.dynamicUnsupportedTip') : undefined"
        :label="t('background.parallax')"
        :note="isOnlyTouchDevice ? t('common.touchDeviceDisabledNote') : undefined"
      />
    </SettingsSection>

    <SettingsSection section="appearance" grid>
      <div
        v-if="effective.bgType.value !== BgType.None"
        class="settings__item settings__item--vertical"
      >
        <div class="settings__label">{{ t('background.blur') }}</div>
        <el-slider
          v-model="settings.background.blur"
          :show-tooltip="false"
          :disabled="isDynamicBgType(effective.bgType.value)"
        />
      </div>
      <SettingsSwitch v-model="settings.background.vignette" :label="t('background.vignette')" />
      <SettingsSwitch
        class="settings-control-wide"
        v-model="settings.background.mask.enabled"
        :label="t('background.mask.enable')"
      />
      <div
        class="settings__item settings__item--horizontal settings-control-wide settings-control-stackable"
      >
        <div class="settings__label">{{ t('background.mask.color') }}</div>
        <span>
          <span>{{ t('theme.mode.light') }}:&ensp;</span>
          <el-color-picker
            v-model="settings.background.mask.light"
            :predefine="predefineMaskColor"
            show-alpha
            @change="
              () => {
                if (settings.background.mask.light === null) {
                  settings.background.mask.light = '#f2f3f5'
                }
              }
            "
          />
          <span style="margin-left: 1em">{{ t('theme.mode.dark') }}:&ensp;</span>
          <el-color-picker
            v-model="settings.background.mask.night"
            :predefine="predefineMaskColor"
            show-alpha
            @change="
              () => {
                if (settings.background.mask.night === null) {
                  settings.background.mask.night = '#000'
                }
              }
            "
          />
        </span>
      </div>
    </SettingsSection>

    <SettingsSection section="data" grid>
      <div class="settings__item settings__item--horizontal">
        <div class="settings__label">
          {{ t('background.cache.label') }}
          <SyncAvailabilityIcon catalog-key="onlineWallpaperCache" />
        </div>
        <FeatureUnavailableTrigger
          v-if="!platformCapabilities.onlineWallpaper"
          feature="onlineWallpaper"
          :aria-label="t('background.cache.label')"
        >
          <el-switch v-model="settings.background.online.cache.enabled" disabled />
        </FeatureUnavailableTrigger>
        <el-tooltip
          v-else
          :content="t('background.cache.disabledTip')"
          :disabled="effective.bgType.value === BgType.Online"
          placement="top"
          popper-class="settings-tip-popper"
        >
          <span class="settings__switch-tooltip-trigger">
            <el-switch
              v-model="settings.background.online.cache.enabled"
              :disabled="effective.bgType.value !== BgType.Online"
              :before-change="beforeCacheChange"
            />
          </span>
        </el-tooltip>
      </div>
      <SettingsSwitch
        v-model="settings.background.online.cache.noExpires"
        unavailable-feature="onlineWallpaper"
        :disabled="!settings.background.online.cache.enabled"
        :disabled-tip="t('common.enableOptionFirstTip', { option: t('background.cache.label') })"
        :label="t('background.cache.noExpires')"
      />
      <div class="settings__item settings__item--horizontal settings-control-wide">
        <div class="settings__label">{{ t('background.cache.duration') }}</div>
        <FeatureUnavailableTrigger
          feature="onlineWallpaper"
          :aria-label="t('background.cache.duration')"
        >
          <el-input-number
            v-model="settings.background.online.cache.duration"
            :disabled="
              !platformCapabilities.onlineWallpaper ||
              effective.bgType.value !== BgType.Online ||
              !settings.background.online.cache.enabled ||
              settings.background.online.cache.noExpires
            "
            :step="0.1"
            :min="0.1"
            style="width: 150px"
          >
            <template #suffix>
              <span>{{ t('common.hour') }}</span>
            </template>
          </el-input-number>
        </FeatureUnavailableTrigger>
      </div>
    </SettingsSection>
  </div>
</template>
