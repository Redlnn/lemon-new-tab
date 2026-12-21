import { platformAsyncComponents } from '@platform/asyncComponents'
import ClockCircleOutlined from '~icons/ant-design/clock-circle-outlined'
import ControlOutlined from '~icons/ant-design/control-outlined'
import PictureOutlined from '~icons/ant-design/picture-outlined'
import SearchOutlined from '~icons/ant-design/search-outlined'
import DockRow24Regular from '~icons/fluent/dock-row-24-regular'
import ExtendedDock24Regular from '~icons/fluent/extended-dock-24-regular'
import ColorLensOutlined from '~icons/ic/outline-color-lens'
import ApiRound from '~icons/ic/round-api'
import BookmarkBorderRound from '~icons/ic/round-bookmark-border'
import CloudSyncRound from '~icons/ic/round-cloud-sync'
import DashboardOutlined from '~icons/ic/round-dashboard'
import FormatQuoteRound from '~icons/ic/round-format-quote'

import { isFeatureAvailable, type PlatformFeatureKey } from '@/shared/platform/capabilities'

import { defineTrackedAsyncComponent } from '@newtab/shared/asyncProgress'

import ThemeSettings from '../Settings/ThemeSettings.vue'

interface SettingsPageDefinition {
  icon: Component
  titleKey: string
  view: Component | null
  feature?: PlatformFeatureKey
}

function page(
  icon: Component,
  titleKey: string,
  view: Component | null,
  feature?: PlatformFeatureKey,
): SettingsPageDefinition {
  return { icon, titleKey, view, feature }
}

export const SETTINGS_PAGES = {
  theme: page(ColorLensOutlined, 'theme.title', ThemeSettings),
  layout: page(
    DashboardOutlined,
    'layout.title',
    defineTrackedAsyncComponent(() => import('../Settings/LayoutSettings.vue')),
  ),
  clock: page(
    ClockCircleOutlined,
    'clock.title',
    defineTrackedAsyncComponent(() => import('../Settings/ClockSettings.vue')),
  ),
  search: page(
    SearchOutlined,
    'search.title',
    defineTrackedAsyncComponent(() => import('../Settings/SearchSettings.vue')),
  ),
  background: page(
    PictureOutlined,
    'background.title',
    defineTrackedAsyncComponent(() => import('../Settings/BackgroundSettings.vue')),
  ),
  quickLinks: page(
    DockRow24Regular,
    'quickLinks.title',
    defineTrackedAsyncComponent(() => import('../Settings/QuickLinksSettings.vue')),
  ),
  dock: page(
    ExtendedDock24Regular,
    'dock.title',
    defineTrackedAsyncComponent(() => import('../Settings/DockSettings.vue')),
  ),
  bookmarkSidebar: page(
    BookmarkBorderRound,
    'bookmark.title',
    platformAsyncComponents.bookmarkSidebarSettings,
    'bookmarks',
  ),
  yiyan: page(FormatQuoteRound, 'yiyan.title', platformAsyncComponents.yiyanSettings, 'yiyan'),
  performance: page(
    ApiRound,
    'perf.title',
    defineTrackedAsyncComponent(() => import('../Settings/PerformanceSettings.vue')),
  ),
  webdavSync: page(
    CloudSyncRound,
    'webdavSync.title',
    platformAsyncComponents.webdavSyncSettings,
    'webdavSync',
  ),
  other: page(
    ControlOutlined,
    'other.title',
    defineTrackedAsyncComponent(() => import('../Settings/OtherSettings.vue')),
  ),
}

export type SettingsPageKey = keyof typeof SETTINGS_PAGES
export type SettingsRoute = SettingsPageKey | 'menu'

export function isSettingsPageDisabled(route: SettingsRoute): boolean {
  if (route === 'menu') return false
  const def = SETTINGS_PAGES[route]
  return Boolean((def.feature && !isFeatureAvailable(def.feature)) || !def.view)
}

export function getSettingsPageFeature(route: SettingsRoute): PlatformFeatureKey | undefined {
  if (route === 'menu') return undefined
  return SETTINGS_PAGES[route].feature
}
