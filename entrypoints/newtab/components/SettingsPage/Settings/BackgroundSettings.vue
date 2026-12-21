<script setup lang="ts">
import { hasHostPermission } from '@platform/features'
import { useTranslation } from 'i18next-vue'
import BubbleChartRound from '~icons/ic/round-bubble-chart'

import { BgType, isDynamicBgType } from '@/shared/enums'
import { CAP_PERMISSIONS } from '@/shared/platform/capabilities'
import { useSettingsStore } from '@/shared/settings'

import { useAppDialogs } from '@newtab/composables/appDialogs'
import {
  applyBackgroundParallaxSetting,
  isMotionParallaxSupported,
} from '@newtab/composables/useBackgroundParallax'
import {
  PermissionContext,
  PermissionResult,
  usePermission,
} from '@newtab/composables/usePermission'
import { isOnlyTouchDevice } from '@newtab/shared/touch'
import { useLocalWallpaperStore } from '@newtab/shared/wallpaper'

import SyncAvailabilityIcon from '../components/SyncAvailabilityIcon.vue'

import SettingsSection from './SettingsSection.vue'
import SettingsSwitch from './SettingsSwitch.vue'

const { t } = useTranslation('settings')

const settings = useSettingsStore()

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
    !CAP_PERMISSIONS ||
    settings.background.bgType !== BgType.Online ||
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
  () => [settings.background.bgType, settings.background.online.url],
  refreshBackgroundAvailability,
  { immediate: true },
)

const beforeCacheChange = async () => {
  // 已经开了就是想要关，所以允许关
  if (settings.background.online.cache.enabled) return true
  // 不是在线壁纸不允许开
  if (settings.background.bgType !== BgType.Online) return false
  // 没有在线壁纸url不给开
  if (!settings.background.online.url) return false

  if (!CAP_PERMISSIONS) {
    ElMessage.success({
      message: `${t('settings:background.cache.nextStartup')} · ${t('settings:background.cache.webNextStartupNote')}`,
      duration: 5000,
    })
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
            v-if="settings.background.bgType === BgType.Local"
            catalog-key="wallpaper.light"
            wallpaper-variant="light"
            :wallpaper="localWallpaper"
          />
          <SyncAvailabilityIcon
            v-else-if="settings.background.bgType === BgType.Online"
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
        :tip="t('background.showDownloadBtnNote')"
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
        :disabled="isDynamicBgType(settings.background.bgType)"
        :disabled-tip="t('background.dynamicUnsupportedTip')"
        :label="t('background.fasterBgAnim')"
      />
      <SettingsSwitch
        v-model="settings.background.parallax"
        :disabled="
          isDynamicBgType(settings.background.bgType) ||
          (isOnlyTouchDevice && !isMotionParallaxSupported)
        "
        :disabled-tip="
          isDynamicBgType(settings.background.bgType)
            ? t('background.dynamicUnsupportedTip')
            : isOnlyTouchDevice && !isMotionParallaxSupported
              ? t('background.parallaxUnsupported')
              : undefined
        "
        :label="t('background.parallax')"
        @change="(value) => void applyBackgroundParallaxSetting(Boolean(value), t)"
      />
    </SettingsSection>

    <SettingsSection section="appearance" grid>
      <div
        v-if="settings.background.bgType !== BgType.None"
        class="settings__item settings__item--vertical"
      >
        <div class="settings__label">{{ t('background.blur') }}</div>
        <el-slider
          v-model="settings.background.blur"
          :show-tooltip="false"
          :disabled="isDynamicBgType(settings.background.bgType)"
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
        <el-tooltip
          :content="t('background.cache.disabledTip')"
          :disabled="settings.background.bgType === BgType.Online"
          placement="top"
          popper-class="settings-tip-popper"
        >
          <span class="settings__switch-tooltip-trigger">
            <el-switch
              v-model="settings.background.online.cache.enabled"
              :disabled="settings.background.bgType !== BgType.Online"
              :before-change="beforeCacheChange"
            />
          </span>
        </el-tooltip>
      </div>
      <SettingsSwitch
        v-model="settings.background.online.cache.noExpires"
        :disabled="!settings.background.online.cache.enabled"
        :disabled-tip="t('common.enableOptionFirstTip', { option: t('background.cache.label') })"
        :label="t('background.cache.noExpires')"
      />
      <div class="settings__item settings__item--horizontal settings-control-wide">
        <div class="settings__label">{{ t('background.cache.duration') }}</div>
        <el-input-number
          v-model="settings.background.online.cache.duration"
          :disabled="
            settings.background.bgType !== BgType.Online ||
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
      </div>
    </SettingsSection>
  </div>
</template>
