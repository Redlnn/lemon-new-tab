import dayjs from 'dayjs/esm'
import localizedFormat from 'dayjs/esm/plugin/localizedFormat'
import i18next from 'i18next'

import { getLang } from '@/shared/i18n'

export { formatLunarDate } from './lunar'

const dayjsLocales = import.meta.glob('/node_modules/dayjs/esm/locale/{zh*,ja,tr}.js', {
  eager: false,
}) as Record<string, () => Promise<{ default: ILocale }>>

dayjs.extend(localizedFormat)

let languageVersion = 0
export const dayjsLanguage = ref('')

const changeLanguage = async (lng: string) => {
  const version = ++languageVersion
  const normalized = lng.toLowerCase().replaceAll('_', '-')
  const candidates = [normalized, normalized.split('-')[0]]
  let loader: (() => Promise<{ default: ILocale }>) | undefined
  for (const name of candidates) {
    loader = dayjsLocales[`/node_modules/dayjs/esm/locale/${name}.js`]
    if (loader) break
  }
  if (!loader && normalized.startsWith('zh')) {
    loader = dayjsLocales['/node_modules/dayjs/esm/locale/zh-cn.js']
  }
  let mod: { default: ILocale } | undefined
  if (loader) {
    try {
      mod = await loader()
    } catch (error) {
      console.warn('[clock] Failed to load date language, falling back to en:', error)
    }
  }
  if (version !== languageVersion) return
  const localeData = mod?.default
  if (localeData?.name) {
    dayjs.locale(localeData.name, localeData, true)
    dayjs.locale(localeData.name)
  } else {
    dayjs.locale('en')
  }
  dayjsLanguage.value = lng
}

const onLanguageChanged = (lng: string) => {
  void changeLanguage(lng).catch((error) => {
    console.error('[clock] Failed to load date language:', error)
  })
}

export const syncDayjsLanguage = async () => {
  const lang = getLang()
  if (dayjsLanguage.value === lang) return
  await changeLanguage(lang)
}

export const initDayjs = async (initialLang?: string) => {
  const lang = initialLang || getLang()
  await changeLanguage(lang)

  // 当语言切换时，同步 dayjs 语言
  i18next.off('languageChanged', onLanguageChanged)
  i18next.on('languageChanged', onLanguageChanged)
}
