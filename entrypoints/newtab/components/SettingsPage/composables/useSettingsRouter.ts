import { isSettingsPageDisabled, type SettingsRoute } from './SettingsAsyncViews'

interface RouteState {
  current: SettingsRoute
  history: SettingsRoute[]
  isForward: boolean // 追踪导航方向以进行动画处理
}

const state = ref<RouteState>({
  // 默认空视图以避免影响初始加载性能和壁纸进入动画
  current: 'menu',
  history: [],
  isForward: true,
})

export function useSettingsRouter() {
  const currentRoute = computed(() => state.value.current)
  const canGoBack = computed(() => state.value.history.length > 0)
  const isAtMenu = computed(() => state.value.current === 'menu')
  const isForward = computed(() => state.value.isForward)

  const push = (route: SettingsRoute) => {
    if (isSettingsPageDisabled(route)) return
    if (state.value.current !== route) {
      state.value.history.push(state.value.current)
      state.value.current = route
      state.value.isForward = true // 向前导航
    }
  }

  const back = () => {
    const previous = state.value.history.pop()
    if (previous) {
      state.value.isForward = false // 向后导航
      state.value.current = previous
    }
  }

  const reset = (initialRoute: SettingsRoute = 'theme') => {
    state.value.current = isSettingsPageDisabled(initialRoute) ? 'theme' : initialRoute
    state.value.history = []
  }

  const pruneMenuHistory = () => {
    state.value.history = state.value.history.filter((route) => route !== 'menu')
  }

  return {
    currentRoute,
    canGoBack,
    isAtMenu,
    isForward,
    push,
    back,
    reset,
    pruneMenuHistory,
  }
}
