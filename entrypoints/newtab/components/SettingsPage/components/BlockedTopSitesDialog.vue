<script setup lang="ts">
import { fetchPlatformTopSites } from '@platform/features'
import { useTranslation } from 'i18next-vue'
import RestoreRound from '~icons/ic/round-restore'

import CompactDialog from '@newtab/components/CompactDialog.vue'
import {
  restoreAllBlockedSites,
  restoreBlockedSite,
} from '@newtab/components/QuickLinks/utils/topSites'

const props = defineProps<{
  sites: readonly string[]
}>()

const visible = defineModel<boolean>({ required: true })
const { t } = useTranslation('settings')

const titleMap = shallowRef<Map<string, string>>(new Map())

function getFallbackLabel(url: string) {
  try {
    return new URL(url).hostname || url
  } catch {
    return url
  }
}

const displayItems = computed(() =>
  props.sites.map((url) => ({
    url,
    label: titleMap.value.get(url) || getFallbackLabel(url),
  })),
)

async function loadTopSiteTitles() {
  const sites = await fetchPlatformTopSites().catch(() => [])
  const next = new Map<string, string>()
  for (const site of sites) {
    if (site.url && site.title) next.set(site.url, site.title)
  }
  titleMap.value = next
}

async function handleRestoreOne(url: string) {
  const isLast = props.sites.length <= 1
  await restoreBlockedSite(url)
  if (isLast) {
    visible.value = false
    ElMessage.success(t('newtab:quickLinks.hideTopMessage.restoreSuccess'))
  }
}

async function handleRestoreAll() {
  if (props.sites.length === 0) return
  await restoreAllBlockedSites()
  visible.value = false
  ElMessage.success(t('newtab:quickLinks.hideTopMessage.restoreSuccess'))
}
</script>

<template>
  <CompactDialog
    v-model="visible"
    :title="t('quickLinks.restoreDefault')"
    width="min(420px, 92vw)"
    dialog-class="blocked-top-sites-dialog"
    destroy-on-close
    @open="loadTopSiteTitles"
  >
    <el-scrollbar max-height="300px" class="blocked-top-sites__scroll">
      <div class="blocked-top-sites__list">
        <div v-for="item in displayItems" :key="item.url" class="blocked-top-sites__item">
          <div class="blocked-top-sites__info">
            <div class="blocked-top-sites__title" :title="item.label">{{ item.label }}</div>
            <div class="blocked-top-sites__url" :title="item.url">{{ item.url }}</div>
          </div>
          <el-button
            type="primary"
            plain
            size="small"
            :icon="RestoreRound"
            @click="handleRestoreOne(item.url)"
          >
            {{ t('quickLinks.restoreAction') }}
          </el-button>
        </div>
      </div>
    </el-scrollbar>

    <template v-if="sites.length > 1" #footer>
      <el-popconfirm
        width="230"
        placement="top"
        :confirm-button-text="t('newtab:common.confirm')"
        :cancel-button-text="t('newtab:common.no')"
        :icon="RestoreRound"
        icon-color="var(--el-color-warning)"
        :title="t('quickLinks.restoreDefaultTitle')"
        @confirm="handleRestoreAll"
      >
        <template #reference>
          <el-button
            type="primary"
            plain
            class="blocked-top-sites__restore-all"
            :icon="RestoreRound"
          >
            {{ t('quickLinks.restoreAll') }}
          </el-button>
        </template>
      </el-popconfirm>
    </template>
  </CompactDialog>
</template>

<style lang="scss">
.blocked-top-sites-dialog {
  --blocked-top-site-item-bg: var(--el-fill-color-light);
}

html.colorful .blocked-top-sites-dialog {
  --blocked-top-site-item-bg: var(--le-colorful-surface-strong);
}

html.monet .blocked-top-sites-dialog {
  --blocked-top-site-item-bg: var(--md-surface-container-highest);
}

html.dialog-transparent .blocked-top-sites-dialog {
  --blocked-top-site-item-bg: color-mix(
    in oklab,
    var(--el-fill-color-light),
    transparent var(--le-dialog-secondary-transparency)
  );
}

html.colorful.dialog-transparent .blocked-top-sites-dialog {
  --blocked-top-site-item-bg: color-mix(
    in oklab,
    var(--le-colorful-surface-strong),
    transparent var(--le-dialog-secondary-transparency)
  );
}

html.monet.dialog-transparent .blocked-top-sites-dialog {
  --blocked-top-site-item-bg: color-mix(
    in oklab,
    var(--md-surface-container-highest),
    transparent var(--le-dialog-secondary-transparency)
  );
}

.blocked-top-sites__scroll {
  margin-top: 4px;
}

.blocked-top-sites__list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.blocked-top-sites__item {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  min-width: 0;
  padding: 10px 12px;
  background-color: var(--blocked-top-site-item-bg);
  border-radius: var(--le-radius-inner);
}

.blocked-top-sites__info {
  flex: 1;
  min-width: 0;
}

.blocked-top-sites__title,
.blocked-top-sites__url {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.blocked-top-sites__title {
  font-size: var(--el-font-size-small);
  font-weight: 500;
  line-height: 1.4;
  color: var(--el-text-color-primary);
}

.blocked-top-sites__url {
  margin-top: 2px;
  font-size: var(--el-font-size-extra-small);
  line-height: 1.3;
  color: var(--el-text-color-secondary);
}

.blocked-top-sites__restore-all.el-button {
  width: 100%;
  margin-left: 0;
}
</style>
