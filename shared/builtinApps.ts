import countdownIconUrl from '@newtab/assets/countdown.svg?url&no-inline'
import noteIconUrl from '@newtab/assets/note.svg?url&no-inline'
import pomodoroIconUrl from '@newtab/assets/pomodoro.svg?url&no-inline'
import timerIconUrl from '@newtab/assets/timer.svg?url&no-inline'
import todoIconUrl from '@newtab/assets/todo.svg?url&no-inline'

import {
  BUILT_IN_APP_IDS,
  isBuiltInAppId,
  isWidgetBuiltInAppId,
  normalizeBuiltInAppOrder,
  type BuiltInAppId,
  type WidgetBuiltInAppId,
} from './builtinAppIds.ts'
import { registerBundledAssetUrl } from './media/imageSource'

export {
  BUILT_IN_APP_IDS,
  isBuiltInAppId,
  isWidgetBuiltInAppId,
  normalizeBuiltInAppOrder,
  type BuiltInAppId,
  type WidgetBuiltInAppId,
}

registerBundledAssetUrl(noteIconUrl)
registerBundledAssetUrl(todoIconUrl)
registerBundledAssetUrl(pomodoroIconUrl)
registerBundledAssetUrl(timerIconUrl)
registerBundledAssetUrl(countdownIconUrl)

export const BUILT_IN_APP_URL_PREFIX = 'lemon-new-tab://app/'

export const builtInApps = {
  note: {
    id: 'note',
    titleKey: 'builtinApps.note',
    iconUrl: noteIconUrl,
  },
  todo: {
    id: 'todo',
    titleKey: 'builtinApps.todo',
    iconUrl: todoIconUrl,
  },
  pomodoro: {
    id: 'pomodoro',
    titleKey: 'builtinApps.pomodoro',
    iconUrl: pomodoroIconUrl,
  },
  timer: {
    id: 'timer',
    titleKey: 'builtinApps.timer',
    iconUrl: timerIconUrl,
  },
  countdown: {
    id: 'countdown',
    titleKey: 'builtinApps.countdown',
    iconUrl: countdownIconUrl,
  },
} as const

export function builtInAppUrl(id: BuiltInAppId): string {
  return `${BUILT_IN_APP_URL_PREFIX}${id}`
}

export function getBuiltInAppId(url: string): BuiltInAppId | null {
  if (!url.startsWith(BUILT_IN_APP_URL_PREFIX)) return null
  const id = url.slice(BUILT_IN_APP_URL_PREFIX.length)
  return isBuiltInAppId(id) ? id : null
}

export function resolveBuiltInAppId(value: { appId?: unknown; url: string }): BuiltInAppId | null {
  if (isBuiltInAppId(value.appId)) return value.appId
  return getBuiltInAppId(value.url)
}
