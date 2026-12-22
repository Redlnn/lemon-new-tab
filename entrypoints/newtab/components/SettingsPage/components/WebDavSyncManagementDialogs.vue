<script lang="ts">
export type DialogMode =
  | 'conflict'
  | 'devices'
  | 'disconnect'
  | 'encryption'
  | 'history'
  | 'remote-deleted'
  | 'repair'
  | 'storage'
  | null
</script>

<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import CallMergeRound from '~icons/ic/round-call-merge'
import ComputerRound from '~icons/ic/round-computer'
import DeleteForeverRound from '~icons/ic/round-delete-forever'
import DevicesRound from '~icons/ic/round-devices'
import DownloadRound from '~icons/ic/round-download'
import HistoryRound from '~icons/ic/round-history'
import LockRound from '~icons/ic/round-lock'
import SecurityRound from '~icons/ic/round-security'
import StorageRound from '~icons/ic/round-storage'

import { downloadBlob } from '@/shared/download'
import { createTaskScope } from '@/shared/taskScope'
import {
  disconnectSyncConnection,
  deleteSyncCorruption,
  downloadSyncCorruption,
  getSyncConflict,
  getSyncDevices,
  getSyncHistory,
  inspectSyncCorruption,
  previewSyncHistory,
  removeRemoteSyncWallpapers,
  repairSyncCorruption,
  resolveSyncConflict,
  restoreSyncHistory,
  syncNow,
  unlockSyncEncryption,
} from '@/shared/webdavSync/bridge'
import type {
  BrowserCorruptionInspection,
  BrowserSyncDeviceEntry,
  BrowserSyncHistoryEntry,
  BrowserSyncHistoryPreview,
} from '@/shared/webdavSync/browserManagement'
import {
  createSyncConflictDisplayContext,
  displaySyncCategory,
  displaySyncDifference,
  presentSyncConflict,
} from '@/shared/webdavSync/conflictPresentation'
import { formatWebDavError } from '@/shared/webdavSync/errors'
import { DELETE_REMOTE_CONFIRMATION } from '@/shared/webdavSync/messages'
import type {
  LocalSyncStateV1,
  SyncConflict,
  SyncConflictResolution,
} from '@/shared/webdavSync/types'

import WebDavStorageDialog from './WebDavStorageDialog.vue'

const props = defineProps<{ state: LocalSyncStateV1 }>()
const emit = defineEmits<{ updated: [] }>()
const model = defineModel<DialogMode>({ required: true })
const { t } = useTranslation('settings')

const loading = ref(false)
const conflicts = shallowRef<SyncConflict[]>([])
const conflictDisplayContext = shallowRef(createSyncConflictDisplayContext([]))
const resolutions = reactive<Record<string, string>>({})
const remoteVersions = ref<Array<{ revisionId: string; deviceName: string; modifiedAt: string }>>(
  [],
)
const history = ref<BrowserSyncHistoryEntry[]>([])
const historyPreview = shallowRef<BrowserSyncHistoryPreview>()
const devices = ref<BrowserSyncDeviceEntry[]>([])
const corruption = shallowRef<BrowserCorruptionInspection>()
const corruptedDownloaded = ref(false)
const repairChoice = ref<'local' | 'previous'>('previous')
const currentEncryptionPassword = ref('')
const deleteConfirmation = ref('')
const deleteDirectory = ref(false)

const allConflictsResolved = computed<boolean>(
  () =>
    conflicts.value.length > 0 && conflicts.value.every((item) => Boolean(resolutions[item.id])),
)
const canBatchResolve = computed(() => conflicts.value.every((item) => !item.candidates?.length))
const conflictSources = computed(() => {
  const devices = [...new Map(remoteVersions.value.map((item) => [item.revisionId, item])).values()]
  return [
    { label: t('webdavSync.conflicts.sourceLocal'), name: props.state.deviceName },
    ...devices.map((device, index) => ({
      label:
        devices.length === 1
          ? t('webdavSync.conflicts.sourceRemote')
          : t('webdavSync.conflicts.sourceDevice', { device: String.fromCharCode(65 + index) }),
      name: device.deviceName,
    })),
  ]
})

function dialogVisible(name: Exclude<DialogMode, null>) {
  return computed<boolean>({
    get: () => model.value === name,
    set: (value) => {
      if (!value && model.value === name) model.value = null
    },
  })
}

const conflictVisible = dialogVisible('conflict')
const historyVisible = dialogVisible('history')
const devicesVisible = dialogVisible('devices')
const encryptionVisible = dialogVisible('encryption')
const remoteDeletedVisible = dialogVisible('remote-deleted')
const repairVisible = dialogVisible('repair')
const storageVisible = dialogVisible('storage')
const disconnectVisible = dialogVisible('disconnect')
const repairTitle = computed(() =>
  props.state.pauseReason === 'corrupted-remote'
    ? t('webdavSync.repair.corruptionTitle')
    : t('webdavSync.repair.wallpaperTitle'),
)
const canRemoveRemoteWallpapers = computed(
  () =>
    props.state.scope.wallpapers ||
    props.state.resourceOmissions.some((item) => item.kind === 'wallpaper'),
)

const conflictRows = computed(() =>
  conflicts.value.map((conflict) => {
    const formatCandidate = (candidate: NonNullable<SyncConflict['candidates']>[number]) => ({
      ...candidate,
      displayValue: displaySyncDifference(
        { category: conflict.category, path: conflict.path, value: candidate.value },
        conflictDisplayContext.value,
        t,
      ).value,
    })
    const candidates = conflict.candidates ?? []
    const localCandidate = candidates.find((candidate) => candidate.source === 'local')
    const remoteCandidates = candidates
      .filter((candidate) => candidate.source === 'remote')
      .map(formatCandidate)
    return {
      conflict,
      presentation: presentSyncConflict(conflict, conflictDisplayContext.value, t),
      localCandidate: localCandidate ? formatCandidate(localCandidate) : undefined,
      remoteCandidates,
    }
  }),
)

const historyDiffRows = computed(() =>
  (historyPreview.value?.differences ?? []).map((difference) => {
    const current = displaySyncDifference(
      { ...difference, value: difference.current },
      conflictDisplayContext.value,
      t,
    )
    const target = displaySyncDifference(
      { ...difference, value: difference.target },
      conflictDisplayContext.value,
      t,
    )
    return {
      key: `${difference.category}:${difference.path}`,
      categoryLabel: displaySyncCategory(difference.category, t),
      title: current.title,
      currentValue: current.value,
      targetValue: target.value,
    }
  }),
)

function preferAllConflicts(choice: 'local' | 'remote') {
  for (const conflict of conflicts.value) resolutions[conflict.id] = choice
}

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})
function formatDate(value: string) {
  return dateFormatter.format(new Date(value))
}

function applyConflictDetails(details: NonNullable<Awaited<ReturnType<typeof getSyncConflict>>>) {
  conflicts.value = details.conflicts
  conflictDisplayContext.value = details.context
  remoteVersions.value = details.remoteVersions
  for (const key of Object.keys(resolutions)) delete resolutions[key]
}

function showError(error: unknown) {
  ElMessage.error(formatWebDavError(error, t))
}

const tasks = createTaskScope((value) => {
  loading.value = value
}, showError)
onScopeDispose(() => tasks.reset())

function finish(message?: string) {
  if (message) ElMessage.success(t(message))
  model.value = null
  emit('updated')
}

function updateConflicts(details: Awaited<ReturnType<typeof getSyncConflict>>) {
  if (details?.conflicts.length) applyConflictDetails(details)
  else finish('webdavSync.conflicts.resolved')
}

function loadConflicts() {
  return tasks.run(
    async (isCurrent) => {
      const details = await getSyncConflict()
      if (isCurrent() && details && !details.conflicts.length) await resolveSyncConflict([])
      return details
    },
    (details) => {
      if (details) updateConflicts(details)
      else conflicts.value = []
    },
  )
}

function submitConflicts() {
  if (!allConflictsResolved.value) return
  const values: SyncConflictResolution[] = conflicts.value.map((item) => {
    const choice = resolutions[item.id]!
    if (item.candidates?.length)
      return { choice: 'candidate', candidateId: choice, conflictId: item.id }
    if (choice === 'both') return { choice, conflictId: item.id, duplicateId: crypto.randomUUID() }
    return { choice: choice as 'local' | 'remote', conflictId: item.id }
  })
  return tasks.run(async () => {
    await resolveSyncConflict(values)
    return getSyncConflict()
  }, updateConflicts)
}

function loadHistory() {
  historyPreview.value = undefined
  return tasks.run(getSyncHistory, (value) => {
    history.value = value
  })
}

function previewHistory(revision: BrowserSyncHistoryEntry) {
  return tasks.run(
    () => previewSyncHistory(revision.revisionId),
    (value) => {
      historyPreview.value = value
    },
  )
}

async function confirm(description: string, title: string) {
  try {
    await ElMessageBox.confirm(t(description), t(title), { type: 'warning' })
    return true
  } catch {
    return false
  }
}

function restore(preview: BrowserSyncHistoryPreview) {
  return tasks.run(
    async (isCurrent) => {
      if (
        !(await confirm(
          'webdavSync.history.restoreDescription',
          'webdavSync.history.restoreTitle',
        )) ||
        !isCurrent()
      )
        return
      await restoreSyncHistory(preview)
      return getSyncHistory()
    },
    (value) => {
      if (!value) return
      history.value = value
      historyPreview.value = undefined
      ElMessage.success(t('webdavSync.history.restored'))
      emit('updated')
    },
  )
}

function loadDevices() {
  return tasks.run(getSyncDevices, (value) => {
    devices.value = value
  })
}

function unlock() {
  if (!currentEncryptionPassword.value) return
  return tasks.run(
    () => unlockSyncEncryption(currentEncryptionPassword.value),
    () => {
      currentEncryptionPassword.value = ''
      finish()
    },
  )
}

function loadRepair() {
  corruption.value = undefined
  corruptedDownloaded.value = false
  if (props.state.pauseReason !== 'corrupted-remote') return
  return tasks.run(inspectSyncCorruption, (value) => {
    corruption.value = value
    corruptedDownloaded.value = value.payloadMissing
  })
}

function downloadCorruption() {
  const item = corruption.value
  if (!item?.actualPayloadHash || item.payloadSize === undefined || item.payloadMissing) return
  const { corruptedRevisionId, actualPayloadHash, payloadSize } = item
  return tasks.run(
    () => downloadSyncCorruption(corruptedRevisionId, actualPayloadHash, payloadSize),
    (result) => {
      downloadBlob(new Blob([result.bytes]), result.filename)
      corruptedDownloaded.value = true
    },
  )
}

function repairCorruption() {
  const item = corruption.value
  if (!item || !corruptedDownloaded.value) return
  const choice = item.localMatchesPrevious ? undefined : repairChoice.value
  return tasks.run(
    async (isCurrent) => {
      await repairSyncCorruption({
        actualPayloadHash: item.actualPayloadHash,
        choice,
        downloaded: !item.payloadMissing,
        revisionId: item.corruptedRevisionId,
      })
      if (!isCurrent()) return
      ElMessage.success(t('webdavSync.repair.completed'))
      if (
        (await confirm(
          'webdavSync.repair.deleteEvidenceDescription',
          'webdavSync.repair.deleteEvidenceTitle',
        )) &&
        isCurrent()
      ) {
        await deleteSyncCorruption(item.corruptedRevisionId, item.actualPayloadHash)
      }
    },
    () => finish(),
  )
}

function retryStorageCheck() {
  return tasks.run(syncNow, () => finish())
}

function removeRemoteWallpapers() {
  return tasks.run(
    async (isCurrent) => {
      if (
        !(await confirm(
          'webdavSync.repair.removeWallpapersDescription',
          'webdavSync.repair.removeWallpapersTitle',
        )) ||
        !isCurrent()
      )
        return false
      await removeRemoteSyncWallpapers()
      return true
    },
    (done) => {
      if (done) finish('webdavSync.repair.removeWallpapersCompleted')
    },
  )
}

function disconnect(deleteRemote: boolean) {
  if (deleteRemote && deleteConfirmation.value !== DELETE_REMOTE_CONFIRMATION) return
  return tasks.run(
    () =>
      disconnectSyncConnection(
        deleteRemote,
        deleteRemote ? deleteConfirmation.value : undefined,
        deleteDirectory.value,
      ),
    () => {
      finish(deleteRemote ? 'webdavSync.disconnect.deleted' : 'webdavSync.disconnect.disconnected')
    },
  )
}

function loadDisconnectImpact() {
  deleteConfirmation.value = ''
  deleteDirectory.value = false
  return Promise.all([loadDevices(), loadHistory()])
}

watch(
  model,
  (mode) => {
    tasks.reset()
    currentEncryptionPassword.value = ''
    if (mode === 'conflict') void loadConflicts()
    else if (mode === 'history') void loadHistory()
    else if (mode === 'devices') void loadDevices()
    else if (mode === 'repair') void loadRepair()
    else if (mode === 'disconnect') void loadDisconnectImpact()
  },
  { immediate: true, flush: 'sync' },
)
</script>

<template>
  <el-dialog
    v-model="conflictVisible"
    :title="t('webdavSync.conflicts.title')"
    width="min(820px, 93%)"
    :close-on-click-modal="false"
    destroy-on-close
    append-to-body
  >
    <el-alert
      type="warning"
      :closable="false"
      show-icon
      :title="t('webdavSync.conflicts.noticeTitle')"
    >
      {{ t('webdavSync.conflicts.notice') }}
    </el-alert>
    <div class="conflict-sources">
      <span>{{ t('webdavSync.conflicts.sources') }}:</span>
      <el-tag v-for="source in conflictSources" :key="source.label" effect="plain">
        {{ source.label }}：{{ source.name }}
      </el-tag>
    </div>
    <el-space v-if="canBatchResolve" wrap class="conflict-batch-actions">
      <div style="color: var(--el-text-color-secondary)">
        {{ t('webdavSync.conflicts.batch.prefer') }}:
      </div>
      <el-button size="small" @click="preferAllConflicts('local')">
        {{ t('webdavSync.conflicts.local') }}
      </el-button>
      <el-button size="small" @click="preferAllConflicts('remote')">
        {{ t('webdavSync.conflicts.remote') }}
      </el-button>
    </el-space>
    <div v-loading="loading" class="conflict-list">
      <article v-for="row in conflictRows" :key="row.conflict.id" class="conflict-item">
        <header>
          <el-tag size="small" effect="plain">
            {{ row.presentation.section }}
          </el-tag>
          <strong>{{ row.presentation.title }}</strong>
        </header>
        <el-radio-group v-model="resolutions[row.conflict.id]" class="conflict-options">
          <template v-if="row.conflict.candidates?.length">
            <el-radio v-if="row.localCandidate" :value="row.localCandidate.id" border>
              <el-space>
                <computer-round />
                <span>{{ t('webdavSync.conflicts.local') }}</span>
              </el-space>
              <small>{{ row.localCandidate.displayValue }}</small>
            </el-radio>
            <el-radio
              v-for="candidate in row.remoteCandidates"
              :key="candidate.id"
              :value="candidate.id"
              border
            >
              <el-space>
                <storage-round />
                <span>
                  {{ t('webdavSync.conflicts.useDevice', { device: candidate.deviceName }) }}
                </span>
              </el-space>
              <small>{{ candidate.displayValue }}</small>
            </el-radio>
          </template>
          <template v-else>
            <el-radio value="local" border>
              <el-space>
                <computer-round />
                <span>{{ t('webdavSync.conflicts.local') }}</span>
              </el-space>
              <small>{{ row.presentation.local }}</small>
            </el-radio>
            <el-radio value="remote" border>
              <el-space>
                <storage-round />
                <span>{{ t('webdavSync.conflicts.remote') }}</span>
              </el-space>
              <small>{{ row.presentation.remote }}</small>
            </el-radio>
            <el-radio v-if="row.conflict.canKeepBoth" value="both" border>
              <call-merge-round />
              {{ t('webdavSync.conflicts.both') }}
              <small>{{ t('webdavSync.conflicts.bothNote') }}</small>
            </el-radio>
          </template>
        </el-radio-group>
      </article>
      <el-empty
        v-if="!loading && conflicts.length === 0"
        :description="t('webdavSync.conflicts.empty')"
      />
    </div>
    <template #footer>
      <el-button @click="conflictVisible = false">{{ t('webdavSync.later') }}</el-button>
      <el-button
        type="primary"
        :loading="loading"
        :disabled="!allConflictsResolved"
        @click="submitConflicts"
      >
        {{ t('webdavSync.conflicts.finish') }}
      </el-button>
    </template>
  </el-dialog>

  <el-dialog
    v-model="historyVisible"
    :title="t('webdavSync.history.title')"
    width="min(720px, 93%)"
    destroy-on-close
    append-to-body
  >
    <div v-loading="loading">
      <template v-if="historyPreview">
        <el-alert
          v-if="historyPreview.wallpaperUnavailable.length"
          type="warning"
          :closable="false"
          show-icon
          :title="t('webdavSync.history.wallpaperMissing')"
        />
        <div class="history-diff-list">
          <article v-for="row in historyDiffRows" :key="row.key">
            <header>
              <el-tag size="small" effect="plain">
                {{ row.categoryLabel }}
              </el-tag>
              <strong>
                {{ row.title }}
              </strong>
            </header>
            <div>
              <span>{{ t('webdavSync.history.current') }}</span>
              <span class="conflict-value">
                {{ row.currentValue }}
              </span>
            </div>
            <div>
              <span>{{ t('webdavSync.history.target') }}</span>
              <span class="conflict-value">
                {{ row.targetValue }}
              </span>
            </div>
          </article>
          <el-empty
            v-if="historyDiffRows.length === 0"
            :description="t('webdavSync.history.noDifferences')"
          />
        </div>
        <el-alert v-if="historyPreview.truncated" type="info" :closable="false">
          {{ t('webdavSync.history.truncated') }}
        </el-alert>
        <div class="dialog-actions">
          <el-button @click="historyPreview = undefined">
            {{ t('webdavSync.history.back') }}
          </el-button>
          <el-button type="primary" @click="restore(historyPreview)">
            {{ t('webdavSync.history.restore') }}
          </el-button>
        </div>
      </template>
      <div v-else class="history-list">
        <article v-for="revision in history" :key="revision.revisionId">
          <history-round />
          <div>
            <strong>
              {{ formatDate(revision.createdAt) }} ·
              {{ t(`webdavSync.history.reasons.${revision.reason}`) }}
            </strong>
            <span>{{ revision.deviceName }}</span>
            <small v-if="Object.values(revision.wallpaperAvailable).includes(false)">
              {{ t('webdavSync.history.wallpaperMissing') }}
            </small>
          </div>
          <el-button size="small" @click="previewHistory(revision)">
            {{ t('webdavSync.history.preview') }}
          </el-button>
        </article>
        <el-empty v-if="!loading && history.length === 0" />
      </div>
    </div>
  </el-dialog>

  <el-dialog
    v-model="devicesVisible"
    :title="t('webdavSync.devices.title')"
    width="min(650px, 93%)"
    destroy-on-close
    append-to-body
  >
    <div v-loading="loading" class="device-list">
      <article v-for="device in devices" :key="device.deviceId">
        <devices-round />
        <div>
          <strong>{{ device.name }}</strong>
          <span>
            {{ t('webdavSync.devices.firstSeen', { time: formatDate(device.firstSeenAt) }) }}
          </span>
        </div>
        <div>
          <span>{{ formatDate(device.lastSeenAt) }}</span>
          <el-tag v-if="device.stale" type="warning" size="small">
            {{ t('webdavSync.devices.stale') }}
          </el-tag>
        </div>
      </article>
      <el-alert
        type="warning"
        :closable="false"
        show-icon
        :title="t('webdavSync.devices.unknownTitle')"
      >
        {{ t('webdavSync.devices.unknownDescription') }}
      </el-alert>
    </div>
  </el-dialog>

  <el-dialog
    v-model="encryptionVisible"
    :title="t('webdavSync.encryption.title')"
    width="min(600px, 93%)"
    destroy-on-close
    append-to-body
  >
    <div class="dialog-heading">
      <security-round />
      <div>
        <strong>
          {{
            state.encrypted
              ? t('webdavSync.encryption.enabled')
              : t('webdavSync.encryption.disabled')
          }}
        </strong>
        <span>{{ t('webdavSync.encryption.description') }}</span>
      </div>
    </div>
    <template v-if="state.pauseReason === 'encryption-password'">
      <el-form-item :label="t('webdavSync.encryption.password')">
        <el-input v-model="currentEncryptionPassword" type="password" show-password />
      </el-form-item>
      <el-alert type="info" :closable="false">{{ t('webdavSync.encryption.keyNote') }}</el-alert>
    </template>
    <el-alert v-else type="info" :closable="false">
      {{ t('webdavSync.encryption.fixedMode') }}
    </el-alert>
    <template #footer>
      <el-button @click="encryptionVisible = false">{{ t('newtab:common.cancel') }}</el-button>
      <el-button
        v-if="state.pauseReason === 'encryption-password'"
        type="primary"
        :icon="LockRound"
        :loading="loading"
        :disabled="!currentEncryptionPassword"
        @click="unlock"
      >
        {{ t('webdavSync.encryption.unlock') }}
      </el-button>
    </template>
  </el-dialog>

  <el-dialog
    v-model="remoteDeletedVisible"
    :title="t('webdavSync.remoteDeleted.title')"
    width="min(560px, 93%)"
    destroy-on-close
    append-to-body
  >
    <el-result
      icon="warning"
      :title="t('webdavSync.remoteDeleted.title')"
      :sub-title="t('webdavSync.remoteDeleted.description')"
    >
      <template #extra>
        <el-button type="primary" :loading="loading" @click="disconnect(false)">
          {{ t('webdavSync.remoteDeleted.action') }}
        </el-button>
      </template>
    </el-result>
  </el-dialog>

  <el-dialog
    v-model="repairVisible"
    :title="repairTitle"
    width="min(650px, 93%)"
    destroy-on-close
    append-to-body
  >
    <template v-if="state.pauseReason === 'corrupted-remote'">
      <el-alert type="error" :closable="false" show-icon :title="t('webdavSync.repair.corrupted')">
        {{ t('webdavSync.repair.corruptedDescription') }}
      </el-alert>
      <div v-if="corruption" class="repair-details">
        <p>{{ t('webdavSync.repair.revision', { id: corruption.corruptedRevisionId }) }}</p>
        <p v-if="corruption.payloadSize !== undefined">
          {{ t('webdavSync.repair.size', { size: corruption.payloadSize }) }}
        </p>
      </div>
      <el-alert v-if="corruption?.payloadMissing" type="warning" :closable="false">
        {{ t('webdavSync.repair.missingPayload') }}
      </el-alert>
      <el-button v-else :icon="DownloadRound" :loading="loading" @click="downloadCorruption">
        {{
          corruptedDownloaded ? t('webdavSync.repair.downloaded') : t('webdavSync.repair.download')
        }}
      </el-button>
      <el-radio-group
        v-if="corruption && !corruption.localMatchesPrevious"
        v-model="repairChoice"
        class="repair-options"
      >
        <el-radio value="previous">{{ t('webdavSync.repair.previous') }}</el-radio>
        <el-radio value="local">{{ t('webdavSync.repair.local') }}</el-radio>
      </el-radio-group>
      <el-alert v-else-if="corruption?.localMatchesPrevious" type="info" :closable="false">
        {{ t('webdavSync.repair.same') }}
      </el-alert>
      <div class="dialog-actions">
        <el-button
          type="primary"
          :disabled="!corruptedDownloaded"
          :loading="loading"
          @click="repairCorruption"
        >
          {{ t('webdavSync.repair.action') }}
        </el-button>
      </div>
    </template>
    <template v-else-if="state.pauseReason === 'storage-full' || state.resourceOmissions.length">
      <el-alert
        type="warning"
        :closable="false"
        show-icon
        :title="t('webdavSync.repair.wallpaperTitle')"
      >
        {{ t('webdavSync.repair.wallpaperDescription') }}
      </el-alert>
      <ul>
        <li
          v-for="(item, index) in state.resourceOmissions"
          :key="`${item.kind}:${item.kind === 'wallpaper' ? item.variant : item.id}:${item.reason}:${index}`"
        >
          {{
            item.reason === 'storage-full'
              ? t('webdavSync.status.storageFull')
              : t(`webdavSync.omissions.${item.reason}`)
          }}
        </li>
      </ul>
      <div class="dialog-actions">
        <el-button
          v-if="state.pauseReason === 'storage-full'"
          :icon="StorageRound"
          @click="model = 'storage'"
        >
          {{ t('webdavSync.management.storage') }}
        </el-button>
        <el-button
          v-if="state.pauseReason === 'storage-full'"
          :loading="loading"
          @click="retryStorageCheck"
        >
          {{ t('webdavSync.repair.retry') }}
        </el-button>
        <el-button
          v-if="canRemoveRemoteWallpapers"
          type="danger"
          plain
          :loading="loading"
          @click="removeRemoteWallpapers"
        >
          {{ t('webdavSync.repair.removeWallpapersAction') }}
        </el-button>
      </div>
    </template>
  </el-dialog>

  <el-dialog
    v-model="disconnectVisible"
    :title="t('webdavSync.disconnect.title')"
    width="min(620px, 93%)"
    :close-on-click-modal="false"
    destroy-on-close
    append-to-body
  >
    <div v-loading="loading" class="disconnect-actions">
      <section class="disconnect-actions-section">
        <div>
          <strong>{{ t('webdavSync.disconnect.keepTitle') }}</strong>
          <p>{{ t('webdavSync.disconnect.keepDescription') }}</p>
        </div>
        <el-button type="primary" @click="disconnect(false)">
          {{ t('webdavSync.disconnect.keepAction') }}
        </el-button>
      </section>
      <el-collapse class="disconnect-actions-collapse">
        <el-collapse-item name="delete" :title="t('webdavSync.disconnect.deleteTitle')">
          <el-alert
            type="error"
            :closable="false"
            show-icon
            :title="
              t('webdavSync.disconnect.impact', {
                devices: devices.length,
                versions: history.length,
              })
            "
          >
            {{ t('webdavSync.disconnect.deleteDescription') }}
          </el-alert>
          <p>
            <el-checkbox v-model="deleteDirectory" :disabled="loading">
              {{ t('webdavSync.disconnect.deleteDirectory') }}
            </el-checkbox>
          </p>
          <p>
            {{ t('webdavSync.disconnect.typePrompt', { text: DELETE_REMOTE_CONFIRMATION }) }}
          </p>
          <el-space wrap>
            <el-input v-model="deleteConfirmation" autocomplete="off" />
            <el-button
              type="danger"
              :icon="DeleteForeverRound"
              :disabled="deleteConfirmation !== DELETE_REMOTE_CONFIRMATION"
              @click="disconnect(true)"
            >
              {{ t('webdavSync.disconnect.deleteAction') }}
            </el-button>
          </el-space>
        </el-collapse-item>
      </el-collapse>
    </div>
  </el-dialog>

  <WebDavStorageDialog v-if="storageVisible" v-model="storageVisible" @updated="emit('updated')" />
</template>

<style lang="scss">
.conflict-list,
.history-list,
.history-diff-list,
.device-list {
  display: grid;
  gap: 10px;
  max-height: 52vh;
  padding-top: 14px;
  overflow: auto;
}

.history-diff-list article {
  display: grid;
  gap: 8px;
  padding: 10px;
  background: var(--settings-option-background, var(--el-fill-color-light));
  border: 1px solid var(--el-border-color-lighter);
  border-radius: var(--le-radius-inner);

  header,
  div {
    display: flex;
    gap: 8px;
    align-items: flex-start;
  }

  > div > span:first-child {
    flex: 0 0 70px;
    color: var(--el-text-color-secondary);
  }
}

.conflict-sources {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  margin-top: 12px;
  color: var(--el-text-color-secondary);
}

.conflict-batch-actions {
  margin-top: 12px;
}

.conflict-item,
.history-list article,
.device-list article,
.disconnect-actions .disconnect-actions-collapse {
  padding: 12px;
  background: var(--settings-option-background, var(--el-fill-color-light));
  border: 1px solid var(--el-border-color-lighter);
  border-radius: var(--le-radius-inner);
}

.disconnect-actions-collapse {
  --el-collapse-header-height: initial;
  --el-collapse-border-color: transparent;
  --el-collapse-header-bg-color: transparent;
  --el-collapse-content-bg-color: transparent;
  border: none;

  .el-collapse-item__header,
  .el-collapse-item__wrap {
    border: none;
  }

  .el-collapse-item__content {
    padding: 0;
    margin-top: 1em;
  }
}

.conflict-item header {
  display: flex;
  gap: 8px;
  align-items: center;

  strong {
    min-width: 0;
    overflow-wrap: anywhere;
  }
}

.conflict-options {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 7px;
  margin-top: 10px;

  .el-radio {
    width: 100%;
    height: auto;
    min-height: 42px;
    margin: 0;
  }

  small {
    display: block;
    margin-top: 3px;
    color: var(--el-text-color-secondary);
    overflow-wrap: anywhere;
  }
}

@media (width <= 599px) {
  .conflict-options {
    grid-template-columns: 1fr;
  }
}

.history-list article,
.device-list article {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;

  > svg {
    width: 22px;
    height: 22px;
  }

  div {
    display: grid;
    gap: 3px;
  }

  span,
  small {
    color: var(--el-text-color-secondary);
  }
}

.dialog-heading {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-bottom: 16px;

  > svg {
    width: 32px;
    height: 32px;
    color: var(--el-color-primary);
  }

  div {
    display: grid;
    gap: 4px;
  }

  span {
    color: var(--el-text-color-secondary);
  }
}

.repair-details,
.repair-options,
.dialog-actions {
  margin-top: 14px;
}

.repair-options {
  display: grid;

  .el-radio {
    align-items: flex-start;
    height: auto;

    .el-radio__label {
      line-height: 1.4;
      white-space: normal;
    }
  }
}

.dialog-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-end;
}

.disconnect-actions {
  display: grid;
  gap: 10px;

  .el-checkbox {
    align-items: flex-start;
    height: auto;

    .el-checkbox__label {
      line-height: 1.4;
      white-space: normal;
    }
  }

  .disconnect-actions-section {
    display: flex;
    gap: 14px;
    align-items: center;
    justify-content: space-between;
    padding: 12px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--le-radius-inner);

    p {
      margin: 4px 0 0;
      color: var(--el-text-color-secondary);
    }
  }
}

@media (width <= 599px) {
  .history-list article,
  .device-list article {
    grid-template-columns: auto minmax(0, 1fr);

    > .el-button,
    > div:last-child {
      grid-column: 2;
    }
  }

  .disconnect-actions section {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
