<script setup lang="ts">
import '@newtab/styles/github-markdown.css'
import { useTranslation } from 'i18next-vue'

import { version } from '@/package.json'

import { isChinese } from '@/shared/i18n'
import { useSettingsStore } from '@/shared/settings'

import BaseDialog from '@newtab/components/BaseDialog.vue'
import { defineTrackedAsyncComponent } from '@newtab/shared/asyncProgress'

const { t } = useTranslation()
const settings = useSettingsStore()

const opened = defineModel<boolean>({ required: true })

const ChangelogZh = defineTrackedAsyncComponent(() => import('@/docs/CHANGELOG.md'))
const ChangelogEn = defineTrackedAsyncComponent(() => import('@/docs/CHANGELOG_en.md'))

function handleClose() {
  settings.pluginVersion = version
  settings.readChangeLog = true
}
</script>

<template>
  <base-dialog
    v-model="opened"
    :title="t('changelog.title')"
    container-class="changelog__dialog"
    @closed="handleClose"
  >
    <component :is="isChinese ? ChangelogZh : ChangelogEn" />
    <div class="markdown-body" style="padding-top: 21px">
      <h2>{{ t('changelog.otherVersions.title') }}</h2>
      <blockquote>
        <p>{{ t('changelog.otherVersions.description') }}</p>
        <ul>
          <li>
            <a href="https://github.com/Redlnn/lemon-new-tab/blob/master/docs/CHANGELOG.md">
              {{ t('changelog.otherVersions.linkZhCN') }}
            </a>
          </li>
          <li>
            <a href="https://github.com/Redlnn/lemon-new-tab/blob/master/docs/CHANGELOG_en.md">
              {{ t('changelog.otherVersions.linkEn') }}
            </a>
          </li>
        </ul>
      </blockquote>
    </div>
  </base-dialog>
</template>
