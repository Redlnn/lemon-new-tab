import type { Component } from 'vue'

import type { WidgetId } from '@/shared/widgets'

export const WIDGET_CARD_COMPONENTS: Record<WidgetId, Component> = {
  todo: defineAsyncComponent(() => import('./TodoWidgetCard.vue')),
  pomodoro: defineAsyncComponent(() => import('./PomodoroWidgetCard.vue')),
  timer: defineAsyncComponent(() => import('./TimerWidgetCard.vue')),
  countdown: defineAsyncComponent(() => import('./CountdownWidgetCard.vue')),
}
