export const BUILT_IN_APP_IDS = ['note', 'todo', 'pomodoro'] as const

export type BuiltInAppId = (typeof BUILT_IN_APP_IDS)[number]

export type WidgetBuiltInAppId = Exclude<BuiltInAppId, 'note'>

export function isBuiltInAppId(value: unknown): value is BuiltInAppId {
  return value === 'note' || value === 'todo' || value === 'pomodoro'
}

export function isWidgetBuiltInAppId(value: unknown): value is WidgetBuiltInAppId {
  return value === 'todo' || value === 'pomodoro'
}
