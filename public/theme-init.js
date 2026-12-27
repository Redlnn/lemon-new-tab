// @ts-check
;(function () {
  const dynamicColors = {
    meadow: { day: '#a3bf70', night: '#172321' },
    beach: { day: '#008fb9', night: '#101d31' },
    map: { day: '#efdcae', night: '#202a3b' },
    ocean: { day: '#315fb2', night: '#0c1930' },
    cosmos: { day: '#060c1c', night: '#060c1c' },
    rain: { day: '#798e96', night: '#0f1926' },
    aura: { day: '#eef1f6', night: '#101420' },
  }
  /** @type {(keyof typeof dynamicColors)[]} */
  const allDynamicKeys = ['meadow', 'beach', 'ocean', 'map', 'cosmos', 'rain', 'aura']
  /** @type {(keyof typeof dynamicColors)[]} */
  const illustratedDynamicKeys = ['meadow', 'beach', 'ocean', 'map']
  /** @type {(keyof typeof dynamicColors)[]} */
  const ambientDynamicKeys = ['cosmos', 'rain', 'aura']
  let hint = null
  try {
    const rawHint = localStorage.getItem('lemon-theme-hint')
    if (rawHint) hint = JSON.parse(rawHint)
  } catch {
    // 忽略存储读取失败。
  }
  const scopeKey =
    hint && hint.mode === 'dynamic-random' && typeof hint.randomScope === 'string'
      ? hint.randomScope
      : 'all'
  const dynamicKeys =
    scopeKey === 'illustrated'
      ? illustratedDynamicKeys
      : scopeKey === 'ambient'
        ? ambientDynamicKeys
        : allDynamicKeys
  const initialScene = dynamicKeys[Math.floor(Math.random() * dynamicKeys.length)] || 'meadow'
  Reflect.set(window, '__LEMON_INITIAL_DYNAMIC_SCENE__', initialScene)

  const { currentScript } = document
  const defaultDynamicRandom =
    currentScript instanceof HTMLScriptElement && currentScript.dataset.defaultDynamicRandom === '1'

  let mode
  try {
    mode = localStorage.getItem('lemon-color-scheme')
    // 扩展版升级首帧兼容读取历史默认键；网页版仅读取专属键，不读取同源其他应用的数据。
    if (!mode && !defaultDynamicRandom) {
      mode = localStorage.getItem('vueuse-color-scheme')
    }
  } catch {
    // 存储不可用时仍按系统主题显示。
  }
  const isDark =
    mode === 'dark' ||
    (mode !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  const root = document.documentElement
  const theme = isDark ? 'dark' : 'light'
  const fallbackBg = isDark ? '#0a0a0a' : '#f2f3f5'

  /**
   * @param {string} baseColor
   * @param {string} overlayColor
   */
  const compositeHex = (baseColor, overlayColor) => {
    if (!overlayColor) return baseColor
    try {
      const canvas = document.createElement('canvas')
      canvas.width = 1
      canvas.height = 1
      const ctx = canvas.getContext('2d')
      if (!ctx) return baseColor
      ctx.fillStyle = baseColor
      ctx.fillRect(0, 0, 1, 1)
      ctx.fillStyle = overlayColor
      ctx.fillRect(0, 0, 1, 1)
      const { data } = ctx.getImageData(0, 0, 1, 1)
      const hex = (/** @type {number} */ n) => n.toString(16).padStart(2, '0')
      return '#' + hex(data[0] ?? 0) + hex(data[1] ?? 0) + hex(data[2] ?? 0)
    } catch {
      return baseColor
    }
  }

  let themeColor = fallbackBg
  let primaryColor = '#f5b800'
  try {
    const cachedPrimary = localStorage.getItem('lemon-primary-color:' + theme)
    if (cachedPrimary && /^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(cachedPrimary)) {
      primaryColor = cachedPrimary
    }
  } catch {
    // 忽略存储读取失败。
  }
  try {
    if (hint) {
      if (hint.mode === 'dynamic-random') {
        const hour = new Date().getHours()
        const isNightNow = hour >= 19 || hour < 7
        const dynamicNight = Boolean(
          hint.autoNightTheme && (hint.nightByTime ? isNightNow : isDark),
        )
        const palette = dynamicColors[initialScene]
        const mask = isDark ? hint.maskNight : hint.maskLight
        themeColor = compositeHex(dynamicNight ? palette.night : palette.day, mask || '')
      }
    } else {
      const cached = localStorage.getItem('lemon-theme-color:' + theme)
      if (cached && /^#[0-9a-f]{6}$/i.test(cached)) {
        themeColor = cached
      } else if (defaultDynamicRandom) {
        const palette = dynamicColors[initialScene]
        themeColor = isDark ? palette.night : palette.day
      }
    }
  } catch {
    // 忽略存储读取失败。
  }

  root.classList.add(theme)
  // 在样式解析前确定画布颜色、主色与状态栏色，避免首帧闪白或被 Element Plus 默认蓝色主色短暂覆盖。
  root.style.colorScheme = theme
  root.style.backgroundColor = themeColor
  root.style.setProperty('--el-color-primary', primaryColor)
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', themeColor)
})()
