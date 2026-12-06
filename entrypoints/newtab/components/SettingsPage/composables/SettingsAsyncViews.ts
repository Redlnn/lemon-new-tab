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

import ThemeSettings from '../Settings/ThemeSettings.vue'

function page(icon: Component, titleKey: string, view: Component) {
  return { icon, titleKey, view }
}

export const SETTINGS_PAGES = {
  theme: page(ColorLensOutlined, 'theme.title', ThemeSettings),
  layout: page(
    DashboardOutlined,
    'layout.title',
    defineAsyncComponent(() => import('../Settings/LayoutSettings.vue')),
  ),
  clock: page(
    ClockCircleOutlined,
    'clock.title',
    defineAsyncComponent(() => import('../Settings/ClockSettings.vue')),
  ),
  search: page(
    SearchOutlined,
    'search.title',
    defineAsyncComponent(() => import('../Settings/SearchSettings.vue')),
  ),
  background: page(
    PictureOutlined,
    'background.title',
    defineAsyncComponent(() => import('../Settings/BackgroundSettings.vue')),
  ),
  quickLinks: page(
    DockRow24Regular,
    'quickLinks.title',
    defineAsyncComponent(() => import('../Settings/QuickLinksSettings.vue')),
  ),
  dock: page(
    ExtendedDock24Regular,
    'dock.title',
    defineAsyncComponent(() => import('../Settings/DockSettings.vue')),
  ),
  bookmarkSidebar: page(
    BookmarkBorderRound,
    'bookmark.title',
    defineAsyncComponent(() => import('../Settings/BookmarkSidebarSettings.vue')),
  ),
  yiyan: page(
    FormatQuoteRound,
    'yiyan.title',
    defineAsyncComponent(() => import('../Settings/YiyanSettings.vue')),
  ),
  performance: page(
    ApiRound,
    'perf.title',
    defineAsyncComponent(() => import('../Settings/PerformanceSettings.vue')),
  ),
  webdavSync: page(
    CloudSyncRound,
    'webdavSync.title',
    defineAsyncComponent(() => import('../Settings/WebDavSyncSettings.vue')),
  ),
  other: page(
    ControlOutlined,
    'other.title',
    defineAsyncComponent(() => import('../Settings/OtherSettings.vue')),
  ),
}

export type SettingsRoute = keyof typeof SETTINGS_PAGES | 'menu'
