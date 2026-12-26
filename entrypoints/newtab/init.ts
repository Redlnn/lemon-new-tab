import {
  installWebChunkErrorRecovery,
  isStaleChunkError,
  recoverFromStaleChunk,
} from './shared/webChunkRecovery'

if (__LEMON_IS_WEB__) {
  installWebChunkErrorRecovery()
}

function abortBootProgress() {
  if (!__LEMON_IS_WEB__ || typeof window === 'undefined') return
  const boot = (window as Window & { __LEMON_BOOT_PROGRESS__?: { abort?: () => void } })
    .__LEMON_BOOT_PROGRESS__
  boot?.abort?.()
}

function renderStartupError(error: unknown) {
  abortBootProgress()
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  const fallback = document.getElementById('startup-fallback')
  const detail = fallback?.querySelector('pre')
  if (detail)
    detail.textContent = `Lemon New Tab startup failed.\n${message}\nSee console for details.`
  fallback?.removeAttribute('hidden')
}

async function bootstrapNewtab() {
  // 提前并行预加载主入口与日期模块（仅加载和编译，不提前执行），避免等存储就绪后再串行拉取大 chunk。
  const mainModuleTask = import('./main')
  const dayjsModuleTask = import('./shared/dayjs')
  const syncStartupTask = import('@platform/sync').then(({ prepareStartupSync }) =>
    prepareStartupSync(),
  )
  // 模块加载与本地恢复并行；读取偏好及检查设置前，先等恢复提交完成。
  const [
    { initI18n, resolveInitialLanguageHint },
    { inspectSettings, runInvalidSettingsRecovery },
    { initColorModePreference },
  ] = await Promise.all([
    import('@/shared/i18n'),
    import('@/shared/settings/bootstrap'),
    import('./shared/colorMode'),
    syncStartupTask,
  ])
  const startup = await inspectSettings()
  const i18nReady = initI18n(startup.uiPreferences)
  const colorModeReady = initColorModePreference(startup.uiPreferences)

  if (!startup.compatible) {
    abortBootProgress()
    void mainModuleTask.catch(() => {})
    await Promise.all([i18nReady, colorModeReady])
    await runInvalidSettingsRecovery()
    return
  }

  const initialLangHint = resolveInitialLanguageHint(startup.uiPreferences)
  // dayjs 语言包与 i18n 并行加载，避免冷启多出一轮串行网络往返。
  const dayjsReady = dayjsModuleTask.then(({ initDayjs }) => initDayjs(initialLangHint))
  await Promise.all([i18nReady, dayjsReady, colorModeReady])
  // 若 i18next 最终解析出的语言与初始猜测不同，后台同步一次 dayjs 语言。
  void dayjsModuleTask.then(({ syncDayjsLanguage }) => syncDayjsLanguage())

  const { main } = await mainModuleTask
  await main({
    hasSettings: startup.hasSettings,
    preloadedSettings: startup.preloadedSettings,
    preloadedMonetColors: startup.monetColors,
  })
}

void (async () => {
  document.getElementById('startup-fallback')?.setAttribute('hidden', '')
  try {
    await bootstrapNewtab()
  } catch (error) {
    if (__LEMON_IS_WEB__ && isStaleChunkError(error) && (await recoverFromStaleChunk())) {
      return
    }
    console.error('[newtab] startup failed', error)
    renderStartupError(error)
  }
})()
