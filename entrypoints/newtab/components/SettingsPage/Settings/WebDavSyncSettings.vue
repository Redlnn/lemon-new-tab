<script setup lang="ts">
import { defineAsyncComponent } from 'vue'

import { useTranslation } from 'i18next-vue'
import CloudDoneRound from '~icons/ic/round-cloud-done'
import CloudOffRound from '~icons/ic/round-cloud-off'
import DevicesRound from '~icons/ic/round-devices'
import ErrorRound from '~icons/ic/round-error'
import HistoryRound from '~icons/ic/round-history'
import LockRound from '~icons/ic/round-lock'
import RefreshRound from '~icons/ic/round-refresh'
import StorageRound from '~icons/ic/round-storage'
import SyncRound from '~icons/ic/round-sync'
import WarningRound from '~icons/ic/round-warning'

import {
  getSyncState,
  syncNow,
  updateSyncPreferences,
  updateSyncCredentials,
} from '@/shared/webdavSync/bridge'
import { SYNC_SCOPE_KEYS, syncScopeLabelKey } from '@/shared/webdavSync/domains'
import { formatWebDavError } from '@/shared/webdavSync/errors'
import { webDavSyncConfigStorage } from '@/shared/webdavSync/localState'
import { requestExactWebDavPermission } from '@/shared/webdavSync/permissions'
import type { LocalSyncStateV1, SyncScopePreferences } from '@/shared/webdavSync/types'

import RetiredCloudSyncPanel from '../components/RetiredCloudSyncPanel.vue'
import type { DialogMode } from '../components/WebDavSyncManagementDialogs.vue'
import { setWebDavSyncState, useWebDavSyncState } from '../composables/useWebDavSyncState'

import SettingsSection from './SettingsSection.vue'

const SetupDialog = defineAsyncComponent(() => import('../components/WebDavSetupDialog.vue'))
const ManagementDialogs = defineAsyncComponent(
  () => import('../components/WebDavSyncManagementDialogs.vue'),
)

const { t } = useTranslation('settings')
const state = useWebDavSyncState()
const loading = ref(true)
const syncing = ref(false)
const setupVisible = ref(false)
const dialogMode = ref<DialogMode>(null)
const updatingScope = ref<keyof SyncScopePreferences | null>(null)
const updatingEnabled = ref(false)
const credentialsVisible = ref(false)
const credentials = reactive({ username: '', password: '', rememberPassword: true })
const savingCredentials = ref(false)
const connectionAddress = ref('')
const hasEnabledScope = computed(() => Object.values(state.value.scope).some(Boolean))

const pauseLabels: Record<NonNullable<LocalSyncStateV1['pauseReason']>, string> = {
  'data-too-large': 'webdavSync.status.dataTooLarge',
  permission: 'webdavSync.status.permission',
  authentication: 'webdavSync.status.authentication',
  conflict: 'webdavSync.status.conflict',
  'corrupted-remote': 'webdavSync.status.corrupted',
  'encryption-password': 'webdavSync.status.encryptionPassword',
  'format-too-new': 'webdavSync.status.formatTooNew',
  'remote-deleted': 'webdavSync.status.remoteDeleted',
  'storage-full': 'webdavSync.status.storageFull',
}

const status = computed(() => {
  if (!state.value.configured)
    return { key: 'webdavSync.status.unconfigured', type: 'info' as const }
  if (!state.value.enabled) return { key: 'webdavSync.status.paused', type: 'info' as const }
  if (!hasEnabledScope.value) return { key: 'webdavSync.status.noSelection', type: 'info' as const }
  if (state.value.paused) {
    return {
      key: state.value.pauseReason
        ? pauseLabels[state.value.pauseReason]
        : 'webdavSync.status.paused',
      type: 'danger' as const,
    }
  }
  if (state.value.pending) return { key: 'webdavSync.status.pending', type: 'warning' as const }
  if (state.value.resourceOmissions.length) {
    return { key: 'webdavSync.status.wallpaperSkipped', type: 'warning' as const }
  }
  return {
    key: state.value.lastSuccessAt ? 'webdavSync.status.synced' : 'webdavSync.status.ready',
    type: 'success' as const,
  }
})

const statusIcon = computed(() => {
  if (!state.value.configured) return CloudOffRound
  if (state.value.paused) return ErrorRound
  if (state.value.pending || state.value.resourceOmissions.length) return WarningRound
  return CloudDoneRound
})

const lastSuccess = computed(() =>
  state.value.lastSuccessAt
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
        new Date(state.value.lastSuccessAt),
      )
    : t('webdavSync.never'),
)

const lastError = computed(() => {
  if (!state.value.lastError) return ''
  const statusCode = state.value.lastError.status ? ` · HTTP ${state.value.lastError.status}` : ''
  return `${t(`webdavSync.errors.${state.value.lastError.category}`, {
    defaultValue: t('webdavSync.errors.unknown'),
  })}${statusCode}`
})

function showSyncError(error: unknown) {
  ElMessage.error(formatWebDavError(error, t))
}

async function refresh({ checkStorage = false, silent = false } = {}) {
  loading.value = true
  try {
    connectionAddress.value = (await webDavSyncConfigStorage.getValue())?.connection.baseUrl ?? ''
    setWebDavSyncState(
      state.value.pauseReason === 'remote-deleted' ||
        (checkStorage && state.value.pauseReason === 'storage-full')
        ? await syncNow()
        : await getSyncState(),
    )
  } catch (error) {
    if (!silent) showSyncError(error)
  } finally {
    loading.value = false
  }
}

async function runSync() {
  syncing.value = true
  try {
    setWebDavSyncState(await syncNow())
    if (state.value.lastError) ElMessage.error(lastError.value)
    else if (!state.value.paused) ElMessage.success(t('webdavSync.messages.syncComplete'))
  } catch (error) {
    showSyncError(error)
    await refresh({ silent: true })
  } finally {
    syncing.value = false
  }
}

async function changeScope(key: keyof SyncScopePreferences, value: boolean | string | number) {
  const enabled = Boolean(value)
  updatingScope.value = key
  try {
    setWebDavSyncState(await updateSyncPreferences({ scope: { [key]: enabled } }))
  } catch (error) {
    showSyncError(error)
  } finally {
    updatingScope.value = null
  }
}

async function changeEnabled(value: boolean | string | number) {
  updatingEnabled.value = true
  try {
    setWebDavSyncState(await updateSyncPreferences({ enabled: Boolean(value) }))
  } catch (error) {
    showSyncError(error)
  } finally {
    updatingEnabled.value = false
  }
}

function openPauseAction() {
  const reason = state.value.pauseReason
  if (reason === 'permission') void restorePermission()
  else if (reason === 'authentication') credentialsVisible.value = true
  else if (reason === 'conflict') dialogMode.value = 'conflict'
  else if (reason === 'corrupted-remote') dialogMode.value = 'repair'
  else if (reason === 'encryption-password') dialogMode.value = 'encryption'
  else if (reason === 'remote-deleted') dialogMode.value = 'remote-deleted'
  else if (reason === 'storage-full') dialogMode.value = 'repair'
  else if (reason === 'data-too-large') void runSync()
  else if (state.value.resourceOmissions.length) dialogMode.value = 'repair'
  else dialogMode.value = 'disconnect'
}

async function restorePermission() {
  try {
    if (
      !connectionAddress.value ||
      !(await requestExactWebDavPermission(connectionAddress.value))
    ) {
      ElMessage.error(t('webdavSync.errors.permission-required'))
      return
    }
  } catch (error) {
    showSyncError(error)
    return
  }
  await runSync()
}

async function saveCredentials() {
  savingCredentials.value = true
  let updated = false
  try {
    setWebDavSyncState(await updateSyncCredentials(credentials))
    credentials.password = ''
    credentialsVisible.value = false
    updated = true
  } catch (error) {
    showSyncError(error)
  } finally {
    savingCredentials.value = false
  }
  if (updated) await runSync()
}

function closeDialogs() {
  setupVisible.value = false
  dialogMode.value = null
}

onDeactivated(closeDialogs)
onMounted(() => void refresh())
</script>

<template>
  <div v-loading="loading" class="settings-page-grid webdav-sync-page">
    <el-alert type="warning" :closable="false" show-icon class="settings-section--wide">
      <template #title>
        <span class="sync-experimental-title">
          {{ t('webdavSync.experimental.title') }}
        </span>
      </template>
      {{ t('webdavSync.experimental.description') }}
    </el-alert>

    <template v-if="!state.configured">
      <section class="sync-empty-state settings-section--wide">
        <cloud-off-round />
        <div>
          <h4>{{ t('webdavSync.empty.title') }}</h4>
        </div>
        <el-button type="primary" @click="setupVisible = true">
          {{ t('webdavSync.setup.title') }}
        </el-button>
      </section>
    </template>

    <template v-else>
      <section class="sync-status-card settings-section--wide">
        <component :is="statusIcon" class="sync-status-card__icon" />
        <div class="sync-status-card__body">
          <div class="sync-status-card__heading">
            <div>{{ t(status.key) }}</div>
          </div>
          <p>{{ t('webdavSync.lastSuccess', { time: lastSuccess }) }}</p>
          <p v-if="state.deviceName">
            {{ t('webdavSync.deviceName', { name: state.deviceName }) }}
          </p>
          <p>
            <el-tag :type="status.type" effect="light">
              {{ state.encrypted ? t('webdavSync.encrypted') : t('webdavSync.plaintext') }}
            </el-tag>
          </p>
          <p v-if="lastError" class="sync-last-error">{{ lastError }}</p>
        </div>
        <div class="sync-status-card__actions">
          <el-button
            :icon="RefreshRound"
            circle
            :aria-label="t('webdavSync.refresh')"
            @click="refresh({ checkStorage: true })"
          />
          <el-button
            type="primary"
            :icon="SyncRound"
            :loading="syncing"
            :disabled="!state.enabled || !hasEnabledScope"
            @click="runSync"
          >
            {{ t('webdavSync.syncNow') }}
          </el-button>
          <el-button
            v-if="state.paused || state.resourceOmissions.length"
            type="warning"
            @click="openPauseAction"
          >
            {{ t('webdavSync.resolve') }}
          </el-button>
        </div>
      </section>

      <div class="settings__item settings__item--horizontal settings-section--wide">
        <div class="settings__label">{{ t('webdavSync.enabled') }}</div>
        <el-switch
          :model-value="state.enabled"
          :loading="updatingEnabled"
          @change="changeEnabled"
        />
      </div>

      <SettingsSection
        :title="t('webdavSync.scope.title')"
        :summary="t('webdavSync.scope.summary')"
        grid
        mobile-open
      >
        <div
          v-for="key in SYNC_SCOPE_KEYS"
          :key="key"
          class="settings__item settings__item--horizontal settings__item--with-note"
        >
          <div class="settings__label">
            {{ t(syncScopeLabelKey(key)) }}
          </div>
          <el-switch
            :model-value="state.scope[key]"
            :loading="updatingScope === key"
            @change="changeScope(key, $event)"
          />
          <p
            v-if="key === 'wallpapers' || key === 'onlineWallpaperUrl' || key === 'userIcons'"
            class="settings__item-note"
          >
            {{ t(`webdavSync.scope.${key}Note`) }}
          </p>
        </div>
      </SettingsSection>

      <SettingsSection
        :title="t('webdavSync.management.title')"
        :summary="t('webdavSync.management.summary')"
        grid
      >
        <div class="settings__item sync-button-grid settings-control-wide">
          <el-button :icon="HistoryRound" @click="dialogMode = 'history'">
            {{ t('webdavSync.management.history') }}
          </el-button>
          <el-button :icon="DevicesRound" @click="dialogMode = 'devices'">
            {{ t('webdavSync.management.devices') }}
          </el-button>
          <el-button :icon="StorageRound" @click="dialogMode = 'storage'">
            {{ t('webdavSync.management.storage') }}
          </el-button>
          <el-button :icon="LockRound" @click="dialogMode = 'encryption'">
            {{ t('webdavSync.encryption.title') }}
          </el-button>
          <el-button @click="credentialsVisible = true">{{
            t('webdavSync.credentials.title')
          }}</el-button>
        </div>
      </SettingsSection>

      <el-collapse class="sync-compact-collapse settings-section--wide">
        <el-collapse-item name="connection">
          <template #title>
            <strong>{{ t('webdavSync.connectionActions.title') }}</strong>
          </template>
          <el-button type="danger" plain @click="dialogMode = 'disconnect'">
            {{ t('webdavSync.connectionActions.open') }}
          </el-button>
        </el-collapse-item>
      </el-collapse>
    </template>

    <RetiredCloudSyncPanel />

    <el-dialog
      v-model="credentialsVisible"
      :title="t('webdavSync.credentials.title')"
      width="min(480px, 95vw)"
      append-to-body
      @closed="credentials.password = ''"
    >
      <el-form label-position="top">
        <el-form-item :label="t('webdavSync.credentials.username')"
          ><el-input v-model="credentials.username" autocomplete="username"
        /></el-form-item>
        <el-form-item :label="t('webdavSync.setup.connection.password')"
          ><el-input
            v-model="credentials.password"
            type="password"
            show-password
            autocomplete="current-password"
        /></el-form-item>
        <el-checkbox v-model="credentials.rememberPassword">{{
          t('webdavSync.setup.connection.remember')
        }}</el-checkbox>
      </el-form>
      <template #footer
        ><el-button
          type="primary"
          :loading="savingCredentials"
          :disabled="!credentials.password"
          @click="saveCredentials"
          >{{ t('webdavSync.credentials.save') }}</el-button
        ></template
      >
    </el-dialog>

    <component :is="SetupDialog" v-if="setupVisible" v-model="setupVisible" @connected="refresh" />
    <component
      :is="ManagementDialogs"
      v-if="dialogMode"
      v-model="dialogMode"
      :state="state"
      @updated="refresh"
    />
  </div>
</template>

<style lang="scss">
.webdav-sync-page {
  align-content: start;
}

.sync-experimental-title,
.sync-status-card__heading,
.sync-compact-title {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-weight: bold;
}

.sync-empty-state,
.sync-status-card {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 14px;
  align-items: center;
  padding: 18px;
  background: var(--settings-group-active-background);
  border-radius: var(--le-radius-inner);

  > svg {
    width: 30px;
    height: 30px;
    color: var(--el-color-primary);
  }

  h4,
  p {
    margin: 0;
  }

  p {
    margin-top: 5px;
    color: var(--el-text-color-secondary);
  }
}

.sync-status-card__icon {
  width: 34px;
  height: 34px;
}

.sync-status-card__actions,
.sync-button-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;

  .el-button + .el-button {
    margin-inline-start: 0;
  }
}

.sync-last-error {
  color: var(--el-color-danger) !important;
  overflow-wrap: anywhere;
}

.sync-compact-collapse {
  --el-collapse-header-height: initial;
  --el-collapse-header-bg-color: transparent;
  --el-collapse-content-bg-color: transparent;
  padding: 18px;
  background: var(--settings-group-active-background);
  border: none;
  border-radius: var(--le-radius-inner);

  .el-collapse-item__header,
  .el-collapse-item__wrap {
    border: none;
  }

  .el-collapse-item__content {
    padding: 0;
  }

  .el-button {
    margin-top: 1em;
  }
}

@media (width <= 599px) {
  .sync-empty-state,
  .sync-status-card {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .sync-empty-state > .el-button,
  .sync-status-card__actions {
    grid-column: 1 / -1;
  }
}
</style>
