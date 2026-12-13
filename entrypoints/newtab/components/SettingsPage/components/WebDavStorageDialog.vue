<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import CheckCircleRound from '~icons/ic/round-check-circle'
import DeleteForeverRound from '~icons/ic/round-delete-forever'
import RefreshRound from '~icons/ic/round-refresh'
import StorageRound from '~icons/ic/round-storage'

import { createTaskScope } from '@/shared/taskScope'
import { cleanupSyncOrphans, getSyncStorage } from '@/shared/webdavSync/bridge'
import type {
  WebDavOrphanEntry,
  WebDavOrphanKind,
  WebDavStorageInspection,
} from '@/shared/webdavSync/browserManagement'
import { formatWebDavError } from '@/shared/webdavSync/errors'

import { formatBytes } from '@newtab/shared/utils'

const emit = defineEmits<{ updated: [] }>()
const visible = defineModel<boolean>({ required: true })
const { t } = useTranslation('settings')

const loading = ref(false)
const cleaningPath = ref<string | null>(null)
const storage = shallowRef<WebDavStorageInspection>()

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

function formatSize(bytes: number) {
  return formatBytes(bytes).replace(' ', '\u00A0')
}

function formatDate(value?: string) {
  if (!value) return ''
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? dateFormatter.format(new Date(timestamp)) : ''
}

function showError(error: unknown) {
  ElMessage.error(formatWebDavError(error, t))
}

const tasks = createTaskScope((value) => {
  loading.value = value
}, showError)
onScopeDispose(() => tasks.reset())

function loadStorage() {
  return tasks.run(getSyncStorage, (value) => {
    storage.value = value
  })
}

const segments = computed(() => {
  const data = storage.value
  if (!data || data.totalBytes <= 0) return []
  return [
    { key: 'current', bytes: data.current.bytes },
    { key: 'history', bytes: data.history.bytes },
    { key: 'orphan', bytes: data.orphans.bytes },
  ]
    .filter((item) => item.bytes > 0)
    .map((item) => ({
      ...item,
      percent: (item.bytes / data.totalBytes) * 100,
    }))
})

const orphanKindTagType: Record<WebDavOrphanKind, 'danger' | 'info' | 'warning'> = {
  asset: 'danger',
  device: 'info',
  generation: 'danger',
  probe: 'info',
  revision: 'warning',
}

async function confirmCleanup(paths: string[], totalBytes: number) {
  const isAll = paths.length > 1
  try {
    await ElMessageBox.confirm(
      t(isAll ? 'webdavSync.storage.cleanupAllConfirm' : 'webdavSync.storage.cleanupOneConfirm', {
        count: paths.length,
        size: formatSize(totalBytes),
      }),
      t('webdavSync.storage.cleanupConfirmTitle'),
      { type: 'warning' },
    )
    return true
  } catch {
    return false
  }
}

function runCleanup(paths: string[], totalBytes: number, marker: string) {
  return tasks.run(
    async (isCurrent) => {
      if (!(await confirmCleanup(paths, totalBytes)) || !isCurrent()) return
      cleaningPath.value = marker
      try {
        return await cleanupSyncOrphans(paths)
      } finally {
        cleaningPath.value = null
      }
    },
    (result) => {
      if (!result) return
      storage.value = result.storage
      if (result.deletedCount > 0) {
        ElMessage.success(
          t('webdavSync.storage.cleanupSuccess', {
            count: result.deletedCount,
            size: formatSize(result.freedBytes),
          }),
        )
        emit('updated')
      } else {
        ElMessage.info(t('webdavSync.storage.cleanupNothing'))
      }
    },
  )
}

function cleanupAll() {
  const orphans = storage.value?.orphans
  if (!orphans?.items.length) return
  void runCleanup(
    orphans.items.map((item) => item.path),
    orphans.bytes,
    '__all__',
  )
}

function cleanupItem(item: WebDavOrphanEntry) {
  void runCleanup([item.path], item.size, item.path)
}

watch(
  visible,
  (open) => {
    tasks.reset()
    if (open) void loadStorage()
  },
  { immediate: true },
)
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="t('webdavSync.storage.title')"
    width="min(640px, 95vw)"
    destroy-on-close
    append-to-body
  >
    <div v-loading="loading" class="webdav-storage">
      <section v-if="storage" class="webdav-storage__overview">
        <div class="webdav-storage__overview-header">
          <div class="webdav-storage__overview-title">
            <storage-round class="webdav-storage__overview-icon" />
            <div>
              <div class="webdav-storage__overview-label">{{ t('webdavSync.storage.total') }}</div>
              <div class="webdav-storage__overview-value">
                <strong class="webdav-storage__size">{{ formatSize(storage.totalBytes) }}</strong>
                <span class="webdav-storage__meta">
                  {{ t('webdavSync.storage.fileCount', { count: storage.totalFileCount }) }}
                </span>
              </div>
            </div>
          </div>
          <el-button
            :icon="RefreshRound"
            circle
            size="small"
            :disabled="loading"
            :aria-label="t('webdavSync.refresh')"
            @click="loadStorage"
          />
        </div>

        <div class="webdav-storage__bar" role="presentation">
          <span
            v-for="segment in segments"
            :key="segment.key"
            class="webdav-storage__bar-segment"
            :class="`webdav-storage__bar-segment--${segment.key}`"
            :style="{ width: `${segment.percent}%` }"
          />
        </div>

        <div class="webdav-storage__cards">
          <div class="webdav-storage__card">
            <div class="webdav-storage__card-head">
              <span class="webdav-storage__dot webdav-storage__dot--current" />
              <span class="webdav-storage__card-label">{{ t('webdavSync.storage.current') }}</span>
            </div>
            <strong class="webdav-storage__card-size">
              {{ formatSize(storage.current.bytes) }}
            </strong>
            <div class="webdav-storage__card-meta">
              {{
                t('webdavSync.storage.versionFileSummary', {
                  versions: storage.current.revisionCount,
                  files: storage.current.fileCount,
                })
              }}
            </div>
            <div v-if="storage.current.assetBytes > 0" class="webdav-storage__card-detail">
              {{
                t('webdavSync.storage.currentBreakdown', {
                  data: formatSize(storage.current.revisionBytes),
                  wallpapers: formatSize(storage.current.assetBytes),
                })
              }}
            </div>
          </div>

          <div class="webdav-storage__card">
            <div class="webdav-storage__card-head">
              <span class="webdav-storage__dot webdav-storage__dot--history" />
              <span class="webdav-storage__card-label">{{ t('webdavSync.storage.history') }}</span>
            </div>
            <strong class="webdav-storage__card-size">
              {{ formatSize(storage.history.bytes) }}
            </strong>
            <div class="webdav-storage__card-meta">
              {{
                t('webdavSync.storage.versionFileSummary', {
                  versions: storage.history.revisionCount,
                  files: storage.history.fileCount,
                })
              }}
            </div>
            <div v-if="storage.history.assetBytes > 0" class="webdav-storage__card-detail">
              {{
                t('webdavSync.storage.historyBreakdown', {
                  data: formatSize(storage.history.revisionBytes),
                  wallpapers: formatSize(storage.history.assetBytes),
                })
              }}
            </div>
          </div>

          <div class="webdav-storage__card">
            <div class="webdav-storage__card-head">
              <span class="webdav-storage__dot webdav-storage__dot--orphan" />
              <span class="webdav-storage__card-label">{{ t('webdavSync.storage.orphans') }}</span>
            </div>
            <strong class="webdav-storage__card-size">
              {{ formatSize(storage.orphans.bytes) }}
            </strong>
            <div class="webdav-storage__card-meta">
              {{
                storage.orphans.fileCount > 0
                  ? t('webdavSync.storage.orphanCount', { count: storage.orphans.fileCount })
                  : t('webdavSync.storage.noOrphansShort')
              }}
            </div>
          </div>
        </div>
      </section>

      <section v-if="storage" class="webdav-storage__orphans">
        <div class="webdav-storage__orphans-header">
          <div class="webdav-storage__orphans-title">
            <span>{{ t('webdavSync.storage.orphanSectionTitle') }}</span>
            <el-tag v-if="storage.orphans.fileCount > 0" type="danger" size="small" effect="light">
              {{ storage.orphans.fileCount }}
            </el-tag>
          </div>
          <el-button
            v-if="storage.orphans.items.length > 0"
            type="danger"
            plain
            size="small"
            :icon="DeleteForeverRound"
            :loading="cleaningPath === '__all__'"
            :disabled="loading"
            @click="cleanupAll"
          >
            {{
              t('webdavSync.storage.cleanupAll', {
                size: formatSize(storage.orphans.bytes),
              })
            }}
          </el-button>
        </div>

        <div v-if="storage.orphans.items.length === 0" class="webdav-storage__clean">
          <check-circle-round class="webdav-storage__clean-icon" />
          <span>{{ t('webdavSync.storage.cleanMessage') }}</span>
        </div>

        <div v-else class="webdav-storage__orphan-list">
          <div
            v-for="item in storage.orphans.items"
            :key="item.path"
            class="webdav-storage__orphan-item"
          >
            <el-tag :type="orphanKindTagType[item.kind]" size="small" effect="plain">
              {{ t(`webdavSync.storage.kinds.${item.kind}`) }}
            </el-tag>
            <div class="webdav-storage__orphan-info">
              <span class="webdav-storage__orphan-name" :title="item.path">{{ item.name }}</span>
              <span
                v-if="formatDate(item.lastModified) || item.recent"
                class="webdav-storage__orphan-date"
              >
                {{ formatDate(item.lastModified) }}
                <template v-if="item.recent">
                  {{ formatDate(item.lastModified) ? ' · ' : ''
                  }}{{ t('webdavSync.storage.recentTag') }}
                </template>
              </span>
            </div>
            <span class="webdav-storage__orphan-size">{{ formatSize(item.size) }}</span>
            <el-button
              type="danger"
              text
              circle
              size="small"
              :icon="DeleteForeverRound"
              :loading="cleaningPath === item.path"
              :disabled="loading"
              :aria-label="t('webdavSync.storage.deleteItem')"
              @click="cleanupItem(item)"
            />
          </div>
        </div>
      </section>

      <div v-else-if="!loading" class="webdav-storage__empty">
        <el-empty :description="t('webdavSync.storage.loadFailed')">
          <el-button size="small" @click="loadStorage">{{
            t('webdavSync.repair.retry')
          }}</el-button>
        </el-empty>
      </div>

      <p v-if="storage" class="webdav-storage__note">{{ t('webdavSync.storage.note') }}</p>
    </div>
  </el-dialog>
</template>

<style>
.webdav-storage {
  display: grid;
  gap: 14px;
  min-height: 220px;
}

.webdav-storage__overview {
  display: grid;
  gap: 14px;
  padding: 16px;
  background: var(--settings-option-background, var(--el-fill-color-light));
  border: 1px solid var(--el-border-color-lighter);
  border-radius: var(--le-radius-inner);
}

.webdav-storage__overview-header {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
}

.webdav-storage__overview-title {
  display: flex;
  gap: 12px;
  align-items: center;
}

.webdav-storage__overview-icon {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  color: var(--el-color-primary);
}

.webdav-storage__overview-label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.webdav-storage__overview-value {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: baseline;
  margin-top: 2px;
}

.webdav-storage__size,
.webdav-storage__card-size,
.webdav-storage__orphan-size {
  font-variant-numeric: tabular-nums;
}

.webdav-storage__size {
  font-size: 20px;
  line-height: 1.2;
}

.webdav-storage__meta {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.webdav-storage__bar {
  display: flex;
  gap: 2px;
  height: 10px;
  overflow: hidden;
  background: var(--el-fill-color-darker);
  border-radius: 999px;
}

.webdav-storage__bar-segment {
  min-width: 6px;
  height: 100%;
  transition: width 0.25s ease;
}

.webdav-storage__bar-segment--current,
.webdav-storage__dot--current {
  background: var(--el-color-primary);
}

.webdav-storage__bar-segment--history,
.webdav-storage__dot--history {
  background: var(--el-color-info);
}

.webdav-storage__bar-segment--orphan,
.webdav-storage__dot--orphan {
  background: var(--el-color-danger);
}

.webdav-storage__cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.webdav-storage__card {
  display: grid;
  gap: 4px;
  align-content: start;
  padding: 12px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: var(--le-radius-inner);
}

.webdav-storage__card-head {
  display: flex;
  gap: 6px;
  align-items: center;
}

.webdav-storage__dot {
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.webdav-storage__card-label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.webdav-storage__card-size {
  font-size: 16px;
  line-height: 1.3;
}

.webdav-storage__card-meta,
.webdav-storage__card-detail {
  font-size: 12px;
  line-height: 1.4;
  color: var(--el-text-color-secondary);
}

.webdav-storage__orphans {
  display: grid;
  gap: 10px;
}

.webdav-storage__orphans-header {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
}

.webdav-storage__orphans-title {
  display: flex;
  gap: 8px;
  align-items: center;
  font-weight: 600;
}

.webdav-storage__clean {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 14px 16px;
  color: var(--el-text-color-secondary);
  background: var(--settings-option-background, var(--el-fill-color-light));
  border: 1px solid var(--el-border-color-lighter);
  border-radius: var(--le-radius-inner);
}

.webdav-storage__clean-icon {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  color: var(--el-color-success);
}

.webdav-storage__orphan-list {
  display: grid;
  gap: 8px;
  max-height: 220px;
  overflow: auto;
}

.webdav-storage__orphan-item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  gap: 10px;
  align-items: center;
  padding: 10px 12px;
  background: var(--settings-option-background, var(--el-fill-color-light));
  border: 1px solid var(--el-border-color-lighter);
  border-radius: var(--le-radius-inner);
}

.webdav-storage__orphan-info {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.webdav-storage__orphan-name {
  overflow: hidden;
  text-overflow: ellipsis;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  white-space: nowrap;
}

.webdav-storage__orphan-date {
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.webdav-storage__orphan-size {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  white-space: nowrap;
}

.webdav-storage__note {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}

@media (width <= 599px) {
  .webdav-storage__cards {
    grid-template-columns: 1fr;
  }

  .webdav-storage__orphan-item {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  .webdav-storage__orphan-size {
    grid-column: 2;
  }
}
</style>
