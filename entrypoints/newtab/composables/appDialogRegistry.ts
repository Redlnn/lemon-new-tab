import type { Component } from 'vue'

import { platformAsyncComponents } from '@platform/asyncComponents'

import { ensureI18nNamespaces } from '@/shared/i18n'

import { createTrackedAsyncComponent } from '@newtab/shared/asyncProgress'

import type { AppDialogName, SimpleDialogName } from './appDialogs'

export interface AppDialogRegistry {
  simple: Record<SimpleDialogName, Component | null>
  quickLink: Component
  groupSelect: Component
  permission: Component | null
  syncRetirement: Component | null
  prefetch: (name: AppDialogName) => void
}

function withI18nNamespace<T>(loader: () => Promise<T>, ns: string): () => Promise<T> {
  return () => Promise.all([loader(), ensureI18nNamespaces(ns)]).then(([mod]) => mod)
}

// 只有宿主导入注册表；调用方不依赖组件。首次显示时加载，之后保留实例；加载失败时重置状态以支持重试。
export function createAppDialogRegistry(
  onLoadError: (name: AppDialogName) => void,
  onGroupSelectError: () => void,
): AppDialogRegistry {
  const tracked = {
    settings: createTrackedAsyncComponent(
      withI18nNamespace(() => import('../components/SettingsPage/index.vue'), 'settings'),
      { onError: () => onLoadError('settings') },
    ),
    changelog: createTrackedAsyncComponent(() => import('../components/Changelog.vue'), {
      onError: () => onLoadError('changelog'),
    }),
    faq: createTrackedAsyncComponent(
      withI18nNamespace(() => import('../components/Faq.vue'), 'faq'),
      { onError: () => onLoadError('faq') },
    ),
    about: createTrackedAsyncComponent(() => import('../components/About.vue'), {
      onError: () => onLoadError('about'),
    }),
    searchEngines: createTrackedAsyncComponent(
      withI18nNamespace(() => import('../components/SearchEnginesSwitcher/index.vue'), 'settings'),
      { onError: () => onLoadError('searchEngines') },
    ),
    background: createTrackedAsyncComponent(
      withI18nNamespace(() => import('../components/BackgroundSwitcher/index.vue'), 'settings'),
      { onError: () => onLoadError('background') },
    ),
    note: createTrackedAsyncComponent(() => import('../components/Note/index.vue'), {
      onError: () => onLoadError('note'),
    }),
    todo: createTrackedAsyncComponent(() => import('../components/Widgets/TodoDialog.vue'), {
      onError: () => onLoadError('todo'),
    }),
    pomodoro: createTrackedAsyncComponent(
      () => import('../components/Widgets/PomodoroDialog.vue'),
      {
        onError: () => onLoadError('pomodoro'),
      },
    ),
    timer: createTrackedAsyncComponent(() => import('../components/Widgets/TimerDialog.vue'), {
      onError: () => onLoadError('timer'),
    }),
    countdown: createTrackedAsyncComponent(
      () => import('../components/Widgets/CountdownDialog.vue'),
      {
        onError: () => onLoadError('countdown'),
      },
    ),
    builtinApps: createTrackedAsyncComponent(() => import('../components/BuiltinAppsDialog.vue'), {
      onError: () => onLoadError('builtinApps'),
    }),
    quickLink: createTrackedAsyncComponent(
      withI18nNamespace(
        () => import('../components/QuickLinks/components/AddQuickLinkDialog.vue'),
        'settings',
      ),
      { onError: () => onLoadError('quickLink') },
    ),
  }
  const groupSelect = createTrackedAsyncComponent(
    () => import('../components/QuickLinks/components/QuickLinkGroupSelectDialog.vue'),
    { onError: onGroupSelectError },
  )

  const simple: Record<SimpleDialogName, Component | null> = {
    settings: tracked.settings.component,
    changelog: tracked.changelog.component,
    faq: tracked.faq.component,
    about: tracked.about.component,
    searchEngines: tracked.searchEngines.component,
    background: tracked.background.component,
    bookmark: platformAsyncComponents.bookmarkDialog,
    note: tracked.note.component,
    todo: tracked.todo.component,
    pomodoro: tracked.pomodoro.component,
    timer: tracked.timer.component,
    countdown: tracked.countdown.component,
    builtinApps: tracked.builtinApps.component,
  }

  const prefetch = (name: AppDialogName) => {
    if (name === 'bookmark') return
    tracked[name].preload()
  }

  return {
    simple,
    quickLink: tracked.quickLink.component,
    groupSelect: groupSelect.component,
    permission: platformAsyncComponents.permissionDialog,
    syncRetirement: platformAsyncComponents.syncRetirementDialog,
    prefetch,
  }
}
