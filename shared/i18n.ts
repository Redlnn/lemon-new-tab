import type { App } from 'vue'

import { getAppName, getDefaultUiLanguage } from '@platform/runtime'
import i18next, { type BackendModule } from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import I18NextVue from 'i18next-vue'

import {
  getUiPreferences,
  patchUiPreferences,
  type UiPreferencesV1,
  uiPreferencesStorage,
} from './uiPreferences'

export const getLang = () => i18next.language || getDefaultUiLanguage()
export const isChinese = ref(false)
try {
  isChinese.value = getLang().startsWith('zh')
} catch {
  // 允许模块在无语言运行时先加载，后续 initI18n 会刷新状态。
}
let stopUiPreferencesWatch: (() => void) | null = null

function isHKorMO() {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions()
  if (timeZone === 'Asia/Hong_Kong' || timeZone === 'Asia/Macau') {
    return true
  }
  return false
}

function changeDocument() {
  document.documentElement.lang = i18next.language
  document.title = __LEMON_IS_WEB__ ? getAppName() : i18next.t('newtab:title')
}

const languageDetector = new LanguageDetector(null, {
  order: ['localStorage', 'navigator'],
  lookupLocalStorage: 'lemon-i18next-lng',
  caches: ['localStorage'],
})

const resources = __LEMON_IS_WEB__
  ? import.meta.glob<Record<string, unknown>>(
      [
        '/locales/*/newtab.json',
        '/locales/*/settings.json',
        '/locales/*/faq.json',
        '/locales/*/web.json',
      ],
      { import: 'default' },
    )
  : import.meta.glob<Record<string, unknown>>(
      [
        '/locales/*/newtab.json',
        '/locales/*/settings.json',
        '/locales/*/faq.json',
        '/locales/*/ext.json',
        '/locales/*/webdav.json',
        '/locales/*/popup.json',
      ],
      { import: 'default' },
    )

let onResourceLoad: (() => () => void) | null = null

export function setI18nResourceLoadTracker(tracker: (() => () => void) | null) {
  onResourceLoad = tracker
}

// 交给 i18next 等待当前语言及回退资源，语言切换完成前不发布新语言。
const resourceBackend: BackendModule = {
  type: 'backend',
  callbackApi: false,
  init() {},
  read(language, namespace) {
    const load = resources[`/locales/${language}/${namespace}.json`]
    if (!load) return Promise.resolve({})
    const end = onResourceLoad?.()
    return end ? load().finally(end) : load()
  },
}

export async function ensureI18nNamespaces(namespaces: string | readonly string[]): Promise<void> {
  const list = typeof namespaces === 'string' ? [namespaces] : [...namespaces]
  const missing = list.filter((ns) => !i18next.hasLoadedNamespace(ns))
  if (missing.length === 0) return
  await i18next.loadNamespaces(missing)
}

export function resolveInitialLanguageHint(initialPreferences?: UiPreferencesV1): string {
  let lng = initialPreferences?.language
  if (!lng && typeof localStorage !== 'undefined') {
    try {
      lng = localStorage.getItem('lemon-i18next-lng') ?? undefined
    } catch {
      // 忽略存储读取失败。
    }
  }
  if (!lng && typeof navigator !== 'undefined') {
    lng = navigator.language
  }
  if (!lng) lng = getDefaultUiLanguage()
  if (lng === 'zh-TW' && isHKorMO()) return 'zh-HK'
  return lng
}

export async function initI18n(
  initialPreferences?: UiPreferencesV1,
  namespaces?: readonly string[],
) {
  const uiPreferences = initialPreferences ?? (await getUiPreferences())
  // 检测用户语言
  // 参考: https://github.com/i18next/i18next-browser-languageDetector
  await i18next
    .use(languageDetector)
    .use(resourceBackend)
    .init({
      lng: uiPreferences.language,
      fallbackLng: {
        'zh-HK': ['zh-TW', 'en'],
        'zh-MO': ['zh-HK', 'zh-TW', 'en'],
        zh: ['zh-CN'],
        'ja-JP': ['ja'],
        tr: ['tr-TR'],
        default: ['en'],
      },
      load: 'currentOnly',
      nonExplicitSupportedLngs: true,
      ns: namespaces ? [...namespaces] : __LEMON_IS_WEB__ ? ['newtab', 'web'] : ['newtab', 'ext'],
      defaultNS: 'newtab',
      debug: import.meta.env.DEV,
      interpolation: {
        escapeValue: false,
      },
    })

  // Windows 不能正确区分 zh-HK 和 zh-TW，把所有繁体中文都当作 zh-TW
  if (i18next.language === 'zh-TW' && isHKorMO()) {
    await i18next.changeLanguage('zh-HK')
  }

  changeDocument()
  isChinese.value = i18next.language.startsWith('zh')
  if (uiPreferences.language !== i18next.language) {
    await patchUiPreferences({ language: i18next.language })
  }

  i18next.off('languageChanged') // 避免重复绑定事件
  i18next.on('languageChanged', (lng: string) => {
    // 同步 UI：当语言变化时，更新 <html lang> 与标题
    changeDocument()
    isChinese.value = lng.startsWith('zh')
    void patchUiPreferences({ language: lng })
  })

  stopUiPreferencesWatch?.()
  stopUiPreferencesWatch = uiPreferencesStorage.watch((next) => {
    if (next?.language && next.language !== i18next.language) {
      void i18next.changeLanguage(next.language)
    }
  })
}

export function i18n<T extends App>(app: T) {
  app.use(I18NextVue, { i18next })
  return app
}
