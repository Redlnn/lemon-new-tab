// @ts-check
;(function () {
  const dynamicColors = {
    meadow: { day: '#a3bf70', night: '#172321' },
    beach: { day: '#008fb9', night: '#101d31' },
    map: { day: '#efdcae', night: '#202a3b' },
    ocean: { day: '#315fb2', night: '#0c1930' },
  }
  /** @type {(keyof typeof dynamicColors)[]} */
  const dynamicKeys = ['meadow', 'beach', 'ocean', 'map']
  const initialScene = dynamicKeys[Math.floor(Math.random() * dynamicKeys.length)] || 'meadow'
  Reflect.set(window, '__LEMON_INITIAL_DYNAMIC_SCENE__', initialScene)

  let mode
  try {
    mode = localStorage.getItem('vueuse-color-scheme')
  } catch {
    // 存储不可用时仍按系统主题显示。
  }
  const isDark =
    mode === 'dark' ||
    (mode !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  const root = document.documentElement
  const theme = isDark ? 'dark' : 'light'
  const fallbackBg = isDark ? '#0a0a0a' : '#f2f3f5'
  const currentScript = document.currentScript
  const defaultDynamicRandom =
    currentScript instanceof HTMLScriptElement && currentScript.dataset.defaultDynamicRandom === '1'

  /**
   * @param {string} baseColor
   * @param {string} overlayColor
   */
  function compositeHex(baseColor, overlayColor) {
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
      const data = ctx.getImageData(0, 0, 1, 1).data
      const hex = (/** @type {number} */ n) => n.toString(16).padStart(2, '0')
      return '#' + hex(data[0] ?? 0) + hex(data[1] ?? 0) + hex(data[2] ?? 0)
    } catch {
      return baseColor
    }
  }

  let themeColor = fallbackBg
  try {
    const rawHint = localStorage.getItem('lemon-theme-hint')
    if (rawHint) {
      const hint = JSON.parse(rawHint)
      if (hint && hint.mode === 'dynamic-random') {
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
  // 在样式解析前确定画布颜色与状态栏色，避免首帧闪白或与壁纸断层。
  root.style.colorScheme = theme
  root.style.backgroundColor = themeColor
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', themeColor)
})()
