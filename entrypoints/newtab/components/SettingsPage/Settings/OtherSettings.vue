<script setup lang="ts">
import { hasAllHostPermission } from '@platform/features'
import { disconnectPlatformSync, getPlatformSyncState, notifySyncDataChanged } from '@platform/sync'
import { ElCheckbox, ElLoading, ElRadio, ElRadioGroup, type CheckboxValueType } from 'element-plus'
import { useTranslation } from 'i18next-vue'
import DeleteForeverOutlined from '~icons/ic/outline-delete-forever'
import DownloadRound from '~icons/ic/round-download'
import FileUploadRound from '~icons/ic/round-file-upload'

import { downloadBlob } from '@/shared/download'
import { BgType } from '@/shared/enums'
import { ensureI18nNamespaces } from '@/shared/i18n'
import { clearFaviconCache } from '@/shared/media'
import { NoteSaveError } from '@/shared/notes'
import {
  CAP_PERMISSIONS,
  CAP_REMOTE_FAVICONS,
  CAP_RETIRED_CLOUD_SYNC,
  CAP_WEBDAV_SYNC,
  IS_WEB,
} from '@/shared/platform/capabilities'
import { defaultSettings, useSettingsStore } from '@/shared/settings'
import { clearExtensionData, reloadNewtabTabs } from '@/shared/settings/legacySettingsRecovery'
import { idbClearMany } from '@/shared/storage/idb'
import { clearWallpaperLibrary } from '@/shared/wallpaperLibrary'
import {
  applyPreparedBrowserImport,
  createBrowserJsonBackup,
  prepareBrowserImport,
} from '@/shared/webdavSync/browserBackup'
import { DELETE_REMOTE_CONFIRMATION } from '@/shared/webdavSync/messages'

import {
  PermissionContext,
  PermissionResult,
  usePermission,
} from '@newtab/composables/usePermission'

import OnlineWallpaperCacheSwitch from '../components/OnlineWallpaperCacheSwitch.vue'
import SettingsInfoTip from '../components/SettingsInfoTip.vue'
import SyncAvailabilityIcon from '../components/SyncAvailabilityIcon.vue'

import SettingsSection from './SettingsSection.vue'

const { t, i18next } = useTranslation('settings')

const settings = useSettingsStore()
const { checkAndRequestPermission } = usePermission()
const faviconPermissionPending = ref(false)

async function refreshFaviconPermission() {
  faviconPermissionPending.value =
    CAP_REMOTE_FAVICONS &&
    CAP_PERMISSIONS &&
    settings.faviconCacheEnabled &&
    !(await hasAllHostPermission())
}

watch(() => settings.faviconCacheEnabled, refreshFaviconPermission, { immediate: true })

const beforeFaviconCacheChange = async (): Promise<boolean> => {
  if (!CAP_REMOTE_FAVICONS) return false
  // 正在关闭 → 直接允许（不撤销 *://*/* 权限）
  if (settings.faviconCacheEnabled) return true

  // 正在开启 → 申请 *://*/* 权限
  const result = await checkAndRequestPermission(
    window.location.hostname,
    true,
    PermissionContext.FaviconCache,
  )
  const granted = result === PermissionResult.GrantedAll
  if (!granted) {
    ElMessage.warning(t('other.faviconCache.permissionDenied'))
  }
  return granted
}

async function confirmAndRun(
  message: string,
  title: string,
  onConfirm: () => void,
  options?: { confirmButtonText?: string; cancelButtonText?: string },
) {
  try {
    await ElMessageBox.confirm(message, title, {
      confirmButtonText: options?.confirmButtonText ?? t('newtab:common.confirm'),
      cancelButtonText: options?.cancelButtonText ?? t('newtab:common.no'),
      type: 'warning',
    })
  } catch {
    return
  }

  onConfirm()
}

async function confirmClearExtensionData() {
  const includeSync = ref(false)
  const deleteDirectory = ref(false)
  const syncState = CAP_WEBDAV_SYNC ? await getPlatformSyncState().catch(() => null) : null
  if (syncState?.configured) await ensureI18nNamespaces('webdav')
  const resetMode = ref<'delete' | 'keep'>('keep')
  try {
    await ElMessageBox.confirm(
      () =>
        h('div', null, [
          h(
            'p',
            { style: 'margin: 0 0 12px' },
            t(
              IS_WEB
                ? 'web:settings.other.purge.confirm.data.message'
                : 'other.purge.confirm.data.message',
            ),
          ),
          ...(CAP_RETIRED_CLOUD_SYNC
            ? [
                h(
                  ElCheckbox,
                  {
                    modelValue: includeSync.value,
                    'onUpdate:modelValue': (value: CheckboxValueType) =>
                      (includeSync.value = value === true),
                  },
                  () => t('other.purge.confirm.data.includeSync'),
                ),
              ]
            : []),
          ...(syncState?.configured
            ? [
                h('p', { style: 'margin: 16px 0 8px' }, t('other.purge.confirm.data.syncQuestion')),
                ...renderRemoteDispositionOptions(resetMode, deleteDirectory, {
                  keepLabel: t('other.purge.confirm.data.keepRemote'),
                  deleteLabel: t('other.purge.confirm.data.deleteRemote'),
                }),
              ]
            : []),
        ]),
      t(IS_WEB ? 'web:settings.other.purge.confirm.data.title' : 'other.purge.confirm.data.title'),
      {
        confirmButtonText: t('newtab:common.confirm'),
        cancelButtonText: t('newtab:common.no'),
        type: 'warning',
      },
    )
  } catch {
    return
  }

  const selectedMode = syncState?.configured ? resetMode.value : 'keep'
  if (syncState?.configured && selectedMode === 'delete') {
    try {
      const { value } = await ElMessageBox.prompt(
        t('other.purge.confirm.data.deleteRemotePrompt', { text: DELETE_REMOTE_CONFIRMATION }),
        t('other.purge.confirm.data.deleteRemoteTitle'),
        { showCancelButton: true },
      )
      if (value !== DELETE_REMOTE_CONFIRMATION) return
    } catch {
      return
    }
  }
  void clearExtensionDataAndReload(includeSync.value, selectedMode, deleteDirectory.value)
}

function renderRemoteDispositionOptions(
  disposition: { value: 'delete' | 'keep' },
  deleteDirectory: { value: boolean },
  labels: { keepLabel: string; deleteLabel: string },
) {
  return [
    h(
      ElRadioGroup,
      {
        modelValue: disposition.value,
        'onUpdate:modelValue': (value: string | number | boolean | undefined) => {
          if (value === 'delete' || value === 'keep') disposition.value = value
        },
      },
      () => [
        h(ElRadio, { value: 'keep' }, () => labels.keepLabel),
        h(ElRadio, { value: 'delete' }, () => labels.deleteLabel),
      ],
    ),
    ...(disposition.value === 'delete'
      ? [
          h('p', null, [
            h(
              ElCheckbox,
              {
                modelValue: deleteDirectory.value,
                'onUpdate:modelValue': (value: CheckboxValueType) =>
                  (deleteDirectory.value = value === true),
              },
              () => t('webdav:disconnect.deleteDirectory'),
            ),
          ]),
        ]
      : []),
  ]
}

async function confirmClearWallpaperData() {
  await confirmAndRun(
    t('other.purge.confirm.wallpaper.message'),
    t('other.purge.confirm.wallpaper.title'),
    clearWallpaperData,
  )
}

async function confirmClearIconCache() {
  if (!CAP_REMOTE_FAVICONS) return
  await confirmAndRun(
    t('other.purge.confirm.icon.message'),
    t('other.purge.confirm.icon.title'),
    clearIconCache,
  )
}

function showLoading(text: string) {
  return ElLoading.service({
    lock: true,
    text,
    body: true,
    background: 'var(--el-overlay-color-light)',
  })
}

async function showClearFailure(error: unknown) {
  const detail = error instanceof Error ? error.message : String(error)
  await ElMessageBox.alert(
    h('p', { style: 'margin: 0; overflow-wrap: anywhere' }, detail),
    t('other.purge.failed.title'),
    {
      confirmButtonText: t('other.purge.failed.refresh'),
      showClose: false,
      closeOnClickModal: false,
      closeOnPressEscape: false,
      type: 'error',
    },
  )
  location.reload()
}

async function runClearAndReload(text: string, task: () => Promise<void>) {
  const loading = showLoading(text)
  try {
    await task()
    if (!(await reloadNewtabTabs())) location.reload()
  } catch (error) {
    loading.close()
    console.error('Failed to clear data:', error)
    await showClearFailure(error)
  }
}

async function clearWallpaperData() {
  const resetSettings = () => {
    if (!IS_WEB) {
      settings.background.bgType = defaultSettings.background.bgType
    } else {
      settings.background.bgType = BgType.Meadow
      settings.background.dynamic.random = true
    }
    settings.background.rotation = { ...defaultSettings.background.rotation }
    settings.background.bing = { ...defaultSettings.background.bing }
    settings.background.online = {
      ...defaultSettings.background.online,
      cache: { ...defaultSettings.background.online.cache },
    }
  }

  await runClearAndReload(t('other.purge.confirm.wallpaper.purging'), async () => {
    await clearWallpaperLibrary()
    await idbClearMany(['wallpaperBing', 'onlineWallpaperCache'])
    resetSettings()
    await settings.save()
  })
}

async function clearExtensionDataAndReload(
  includeLegacySync: boolean,
  resetMode: 'delete' | 'keep',
  deleteDirectory: boolean,
) {
  await runClearAndReload(
    t(
      IS_WEB ? 'web:settings.other.purge.confirm.data.purging' : 'other.purge.confirm.data.purging',
    ),
    async () => {
      const state = CAP_WEBDAV_SYNC ? await getPlatformSyncState().catch(() => null) : null
      if (state?.configured) {
        await disconnectPlatformSync(
          resetMode === 'delete',
          resetMode === 'delete' ? DELETE_REMOTE_CONFIRMATION : undefined,
          deleteDirectory,
        )
      }
      await clearExtensionData({ includeSync: includeLegacySync })
    },
  )
}

async function clearIconCache() {
  if (!CAP_REMOTE_FAVICONS) return
  await runClearAndReload(t('other.purge.confirm.icon.purging'), clearFaviconCache)
}

const fileInput = useTemplateRef('fileInput')
async function openFilePicker() {
  await confirmAndRun(
    t('other.importExport.warningDialog.content'),
    t('other.importExport.warningDialog.title'),
    () => fileInput.value?.click(),
    {
      confirmButtonText: t('other.importExport.warningDialog.yes'),
      cancelButtonText: t('other.importExport.warningDialog.no'),
    },
  )
}

async function exportBackup() {
  const loading = showLoading(t('other.importExport.exporting'))
  try {
    const { json, omissions } = await createBrowserJsonBackup()
    downloadBlob(new Blob([json], { type: 'application/json' }), 'lemon-new-tab-backup.json')
    if (omissions.length)
      ElMessage.warning(t('other.importExport.omittedIcons', { count: omissions.length }))
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : t('other.importExport.unknownError'))
  } finally {
    loading.close()
  }
}

async function chooseImportMode(configured: boolean) {
  if (!configured) return 'replace' as const
  const mode = ref<'merge' | 'replace'>('merge')
  try {
    await ElMessageBox.confirm(
      () =>
        h('div', { class: 'backup-import-modes' }, [
          h('p', null, t('other.importExport.syncMode.description')),
          h(
            ElRadioGroup,
            {
              modelValue: mode.value,
              'onUpdate:modelValue': (value: string | number | boolean | undefined) => {
                if (value === 'merge' || value === 'replace') mode.value = value
              },
            },
            () => [
              h(ElRadio, { value: 'merge' }, () => t('other.importExport.syncMode.merge')),
              h(ElRadio, { value: 'replace' }, () => t('other.importExport.syncMode.replace')),
            ],
          ),
        ]),
      t('other.importExport.syncMode.title'),
      { type: 'warning' },
    )
    return mode.value
  } catch {
    return null
  }
}

async function disconnectBeforeReplacement() {
  await ensureI18nNamespaces('webdav')
  const disposition = ref<'delete' | 'keep'>('keep')
  const deleteDirectory = ref(false)
  await ElMessageBox.confirm(
    () =>
      h(
        'div',
        null,
        renderRemoteDispositionOptions(disposition, deleteDirectory, {
          keepLabel: t('other.importExport.syncMode.keepRemote'),
          deleteLabel: t('other.importExport.syncMode.deleteRemote'),
        }),
      ),
    t('other.importExport.syncMode.disconnectTitle'),
    { type: 'warning' },
  )
  if (disposition.value === 'delete') {
    const { value } = await ElMessageBox.prompt(
      t('other.importExport.syncMode.deletePrompt', { text: DELETE_REMOTE_CONFIRMATION }),
      t('other.importExport.syncMode.disconnectTitle'),
    )
    if (value !== DELETE_REMOTE_CONFIRMATION)
      throw new Error(t('other.importExport.syncMode.confirmMismatch'))
  }
  await disconnectPlatformSync(
    disposition.value === 'delete',
    disposition.value === 'delete' ? DELETE_REMOTE_CONFIRMATION : undefined,
    deleteDirectory.value,
  )
}

async function handleFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input?.files?.[0]
  if (!file) {
    ElMessage.error(
      t('other.importExport.importFailed', { reason: t('other.importExport.noFileSelected') }),
    )
    return
  }
  const loading = showLoading(t('other.importExport.validating'))
  let applying: ReturnType<typeof showLoading> | undefined
  try {
    const prepared = await prepareBrowserImport(file)
    loading.close()
    const state = CAP_WEBDAV_SYNC ? await getPlatformSyncState() : null
    const mode = await chooseImportMode(Boolean(state?.configured))
    if (!mode) return

    applying = showLoading(t('other.importExport.importing'))
    if (mode === 'replace') {
      if (state?.configured) await disconnectBeforeReplacement()
      await applyPreparedBrowserImport(prepared)
    } else {
      await applyPreparedBrowserImport(prepared, true)
      notifySyncDataChanged()
    }
    ElMessage.success(t('other.importExport.importSuccess'))
    if (!(await reloadNewtabTabs())) location.reload()
  } catch (error) {
    const reason =
      error instanceof NoteSaveError
        ? t('other.importExport.dataTooLarge')
        : error instanceof Error
          ? error.message
          : String(error)
    ElMessage.error(
      t('other.importExport.importFailed', {
        reason: reason || t('other.importExport.unknownError'),
      }),
    )
  } finally {
    applying?.close()
    loading.close()
    if (fileInput.value) fileInput.value.value = ''
  }
}

const currentLanguage = ref(i18next.language)

const supportedLanguages = computed(() => {
  const locale = currentLanguage.value || navigator.language
  const displayNames = new Intl.DisplayNames([locale], { type: 'language' })

  const languageCodes = ['zh-CN', 'zh-TW', 'zh-HK', 'en', 'ja', 'tr-TR']
  const current = currentLanguage.value

  // 先添加当前语言，再添加其他语言
  const options = languageCodes.map((code) => ({
    value: code,
    label: displayNames.of(code),
  }))
  // 将当前语言移到首位
  const currentIndex = options.findIndex((opt) => opt.value === current)
  if (currentIndex > 0) {
    options.unshift(options.splice(currentIndex, 1)[0]!)
  }
  return options
})

function changeLanguage(lang: string) {
  i18next.changeLanguage(lang)
  currentLanguage.value = lang
}
</script>

<template>
  <div class="settings-page-grid">
    <SettingsSection section="general" grid mobile-open>
      <div data-setting-id="other.language" class="settings__item settings__item--horizontal">
        <div class="settings__label">
          {{ t('other.language') }}
          <SyncAvailabilityIcon catalog-key="ui.language" />
        </div>
        <el-select
          v-model="currentLanguage"
          style="width: 165px"
          popper-class="settings-item-popper"
          :show-arrow="false"
          fit-input-width
          @change="changeLanguage"
        >
          <el-option
            v-for="item in supportedLanguages"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
      </div>
      <div data-setting-id="other.changelog" class="settings__item settings__item--horizontal">
        <div class="settings__label">
          {{ t('other.changelog.label') }}
          <SettingsInfoTip :content="t('other.changelog.description')" />
          <SyncAvailabilityIcon catalog-key="settings" />
        </div>
        <el-switch v-model="settings.hideMajorChangelog" />
      </div>
      <div data-setting-id="other.greeting" class="settings__item settings__item--horizontal">
        <div class="settings__label">
          {{ t('other.greeting.label') }}
          <SettingsInfoTip
            :content="
              t(IS_WEB ? 'web:settings.other.greeting.description' : 'other.greeting.description')
            "
          />
          <SyncAvailabilityIcon catalog-key="settings" />
        </div>
        <el-switch v-model="settings.greetingEnabled" />
      </div>
      <div
        data-setting-id="other.disableSettingsScrollRestore"
        class="settings__item settings__item--horizontal"
      >
        <div class="settings__label">
          {{ t('other.disableSettingsScrollRestore') }}
          <SyncAvailabilityIcon catalog-key="settings" />
        </div>
        <el-switch v-model="settings.disableSettingsScrollRestore" />
      </div>
      <div
        data-setting-id="other.showWidgetsBtn"
        class="settings__item settings__item--horizontal"
      >
        <div class="settings__label">
          {{ t('newtab:builtinApps.actionBtnEntry') }}
          <SyncAvailabilityIcon catalog-key="settings" />
        </div>
        <el-switch v-model="settings.layout.showWidgetsBtn" />
      </div>
    </SettingsSection>

    <SettingsSection section="data" grid>
      <div
        data-setting-id="other.backup"
        class="settings__item settings__item--horizontal settings-control-wide settings-control-stackable"
      >
        <div class="settings__label">
          {{ t(IS_WEB ? 'web:settings.other.importExport.backup' : 'other.importExport.backup') }}
        </div>
        <span class="button-group">
          <el-button type="primary" :icon="DownloadRound" @click="exportBackup">
            {{ t('other.importExport.export') }}
          </el-button>
          <el-button :icon="FileUploadRound" @click="openFilePicker">
            {{ t('other.importExport.import') }}
          </el-button>
        </span>
      </div>
      <div
        v-if="CAP_REMOTE_FAVICONS"
        data-setting-id="other.faviconCache"
        class="settings__item settings__item--horizontal settings__item--with-note settings-control-wide"
      >
        <div class="settings__label">
          {{ t('other.faviconCache.label') }}
          <SyncAvailabilityIcon catalog-key="faviconCache" />
          <SyncAvailabilityIcon
            v-if="faviconPermissionPending"
            catalog-key="permission.favicon"
            pending-permission="favicon"
          />
        </div>
        <el-switch
          v-model="settings.faviconCacheEnabled"
          :before-change="beforeFaviconCacheChange"
        />
        <p class="settings__item-note">{{ t('other.faviconCache.description') }}</p>
      </div>
      <OnlineWallpaperCacheSwitch
        data-setting-id="other.onlineWallpaperCache"
        class="settings-control-wide"
        show-note
      />
    </SettingsSection>

    <SettingsSection section="danger" grid>
      <div
        v-if="CAP_REMOTE_FAVICONS"
        data-setting-id="other.purgeIcon"
        class="settings__item settings__item--horizontal"
      >
        <div class="settings__label">{{ t('other.purge.icon') }}</div>
        <el-button type="danger" :icon="DeleteForeverOutlined" @click="confirmClearIconCache">
          {{ t('other.purge.btn') }}
        </el-button>
      </div>
      <div
        data-setting-id="other.purgeWallpaper"
        class="settings__item settings__item--horizontal"
        :class="{ 'settings-control-wide': !CAP_REMOTE_FAVICONS }"
      >
        <div class="settings__label">{{ t('other.purge.wallpaper') }}</div>
        <el-button type="danger" :icon="DeleteForeverOutlined" @click="confirmClearWallpaperData">
          {{ t('other.purge.btn') }}
        </el-button>
      </div>
      <div
        data-setting-id="other.purgeData"
        class="settings__item settings__item--horizontal settings__item--with-note settings-control-wide"
      >
        <div class="settings__label">
          {{ t(IS_WEB ? 'web:settings.other.purge.data' : 'other.purge.data') }}
        </div>
        <el-button type="danger" :icon="DeleteForeverOutlined" @click="confirmClearExtensionData">
          {{ t('other.purge.btn') }}
        </el-button>
        <p class="settings__item-note">
          {{ t(IS_WEB ? 'web:settings.other.purge.dataNote' : 'other.purge.dataNote') }}
        </p>
      </div>
    </SettingsSection>
    <input
      ref="fileInput"
      type="file"
      accept="application/json,.json"
      style="display: none"
      @change="handleFileChange"
    />
  </div>
</template>
