<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

import { DrawerDirection, SortMode } from '@/shared/enums'
import { useSettingsStore } from '@/shared/settings'

import SyncAvailabilityIcon from '../components/SyncAvailabilityIcon.vue'

import SettingsSection from './SettingsSection.vue'
import SettingsSwitch from './SettingsSwitch.vue'

const { t } = useTranslation('settings')
const { t: tt } = useTranslation()

const settings = useSettingsStore()

const directionOptions = [
  {
    label: 'bookmark.direction.rtl',
    value: DrawerDirection.rtl,
  },
  {
    label: 'bookmark.direction.ltr',
    value: DrawerDirection.ltr,
  },
]

const sortModeOptions = [
  {
    label: 'bookmark.sortMode.origin',
    value: SortMode.Original,
  },
  {
    label: 'bookmark.sortMode.nameAsc',
    value: SortMode.NameAsc,
  },
  {
    label: 'bookmark.sortMode.nameDesc',
    value: SortMode.NameDesc,
  },
  {
    label: 'bookmark.sortMode.createdAsc',
    value: SortMode.CreatedAsc,
  },
  {
    label: 'bookmark.sortMode.createdDesc',
    value: SortMode.CreatedDesc,
  },
]
</script>

<template>
  <div class="settings-page-grid">
    <SettingsSection section="display" grid mobile-open>
      <el-alert type="info" :closable="false" show-icon>
        {{ t('bookmark.syncNote') }}
        <SyncAvailabilityIcon catalog-key="bookmarks" />
      </el-alert>
      <div class="settings__item settings__item--horizontal">
        <div class="settings__label">{{ t('bookmark.direction.title') }}</div>
        <el-select v-model="settings.bookmark.direction" placeholder="Select" style="width: 120px">
          <el-option
            v-for="item in directionOptions"
            :key="item.value"
            :label="t(item.label)"
            :value="item.value"
          />
        </el-select>
      </div>
      <SettingsSwitch v-model="settings.bookmark.showBtn" :label="t('bookmark.showBtn')" />
    </SettingsSection>

    <SettingsSection section="behavior" grid>
      <div class="settings__item settings__item--horizontal settings__item--with-note">
        <div class="settings__label">{{ t('bookmark.defaultSort') }}</div>
        <el-select
          v-model="settings.bookmark.defaultSortMode"
          placeholder="Select"
          style="width: 120px"
        >
          <el-option
            v-for="item in sortModeOptions"
            :key="item.value"
            :label="tt(item.label)"
            :value="item.value"
          />
        </el-select>
      </div>
      <SettingsSwitch
        class="settings__item--with-note"
        v-model="settings.bookmark.rightClickToOpen"
        :disabled="settings.dock.launchpad.rightClickToOpen"
        :label="t('bookmark.rightClickToOpen')"
        :note="
          settings.dock.launchpad.rightClickToOpen
            ? t('bookmark.rightClickDisabledNote')
            : undefined
        "
      />
    </SettingsSection>
  </div>
</template>
