import './styles/index.scss'
import { createPinia } from 'pinia'

import { warmBookmarkCache } from '@platform/features'

import { version } from '@/package.json'

import { BgType, isDynamicBgType } from '@/shared/enums'
import { ensureI18nNamespaces, i18n, setI18nResourceLoadTracker } from '@/shared/i18n'
import { hydrateFaviconCache, setFaviconCacheEnabled } from '@/shared/media'
import { CAP_BOOKMARKS, CAP_REMOTE_FAVICONS, IS_WEB } from '@/shared/platform/capabilities'
import { type CURRENT_CONFIG_SCHEMA, useSettingsStore } from '@/shared/settings'
import {
  applyStoredMonetColors,
  cacheBootPrimaryColors,
  getMonetColors,
  type MonetColors,
} from '@/shared/theme'

import {
  adoptBootProgress,
  beginAsyncProgress,
  completeBootProgress,
  installWebChunkErrorRecovery,
} from '@newtab/shared/asyncProgress'
import { useCustomSearchEngineStore } from '@newtab/shared/customSearchEngine'
import { bingWallpaperURLGetter, useLocalWallpaperStore } from '@newtab/shared/wallpaper'
import { useDynamicSelection } from '@newtab/shared/wallpaper/dynamic/selection'

import App from './App.vue'
import { setupAutoSaveSettings } from './shared/autoSaveSettings'
import { runAfterFirstPaint } from './shared/schedule'
import { changeTheme } from './shared/theme'

function registerWebServiceWorker() {
  if (typeof window === 'undefined' || !window.isSecureContext || !('serviceWorker' in navigator)) {
    return
  }
  const rawBase = import.meta.env.BASE_URL || './'
  const isAbsoluteBase = rawBase.startsWith('/')
  const normalizedBase = isAbsoluteBase ? (rawBase.endsWith('/') ? rawBase : `${rawBase}/`) : null
  const swUrl = normalizedBase ? `${normalizedBase}sw.js` : './sw.js'
  const swOptions: RegistrationOptions = normalizedBase
    ? { scope: normalizedBase, updateViaCache: 'none' }
    : { updateViaCache: 'none' }

  const register = () => {
    void navigator.serviceWorker.register(swUrl, swOptions).catch((error) => {
      console.warn('[web-sw] Registration failed:', error)
    })
  }
  if (document.readyState === 'complete') {
    register()
  } else {
    window.addEventListener('load', register, { once: true })
  }
}

export interface NewtabStartupContext {
  hasSettings: boolean
  preloadedSettings?: CURRENT_CONFIG_SCHEMA
  preloadedMonetColors?: MonetColors | null
}

export const main = async ({
  hasSettings,
  preloadedSettings,
  preloadedMonetColors,
}: NewtabStartupContext) => {
  try {
    if (IS_WEB) {
      installWebChunkErrorRecovery()
      adoptBootProgress()
      setI18nResourceLoadTracker(beginAsyncProgress)
    }

    const banner = `\n%c Lemon New Tab %c ${version}%c\n\n`

    console.log(
      banner,
      'padding: 2px 6px; border-radius: 4px 0 0 4px; color: #fff; background: #ff9d00; font-weight: bold;',
      'padding: 2px 6px; border-radius: 0 4px 4px 0; color: #fff; background: #ffbf00; font-weight: bold;',
      '',
    )

    const app = createApp(App)
    const pinia = createPinia()

    i18n(app)
    app.use(pinia)

    // 必须先加载设置：组件渲染依赖设置（主题、v-if 控制等）
    await useSettingsStore().init(hasSettings, preloadedSettings)
    const settings = useSettingsStore()

    // 缓存预热不阻塞应用外壳；图标消费者会复用同一个预热任务。
    if (CAP_REMOTE_FAVICONS) {
      const effectiveFaviconCache = () => settings.faviconCacheEnabled
      void hydrateFaviconCache(effectiveFaviconCache())
      watch(effectiveFaviconCache, setFaviconCacheEnabled, { immediate: true })
    }

    changeTheme(settings.theme.primaryColor)

    // 如果开启了莫奈模式，先应用之前存储的莫奈配色并启用 html.monet，避免加载壁纸期间的视觉跳变
    let appliedStoredMonet = false
    if (settings.theme.monetColor) {
      const storedColors =
        preloadedMonetColors !== undefined ? preloadedMonetColors : await getMonetColors()
      if (storedColors) {
        applyStoredMonetColors(storedColors)
        document.documentElement.classList.add('monet')
        appliedStoredMonet = Boolean(
          storedColors.cssLight['--el-color-primary'] && storedColors.cssDark['--el-color-primary'],
        )
      }
    }
    if (!appliedStoredMonet) {
      cacheBootPrimaryColors(settings.theme.primaryColor)
    }

    // 正式样式与主题变量均已就绪，释放首帧画布与主色保护，交由正式样式表接管。
    document.documentElement.style.removeProperty('--el-color-primary')
    document.documentElement.style.removeProperty('background-color')
    document.documentElement.style.removeProperty('color-scheme')

    setupAutoSaveSettings(settings)

    // 与首屏挂载并行预热当前实际生效壁纸的资源或存储读取，减少首帧出图等待。
    const activeBgType = useDynamicSelection().current.value
    if (isDynamicBgType(activeBgType)) {
      // 动态壁纸各自是独立分包，只预热当前选中的那一份，其余保持按需加载。
      const dynamicWallpaperLoaders: Partial<Record<BgType, () => Promise<unknown>>> = {
        [BgType.Meadow]: () => import('./components/MeadowBackground.vue'),
        [BgType.Beach]: () => import('./components/BeachBackground.vue'),
        [BgType.Ocean]: () => import('./components/OceanBackground.vue'),
        [BgType.Map]: () => import('./components/MapBackground.vue'),
        [BgType.Cosmos]: () => import('./components/CosmosBackground.vue'),
        [BgType.Rain]: () => import('./components/RainBackground.vue'),
        [BgType.Aura]: () => import('./components/AuraBackground.vue'),
      }
      void dynamicWallpaperLoaders[activeBgType]?.().catch((error) => {
        console.error('[newtab] Failed to preload dynamic wallpaper:', error)
      })
    } else if (activeBgType === BgType.Local) {
      void useLocalWallpaperStore()
        .init()
        .catch((error) => {
          console.error('[newtab] Failed to preload local wallpaper library:', error)
        })
    } else if (activeBgType === BgType.Bing) {
      void bingWallpaperURLGetter.init().catch((error) => {
        console.error('[newtab] Failed to preload Bing wallpaper:', error)
      })
    }

    // 搜索引擎与首屏挂载并行；快捷链接由 App 在相关组件创建前统一初始化。
    const dataStoresInit = useCustomSearchEngineStore().init()

    app.mount('body')

    // settings 命名空间在首帧后静默预热，不阻塞首屏渲染。
    runAfterFirstPaint(() => {
      void ensureI18nNamespaces('settings').catch(() => {})
    })

    // 在应用挂载后预热，避免把书签读取放到首屏关键路径。
    if (CAP_BOOKMARKS) {
      void warmBookmarkCache()
    }

    // 网页生产环境挂载后注册 Service Worker 以支持离线启动。
    if (IS_WEB && import.meta.env.PROD) {
      registerWebServiceWorker()
    }

    void dataStoresInit.catch((error) => {
      console.error('[newtab] Failed to initialize data stores:', error)
    })
  } finally {
    completeBootProgress()
  }
}
