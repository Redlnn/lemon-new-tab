import { ElButton, ElCheckbox } from 'element-plus'
import i18next from 'i18next'

import { ensureI18nNamespaces } from '@/shared/i18n'
import { CAP_RETIRED_CLOUD_SYNC, IS_WEB } from '@/shared/platform/capabilities'

import {
  clearExtensionData,
  downloadLegacySettingsBackup,
  reloadNewtabTabs,
} from './legacySettingsRecovery'

export async function handleInvalidSettings(): Promise<void> {
  await ensureI18nNamespaces('settings')
  const { default: DownloadRound } = await import('~icons/ic/round-download')
  const includeSync = ref(false)

  await ElMessageBox.alert(
    () =>
      h('div', null, [
        h(
          'p',
          { style: 'margin-bottom:.5em' },
          i18next.t(IS_WEB ? 'web:bootstrap.invalidVer.msg' : 'ext:bootstrap.invalidVer.msg'),
        ),
        h('p', { style: 'margin:.5em 0' }, [i18next.t('bootstrap.invalidVer.bak')]),
        h(
          ElButton,
          {
            type: 'primary',
            icon: DownloadRound,
            onClick: downloadLegacySettingsBackup,
          },
          'Download',
        ),
        ...(CAP_RETIRED_CLOUD_SYNC
          ? [
              h(
                ElCheckbox,
                {
                  modelValue: includeSync.value,
                  'onUpdate:modelValue': (value) => (includeSync.value = value === true),
                  style: 'display: flex; margin-top: 12px',
                },
                () => i18next.t('settings:other.purge.confirm.data.includeSync'),
              ),
            ]
          : []),
      ]),
    i18next.t('bootstrap.invalidVer.title'),
    {
      confirmButtonText: i18next.t('bootstrap.invalidVer.btn'),
      type: 'warning',
      showClose: false,
      closeOnPressEscape: false,
      closeOnClickModal: false,
      roundButton: true,
    },
  )

  const loading = ElLoading.service({
    lock: true,
    text: i18next.t(
      IS_WEB
        ? 'web:settings.other.purge.confirm.data.purging'
        : 'settings:other.purge.confirm.data.purging',
    ),
    body: true,
    background: 'var(--el-overlay-color-light)',
  })

  try {
    await clearExtensionData({ includeSync: includeSync.value })
    if (!(await reloadNewtabTabs())) location.reload()
  } catch (e) {
    loading.close()
    const error = e instanceof Error ? e : new Error(String(e))
    console.error('Failed to clear data:', error)
    await ElMessageBox.alert(
      h('div', null, [h('h5', null, error.name), h('p', null, error.message)]),
      i18next.t('settings:other.purge.failed.title'),
      {
        confirmButtonText: i18next.t('settings:other.purge.failed.refresh'),
        showClose: false,
        closeOnClickModal: false,
        closeOnPressEscape: false,
        type: 'error',
      },
    )
    location.reload()
  }
}
