import { useTranslation } from 'i18next-vue'

import {
  requestExtensionUpdateNotice,
  subscribeExtensionUpdateAvailable,
} from '@platform/features'
import { getSessionValue, setSessionValue } from '@platform/storage'
import { getSyncNotificationCategory, subscribeSyncNotificationChanges } from '@platform/sync'

import { version } from '@/package.json'

import { ensureI18nNamespaces } from '@/shared/i18n'
import {
  CAP_EXTENSION_UPDATE,
  CAP_FAVICON_CACHE_HINT,
  CAP_WEBDAV_SYNC,
  IS_WEB,
} from '@/shared/platform/capabilities'
import { useSettingsStore } from '@/shared/settings'

import {
  ensureWebOnlyStyles,
  EXTENSION_LINK_TOKEN,
  renderExtensionPromoInline,
} from '@newtab/shared/featureUnavailable'
import { showMessage, showNotification } from '@newtab/shared/feedback'
import { shownFaviconCacheHintStorage } from '@newtab/shared/storages/notificationStorage'
import { getTimePeriod } from '@newtab/shared/timePeriod'
import { subscribeWebUpdateReady } from '@newtab/shared/webChunkRecovery'

import { shouldShowChangelog } from '../shared/utils'

/**
 * 处理应用级通知（欢迎、问候、图标缓存提示、版本更新）。
 * @param showChangelog 用于自动弹出更新日志，调用方可在其中懒加载 Changelog。
 */
export function useAppNotifications(showChangelog: () => void | Promise<void>) {
  const settings = useSettingsStore()
  const { t } = useTranslation()
  let mounted = false
  let stopSyncNotificationWatch: (() => void) | null = null
  let stopExtensionUpdateWatch: (() => void) | null = null
  let stopWebUpdateWatch: (() => void) | null = null
  const canShowGreeting = () => mounted && document.visibilityState === 'visible'
  const showGreeting = async () => {
    if (!canShowGreeting()) return
    const greetingShown = await getSessionValue<boolean>('greetingShown')
    if (!canShowGreeting()) return
    document.removeEventListener('visibilitychange', showGreeting)
    if (greetingShown || !settings.greetingEnabled) return
    const greetings = t(`newtab:notification.greeting.${getTimePeriod(new Date().getHours())}`, {
      returnObjects: true,
    }) as string[]
    void showMessage({
      message: greetings[Math.floor(Math.random() * greetings.length)],
      duration: 5000,
    })
    // 仅在可见页面创建问候后记录，后台恢复的标签页不会消耗展示机会。
    await setSessionValue('greetingShown', true).catch(() => undefined)
  }

  // 问候独立于其他通知的异步请求，在页面挂载且可见后展示。
  onMounted(() => {
    mounted = true
    if (settings.greetingEnabled) {
      document.addEventListener('visibilitychange', showGreeting)
      void showGreeting()
    }
  })

  onMounted(async () => {
    if (CAP_WEBDAV_SYNC) {
      stopSyncNotificationWatch = subscribeSyncNotificationChanges(() => {
        void showWebDavSyncNotification(t)
      })
    }
    if (CAP_EXTENSION_UPDATE) {
      stopExtensionUpdateWatch = subscribeExtensionUpdateAvailable(() => {
        if (mounted && document.visibilityState === 'visible') {
          void showExtensionUpdateNotification(t)
        }
      })
      await showExtensionUpdateNotification(t)
    }
    if (IS_WEB && import.meta.env.PROD) {
      stopWebUpdateWatch = subscribeWebUpdateReady(() => {
        if (mounted) {
          void showWebUpdateReadyToast(t)
        }
      })
    }
    if (CAP_WEBDAV_SYNC) {
      await showWebDavSyncNotification(t)
    }
    // 全新用户欢迎通知
    if (settings.pluginVersion === '') {
      if (__LEMON_IS_WEB__) await ensureWebOnlyStyles()
      void showNotification.success({
        title: t('newtab:notification.welcome.title'),
        message: __LEMON_IS_WEB__
          ? createWebWelcomeMessage(t)
          : t('ext:notification.welcome.message'),
        duration: __LEMON_IS_WEB__ ? 12_000 : 8000,
      })
    }

    // 图标缓存提示通知（仅展示一次）
    if (CAP_FAVICON_CACHE_HINT && shownFaviconCacheHintStorage && !settings.faviconCacheEnabled) {
      const alreadyShown = await shownFaviconCacheHintStorage.getValue()
      if (!alreadyShown) {
        await shownFaviconCacheHintStorage.setValue(true)
        void showNotification.info({
          title: t('ext:notification.faviconCacheHint.title'),
          message: t('ext:notification.faviconCacheHint.message'),
          duration: 10000,
        })
      }
    }

    if (settings.pluginVersion !== version) {
      settings.readChangeLog = false
      void showMessage.primary(t('newtab:changelog.newVersionMsg', { version }))

      const canAutoShow = shouldShowChangelog(
        settings.pluginVersion,
        version,
        settings.hideMajorChangelog,
      )

      if (canAutoShow) {
        void showChangelog()
      } else {
        settings.pluginVersion = version
      }
    }
  })
  onBeforeUnmount(() => {
    mounted = false
    document.removeEventListener('visibilitychange', showGreeting)
    stopSyncNotificationWatch?.()
    stopSyncNotificationWatch = null
    stopExtensionUpdateWatch?.()
    stopExtensionUpdateWatch = null
    stopWebUpdateWatch?.()
    stopWebUpdateWatch = null
  })
}

function createWebWelcomeMessage(t: ReturnType<typeof useTranslation>['t']) {
  const promoTemplate = t('web:notification.welcome.extensionPromo', {
    extension: EXTENSION_LINK_TOKEN,
  })
  const linkText = t('web:notification.welcome.extensionLink')

  return h('div', { class: 'web-welcome-promo' }, [
    h('p', { class: 'web-welcome-promo__line' }, t('web:notification.welcome.message')),
    h(
      'p',
      { class: 'web-welcome-promo__line web-welcome-promo__hint' },
      renderExtensionPromoInline(promoTemplate, linkText, 'web-welcome-promo__link'),
    ),
  ])
}

async function showWebUpdateReadyToast(t: (key: string) => string): Promise<void> {
  await ensureWebOnlyStyles()
  await showMessage.info({
    duration: 10_000,
    showClose: true,
    grouping: true,
    message: h('span', { class: 'web-update-toast' }, [
      t('web:notification.webUpdate.toast'),
      h(
        'button',
        {
          type: 'button',
          class: 'web-update-toast__action',
          onClick: () => window.location.reload(),
        },
        t('web:notification.webUpdate.refresh'),
      ),
    ]),
  })
}

async function showExtensionUpdateNotification(t: (key: string) => string): Promise<void> {
  const noticeType = await requestExtensionUpdateNotice()
  if (noticeType === 'prompt') {
    await showNotification.warning({
      title: t('ext:notification.extensionUpdate.title'),
      message: t('ext:notification.extensionUpdate.message'),
      duration: 10_000,
    })
  } else if (noticeType === 'toast') {
    await showMessage.info(t('ext:notification.extensionUpdate.toast'))
  }
}

async function showWebDavSyncNotification(t: (key: string) => string): Promise<void> {
  const category = await getSyncNotificationCategory()
  if (!category) return

  const key = `webdavSyncNotification:${category}`
  const shown = await getSessionValue<boolean>(key)
  if (shown) return
  await ensureI18nNamespaces(['settings', 'webdav'])
  await setSessionValue(key, true).catch(() => undefined)
  await showNotification.warning({
    title: t('settings:webdavSync.title'),
    message: t(
      category === 'conflict'
        ? 'webdav:status.conflict'
        : category === 'corrupted'
          ? 'webdav:status.corrupted'
          : 'webdav:errors.server',
    ),
    duration: 10_000,
  })
}
