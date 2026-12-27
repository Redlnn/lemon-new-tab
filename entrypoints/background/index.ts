import { defineBackground } from '#imports'
import { browser } from 'wxt/browser'

import {
  consumeExtensionUpdateNotice,
  isExtensionUpdateMessage,
  markExtensionUpdateAvailable,
} from '@/shared/extensionUpdate'
import { createSerialQueue } from '@/shared/serialQueue'
import { createSyncConflictDetails } from '@/shared/webdavSync/conflictDetails'
import { nextSyncRetry, SYNC_RETRY_ALARM, SyncCoordinator } from '@/shared/webdavSync/coordinator'
import { SYNC_DATA_KEYS } from '@/shared/webdavSync/domains'
import { serializeWebDavError, WebDavError } from '@/shared/webdavSync/errors'
import {
  getStoredConflict,
  hasPendingApply,
  getOrCreateSyncState,
  patchSyncState,
  webDavSyncConfigStorage,
} from '@/shared/webdavSync/localState'
import { isWebDavSyncMessage, type WebDavSyncMessage } from '@/shared/webdavSync/messages'
import { hasExactWebDavPermission } from '@/shared/webdavSync/permissions'
import {
  syncSettingsChanged,
  syncWallpaperSettingsChanged,
} from '@/shared/webdavSync/settingsWhitelist'
import type { LocalSyncStateV1 } from '@/shared/webdavSync/types'

import {
  completePomodoroPhase,
  completeTimerCountdown,
  getPomodoroState,
  getTimerState,
  normalizePomodoroState,
  normalizeTimerState,
  POMODORO_ALARM_NAME,
  TIMER_ALARM_NAME,
  type PomodoroState,
  type TimerState,
} from '@/shared/widgets'

import { initializeBookmarkCache } from './bookmarkCache'
import { onInternalMessage } from './internalMessage'

export default defineBackground(() => {
  const runExtensionUpdateTask = createSerialQueue()

  browser.runtime.onUpdateAvailable.addListener(({ version }) => {
    void runExtensionUpdateTask(() => markExtensionUpdateAvailable(version)).catch((error) => {
      console.warn('[ExtensionUpdate] Failed to save restart notice:', error)
    })
  })
  onInternalMessage(isExtensionUpdateMessage, () =>
    runExtensionUpdateTask(consumeExtensionUpdateNotice),
  )

  initializeBookmarkCache()

  const createCountdownAlarmSync = <T extends { status: string; endAt: number | null }>(options: {
    alarmName: string
    tag: string
    normalize: (state: T) => T
    load: () => Promise<T>
    complete: () => Promise<{ state: T }>
  }) => {
    const run = createSerialQueue()
    const sync = (state?: T | null) =>
      run(async () => {
        const current = state ? options.normalize(state) : await options.load()
        if (current.status === 'running' && current.endAt !== null) {
          if (current.endAt <= Date.now()) {
            await browser.alarms.clear(options.alarmName)
            await options.complete()
            return
          }
          await browser.alarms.create(options.alarmName, { when: current.endAt })
          return
        }
        await browser.alarms.clear(options.alarmName)
      })
    void sync().catch((error) => {
      console.warn(`[${options.tag}] Failed to initialize background alarm:`, error)
    })
    return {
      sync: (state?: T | null) => {
        void sync(state).catch((error) => {
          console.warn(`[${options.tag}] Failed to sync background alarm:`, error)
        })
      },
      onAlarm: () => {
        void run(async () => {
          const { state } = await options.complete()
          if (state.status === 'running' && state.endAt !== null && state.endAt > Date.now()) {
            await browser.alarms.create(options.alarmName, { when: state.endAt })
          }
        }).catch((error) => {
          console.warn(`[${options.tag}] Failed to complete from alarm:`, error)
        })
      },
    }
  }

  const pomodoroAlarm = createCountdownAlarmSync({
    alarmName: POMODORO_ALARM_NAME,
    tag: 'Pomodoro',
    normalize: normalizePomodoroState,
    load: getPomodoroState,
    complete: completePomodoroPhase,
  })

  const timerAlarm = createCountdownAlarmSync({
    alarmName: TIMER_ALARM_NAME,
    tag: 'Timer',
    normalize: normalizeTimerState,
    load: getTimerState,
    complete: completeTimerCountdown,
  })

  type RuntimeFlags = { configured: boolean; applyingRemote: boolean }
  let applyingRemote: boolean | null = null
  let configured: boolean | null = null
  let configEpoch = 0
  let applyEpoch = 0
  let runtimeFlagsTask: Promise<RuntimeFlags | null> | null = null

  const commitRuntimeFlags = (
    next: RuntimeFlags,
    expectedConfigEpoch: number,
    expectedApplyEpoch: number,
  ): void => {
    // 仅在 await 期间 storage.onChanged 未推进版本时回填，防止旧快照覆盖更新后的状态。
    if (configEpoch === expectedConfigEpoch) configured = next.configured
    if (applyEpoch === expectedApplyEpoch) applyingRemote = next.applyingRemote
  }

  const hydrateRuntimeFlags = (): Promise<RuntimeFlags | null> => {
    if (configured !== null && applyingRemote !== null) {
      return Promise.resolve({ configured, applyingRemote })
    }
    if (!runtimeFlagsTask) {
      const startConfigEpoch = configEpoch
      const startApplyEpoch = applyEpoch
      runtimeFlagsTask = Promise.all([webDavSyncConfigStorage.getValue(), getOrCreateSyncState()])
        .then(([config, state]) => {
          const snapshot: RuntimeFlags = {
            configured: Boolean(config),
            applyingRemote: state.pending?.phase === 'applying-local',
          }
          commitRuntimeFlags(snapshot, startConfigEpoch, startApplyEpoch)
          return snapshot
        })
        .catch(() => null)
        .finally(() => {
          runtimeFlagsTask = null
        })
    }
    return runtimeFlagsTask
  }

  const coordinator = new SyncCoordinator({
    isConfigured: async (trigger) => {
      const startConfigEpoch = configEpoch
      const startApplyEpoch = applyEpoch
      const config = await webDavSyncConfigStorage.getValue()
      if (!config) {
        commitRuntimeFlags(
          { configured: false, applyingRemote: false },
          startConfigEpoch,
          startApplyEpoch,
        )
        return false
      }
      const state = await getOrCreateSyncState()
      commitRuntimeFlags(
        { configured: true, applyingRemote: state.pending?.phase === 'applying-local' },
        startConfigEpoch,
        startApplyEpoch,
      )
      return Boolean(
        state.configured &&
        state.enabled &&
        Object.values(state.scope).some(Boolean) &&
        (config.rememberPassword || trigger === 'manual'),
      )
    },
    synchronize: async () => {
      const { synchronizeBrowser } = await import('@/shared/webdavSync/browserSync')
      await synchronizeBrowser()
      const state = await getOrCreateSyncState()
      const retry = nextSyncRetry(state)
      await patchSyncState({ retry })
      if (retry?.nextAttemptAt)
        await browser.alarms.create(SYNC_RETRY_ALARM, { when: retry.nextAttemptAt })
      else await browser.alarms.clear(SYNC_RETRY_ALARM)
    },
  })
  void hydrateRuntimeFlags()

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return
    if (changes.pomodoro) {
      pomodoroAlarm.sync(changes.pomodoro.newValue as PomodoroState | undefined)
    }
    if (changes.timer) {
      timerAlarm.sync(changes.timer.newValue as TimerState | undefined)
    }
    if (changes.webdavSyncConfig) {
      configured = Boolean(changes.webdavSyncConfig.newValue)
      configEpoch += 1
    }
    const stateChange = changes.webdavSyncState
    if (stateChange) {
      const state = stateChange.newValue as LocalSyncStateV1 | undefined
      applyingRemote = state?.pending?.phase === 'applying-local'
      applyEpoch += 1
    }
    if (configured === false || applyingRemote === true) return
    const syncDataChanged = Object.entries(changes).some(([key, change]) =>
      key === 'settings'
        ? syncSettingsChanged(change.oldValue, change.newValue) ||
          syncWallpaperSettingsChanged(change.oldValue, change.newValue)
        : SYNC_DATA_KEYS.has(key),
    )
    if (!syncDataChanged) return
    if (configured === true && applyingRemote === false) {
      coordinator.dataChanged()
      return
    }
    // 捕获事件发生时刻的已知状态与 epoch，避免水合期间 applying-local 结束导致远端回填误触发同步。
    const observedConfigured = configured
    const observedApplying = applyingRemote
    const eventApplyEpoch = applyEpoch
    void hydrateRuntimeFlags().then((hydrated) => {
      if (!hydrated) return
      const wasConfigured = observedConfigured ?? hydrated.configured
      const wasApplying =
        observedApplying ?? (hydrated.applyingRemote || applyEpoch !== eventApplyEpoch)
      if (wasConfigured && !wasApplying) coordinator.dataChanged()
    })
  })

  const handleWebDavMessage = async (message: WebDavSyncMessage) => {
    switch (message.type) {
      case 'webdav-sync:data-changed': {
        const hydrated = await hydrateRuntimeFlags()
        const isConfigured = configured ?? hydrated?.configured ?? false
        const isApplying = applyingRemote ?? hydrated?.applyingRemote ?? false
        if (isConfigured && !isApplying) coordinator.dataChanged()
        return undefined
      }
      case 'webdav-sync:get-state':
        return getOrCreateSyncState()
      case 'webdav-sync:preview-connection': {
        if (!(await hasExactWebDavPermission(message.input.connection.baseUrl))) {
          throw new WebDavError('forbidden', 'WebDAV host permission is not granted')
        }
        const { previewBrowserWebDavSetup } = await import('@/shared/webdavSync/browserSetup')
        return previewBrowserWebDavSetup(message.input)
      }
      case 'webdav-sync:connect': {
        const { connectBrowserWebDav } = await import('@/shared/webdavSync/browserSetup')
        return coordinator.runExclusive(() => connectBrowserWebDav(message.input, message.expected))
      }
      case 'webdav-sync:disconnect': {
        const { disconnectBrowserWebDav } = await import('@/shared/webdavSync/browserManagement')
        return coordinator.runExclusive(() =>
          disconnectBrowserWebDav({
            deleteRemote: message.deleteRemote,
            confirmationText: message.confirmationText,
            deleteDirectory: message.deleteDirectory,
          }),
        )
      }
      case 'webdav-sync:get-conflict': {
        const stored = await getStoredConflict()
        return stored ? createSyncConflictDetails(stored) : null
      }
      case 'webdav-sync:list-history': {
        const { listBrowserSyncHistory } = await import('@/shared/webdavSync/browserManagement')
        return coordinator.runExclusive(listBrowserSyncHistory, false)
      }
      case 'webdav-sync:preview-history': {
        const { previewBrowserSyncHistory } = await import('@/shared/webdavSync/browserManagement')
        return coordinator.runExclusive(() => previewBrowserSyncHistory(message.revisionId), false)
      }
      case 'webdav-sync:list-devices': {
        const { listBrowserSyncDevices } = await import('@/shared/webdavSync/browserManagement')
        return coordinator.runExclusive(listBrowserSyncDevices, false)
      }
      case 'webdav-sync:inspect-storage': {
        const { inspectBrowserSyncStorage } = await import('@/shared/webdavSync/browserManagement')
        return coordinator.runExclusive(inspectBrowserSyncStorage, false)
      }
      case 'webdav-sync:cleanup-orphans': {
        const { cleanupBrowserSyncOrphans } = await import('@/shared/webdavSync/browserManagement')
        return coordinator.runExclusive(() => cleanupBrowserSyncOrphans(message.paths))
      }
      case 'webdav-sync:remove-remote-wallpapers': {
        const { removeBrowserRemoteWallpapers } =
          await import('@/shared/webdavSync/browserManagement')
        return coordinator.runExclusive(removeBrowserRemoteWallpapers)
      }
      case 'webdav-sync:inspect-corruption': {
        const { inspectBrowserSyncCorruption } =
          await import('@/shared/webdavSync/browserManagement')
        return coordinator.runExclusive(inspectBrowserSyncCorruption, false)
      }
      case 'webdav-sync:download-corruption': {
        const { downloadBrowserCorruptedPayload } =
          await import('@/shared/webdavSync/browserManagement')
        return coordinator.runExclusive(
          () =>
            downloadBrowserCorruptedPayload({
              revisionId: message.revisionId,
              actualPayloadHash: message.actualPayloadHash,
            }),
          false,
        )
      }
      case 'webdav-sync:delete-corruption': {
        const { deleteBrowserCorruptedRevision } =
          await import('@/shared/webdavSync/browserManagement')
        return coordinator.runExclusive(() =>
          deleteBrowserCorruptedRevision({
            revisionId: message.revisionId,
            actualPayloadHash: message.actualPayloadHash,
          }),
        )
      }
      case 'webdav-sync:resume-apply': {
        // 没有本机应用日志时，打开新标签页不应等待后台的远端网络任务。
        if (!(await hasPendingApply())) return
        const { resumePendingBrowserApply } = await import('@/shared/webdavSync/browserData')
        await coordinator.runExclusive(async () => {
          try {
            await resumePendingBrowserApply()
          } catch (error) {
            const { recordSyncFailure } = await import('@/shared/webdavSync/browserSync')
            await recordSyncFailure(error)
          }
        })
        return undefined
      }
      case 'webdav-sync:unlock-encryption': {
        const { unlockBrowserEncryption } = await import('@/shared/webdavSync/browserSetup')
        const state = await coordinator.runExclusive(() =>
          unlockBrowserEncryption(message.password),
        )
        await coordinator.trigger('manual')
        return state
      }
      case 'webdav-sync:resolve-conflict': {
        const { resolveBrowserSyncConflict } = await import('@/shared/webdavSync/browserSync')
        return coordinator.runExclusive(() => resolveBrowserSyncConflict(message.resolutions))
      }
      case 'webdav-sync:restore-history': {
        const { restoreBrowserSyncHistory } = await import('@/shared/webdavSync/browserManagement')
        return coordinator.runExclusive(() =>
          restoreBrowserSyncHistory(message.revisionId, message.expected),
        )
      }
      case 'webdav-sync:repair-corruption': {
        const { repairBrowserSyncCorruption } =
          await import('@/shared/webdavSync/browserManagement')
        return coordinator.runExclusive(() => repairBrowserSyncCorruption(message))
      }
      case 'webdav-sync:update-preferences': {
        const { updateBrowserSyncPreferences } =
          await import('@/shared/webdavSync/browserManagement')
        return coordinator.runExclusive(() =>
          updateBrowserSyncPreferences({
            enabled: message.enabled,
            scope: message.scope,
          }),
        )
      }
      case 'webdav-sync:update-credentials': {
        const { updateBrowserWebDavCredentials } =
          await import('@/shared/webdavSync/browserManagement')
        return coordinator.runExclusive(() => updateBrowserWebDavCredentials(message))
      }
      case 'webdav-sync:immediate': {
        const state = await getOrCreateSyncState()
        if (state.pauseReason === 'storage-full') {
          await patchSyncState({ paused: false, pauseReason: undefined })
        }
        await coordinator.trigger('manual')
        return getOrCreateSyncState()
      }
      case 'webdav-sync:online':
        await coordinator.trigger('online')
        return getOrCreateSyncState()
      case 'webdav-sync:natural':
        await coordinator.trigger('natural')
        return getOrCreateSyncState()
      default: {
        const _exhaustive: never = message
        return _exhaustive
      }
    }
  }
  onInternalMessage(isWebDavSyncMessage, (message) =>
    handleWebDavMessage(message).then(
      (value) => ({ ok: true, value }),
      (error: unknown) => ({ ok: false, error: serializeWebDavError(error) }),
    ),
  )

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === SYNC_RETRY_ALARM) void coordinator.trigger('natural')
    else if (alarm.name === POMODORO_ALARM_NAME) pomodoroAlarm.onAlarm()
    else if (alarm.name === TIMER_ALARM_NAME) timerAlarm.onAlarm()
  })

  void coordinator.trigger('startup')
})
