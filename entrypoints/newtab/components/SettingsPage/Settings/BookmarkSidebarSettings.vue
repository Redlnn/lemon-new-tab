<script setup lang="ts">
import { useTranslation } from 'i18next-vue'

import { DrawerDirection } from '@/shared/enums'
import { useSettingsStore } from '@/shared/settings'

import { BOOKMARK_SORT_MODE_OPTIONS } from '@newtab/components/Bookmark/sortOptions'
import { isHasTouchDevice } from '@newtab/shared/touch'

import SettingsSection from './SettingsSection.vue'
import SettingsSwitch from './SettingsSwitch.vue'

const { t } = useTranslation('ext')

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
</script>

<template>
  <div class="settings-page-grid">
    <SettingsSection section="display" :tip="t('bookmark.syncNote')" grid mobile-open>
      <div data-setting-id="bookmark.direction" class="settings__item settings__item--horizontal">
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
      <SettingsSwitch
        data-setting-id="bookmark.showBtn"
        v-model="settings.bookmark.showBtn"
        :label="t('bookmark.showBtn')"
      />
    </SettingsSection>

    <SettingsSection section="behavior" grid>
      <div
        data-setting-id="bookmark.defaultSortMode"
        class="settings__item settings__item--horizontal settings__item--with-note"
      >
        <div class="settings__label">{{ t('bookmark.defaultSort') }}</div>
        <el-select
          v-model="settings.bookmark.defaultSortMode"
          placeholder="Select"
          style="width: 120px"
        >
          <el-option
            v-for="item in BOOKMARK_SORT_MODE_OPTIONS"
            :key="item.value"
            :label="t(item.labelKey)"
            :value="item.value"
          />
        </el-select>
      </div>
      <SettingsSwitch
        data-setting-id="bookmark.rightClickToOpen"
        v-model="settings.bookmark.rightClickToOpen"
        :disabled="settings.dock.launchpad.rightClickToOpen"
        :disabled-tip="t('bookmark.rightClickDisabledNote')"
        :label="
          isHasTouchDevice
            ? t('bookmark.swipeOrRightClickToOpen')
            : t('settings:common.rightClickToOpen')
        "
        :tip="
          isHasTouchDevice
            ? t('bookmark.swipeOrRightClickToOpenTip')
            : t('bookmark.rightClickToOpenTip')
        "
      />
    </SettingsSection>
  </div>
</template>
