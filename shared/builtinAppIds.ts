export const WIDGET_BUILT_IN_APP_IDS = ['todo', 'pomodoro', 'timer', 'countdown'] as const

export const BUILT_IN_APP_IDS = ['note', ...WIDGET_BUILT_IN_APP_IDS] as const

export type BuiltInAppId = (typeof BUILT_IN_APP_IDS)[number]

export type WidgetBuiltInAppId = (typeof WIDGET_BUILT_IN_APP_IDS)[number]

const BUILT_IN_APP_ID_SET = new Set<string>(BUILT_IN_APP_IDS)
const WIDGET_BUILT_IN_APP_ID_SET = new Set<string>(WIDGET_BUILT_IN_APP_IDS)

export function isBuiltInAppId(value: unknown): value is BuiltInAppId {
  return typeof value === 'string' && BUILT_IN_APP_ID_SET.has(value)
}

export function isWidgetBuiltInAppId(value: unknown): value is WidgetBuiltInAppId {
  return typeof value === 'string' && WIDGET_BUILT_IN_APP_ID_SET.has(value)
}

export function normalizeBuiltInAppOrder(order: readonly string[]): BuiltInAppId[] {
  const seen = new Set<string>()
  return [...order, ...BUILT_IN_APP_IDS].filter((id): id is BuiltInAppId => {
    if (!isBuiltInAppId(id) || seen.has(id)) return false
    seen.add(id)
    return true
  })
}
