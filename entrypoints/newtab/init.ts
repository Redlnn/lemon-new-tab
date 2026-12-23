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
  const [{ initI18n }, { shouldStartApp }, { initColorModePreference }, { getUiPreferences }] =
    await Promise.all([
      import('@/shared/i18n'),
      import('@/shared/settings/bootstrap'),
      import('./shared/colorMode'),
      import('@/shared/uiPreferences'),
      syncStartupTask,
    ])
  const preferences = getUiPreferences()
  const i18nReady = preferences.then(initI18n)
  const dayjsReady = Promise.all([i18nReady, dayjsModuleTask]).then(([, { initDayjs }]) =>
    initDayjs(),
  )
  const [, startup] = await Promise.all([
    dayjsReady,
    shouldStartApp(),
    preferences.then(initColorModePreference),
  ])
  if (!startup.canStart) {
    abortBootProgress()
    void mainModuleTask.catch(() => {})
    return
  }

  const { main } = await mainModuleTask
  await main(startup.hasSettings)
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
