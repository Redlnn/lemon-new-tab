<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import Incognito16Regular from '~icons/fluent/incognito-16-regular'
import ContentCopyRound from '~icons/ic/round-content-copy'
import OpenInNewRound from '~icons/ic/round-open-in-new'

import { openUrlInNewWindow } from '@platform/runtime'

import { platformCapabilities } from '@/shared/platform/capabilities'
import { isSafeUrl } from '@/shared/url'

import { openUrlInIncognitoWindow } from '@newtab/shared/incognito'

const props = defineProps<{ url?: string; divideCopy?: boolean }>()
const emit = defineEmits<{ openTab: [url: string] }>()
const { t } = useTranslation()

function openWindow(incognito: boolean) {
  if (incognito && !platformCapabilities.openInIncognito) return
  if (!incognito && !platformCapabilities.openInNewWindow) return
  const url = props.url
  if (!url || !isSafeUrl(url)) return
  if (incognito) {
    return openUrlInIncognitoWindow(url)
  }
  void openUrlInNewWindow(url)
}

function copyLink() {
  if (props.url !== undefined) navigator.clipboard.writeText(props.url)
}
</script>

<template>
  <el-dropdown-item :icon="OpenInNewRound" @click="url !== undefined && emit('openTab', url)">
    <span>{{ t('settings:common.openInNewTab') }}</span>
  </el-dropdown-item>
  <el-dropdown-item
    v-if="platformCapabilities.openInNewWindow"
    :icon="OpenInNewRound"
    @click="openWindow(false)"
  >
    <span>{{ t('settings:common.openInNewWindow') }}</span>
  </el-dropdown-item>
  <el-dropdown-item
    v-if="platformCapabilities.openInIncognito"
    :icon="Incognito16Regular"
    @click="openWindow(true)"
  >
    <span>{{ t('settings:common.openInIncognitoWindow') }}</span>
  </el-dropdown-item>
  <el-dropdown-item :icon="ContentCopyRound" :divided="divideCopy" @click="copyLink">
    <span>{{ t('settings:common.copyLink') }}</span>
  </el-dropdown-item>
</template>
