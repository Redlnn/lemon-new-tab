import { useTranslation } from 'i18next-vue'

import { CAP_RETIRED_CLOUD_SYNC } from '@/shared/platform/capabilities'
import { useSettingsStore } from '@/shared/settings'

import { showMessage, showNotification } from '@newtab/shared/feedback'
import { retiredCloudSyncNoticeShownStorage } from '@newtab/shared/storages/notificationStorage'

import { runAfterFirstPaint } from '../shared/schedule'

// TODO(sync-retirement): 若干版本后删除本 composable 及所有调用方。
export function useRetiredCloudSync() {
  const dialogLoaded = ref(false)
  const dialogVisible = ref(false)

  if (!CAP_RETIRED_CLOUD_SYNC) {
    return {
      closeDialog: () => {
        dialogVisible.value = false
      },
      dialogLoaded,
      dialogVisible,
      downloadCloudData: async () => {},
      deleteCloudData: () => {},
    }
  }

  const settings = useSettingsStore()
  const { t } = useTranslation('settings')
  const wasEnabled = settings.sync.enabled

  if (wasEnabled) {
    settings.sync.enabled = false
    void settings.save().catch((error) => {
      console.warn('[sync-retirement] Failed to persist the disabled sync setting:', error)
    })
  }

  const loadRetiredCloudSync = () => import('@/shared/settings/retiredCloudSync')

  const showDialog = () => {
    dialogLoaded.value = true
    dialogVisible.value = true
    void retiredCloudSyncNoticeShownStorage?.setValue(true).catch((error) => {
      console.warn('[sync-retirement] Failed to remember the retirement notice:', error)
    })
  }

  const reportClearFailure = (error: unknown) => {
    console.error('[sync-retirement] Failed to clear cloud data:', error)
    void showNotification.error({
      title: t('other.syncRetirement.clearFailedTitle'),
      message: t('other.syncRetirement.clearFailedMessage'),
      duration: 8000,
    })
  }

  const clearInBackground = () => {
    void loadRetiredCloudSync()
      .then((mod) => mod.clearRetiredCloudStorage())
      .then(() => showMessage.success(t('other.syncRetirement.clearSuccess')))
      .catch(reportClearFailure)
  }

  const downloadCloudData = async () => {
    try {
      const { downloadRetiredCloudSnapshot } = await loadRetiredCloudSync()
      const downloaded = await downloadRetiredCloudSnapshot()
      void showMessage.info(
        t(downloaded ? 'other.syncRetirement.downloadStarted' : 'other.syncRetirement.noCloudData'),
      )
    } catch (error) {
      console.error('[sync-retirement] Failed to download cloud data:', error)
      void showMessage.error(t('other.syncRetirement.downloadFailed'))
    }
  }

  const deleteCloudData = () => {
    dialogVisible.value = false
    clearInBackground()
  }

  const showResidualDataNotice = async () => {
    const [{ ElButton }] = await Promise.all([
      import('element-plus/es/components/button/index'),
      import('element-plus/es/components/button/style/index'),
    ])
    let notification: { close: () => void } | null = null
    const remove = () => {
      notification?.close()
      clearInBackground()
    }

    notification = await showNotification.warning({
      title: t('other.syncRetirement.residualTitle'),
      message: () =>
        h('div', null, [
          h('p', null, t('other.syncRetirement.residualMessage')),
          h(ElButton, { type: 'danger', size: 'small', onClick: remove }, () =>
            t('other.syncRetirement.clearCloudData'),
          ),
        ]),
      duration: 10_000,
    })
  }

  onMounted(() => {
    runAfterFirstPaint(async () => {
      const { clearRetiredLocalSyncMeta, getRetiredCloudSnapshot, hasRetiredCloudData } =
        await loadRetiredCloudSync()

      void clearRetiredLocalSyncMeta().catch((error) => {
        console.warn('[sync-retirement] Failed to clear local sync metadata:', error)
      })

      if (wasEnabled) {
        showDialog()
        return
      }

      try {
        const snapshot = await getRetiredCloudSnapshot()
        if (!hasRetiredCloudData(snapshot)) return
        if (await retiredCloudSyncNoticeShownStorage?.getValue()) return

        await retiredCloudSyncNoticeShownStorage?.setValue(true)
        await showResidualDataNotice()
      } catch (error) {
        console.warn('[sync-retirement] Failed to inspect cloud data:', error)
      }
    })
  })

  return {
    closeDialog: () => {
      dialogVisible.value = false
    },
    dialogLoaded,
    dialogVisible,
    downloadCloudData,
    deleteCloudData,
  }
}
