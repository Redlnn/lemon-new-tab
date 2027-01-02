import './styles/index.scss'
import { usePreferredDark } from '@vueuse/core'
import { createPinia } from 'pinia'
import { createVaporApp } from 'vue'

import { ensureI18nNamespaces, i18n, initI18n } from '@/shared/i18n'
import { setFaviconCacheEnabled } from '@/shared/media'
import { inspectSettings, useSettingsStore } from '@/shared/settings'
import {
  applyStoredMonetColors,
  changeTheme,
  getMonetColors,
  toggleDocumentClass,
} from '@/shared/theme'

import App from './App.vue'

watch(
  usePreferredDark(),
  (dark) => {
    toggleDocumentClass('dark', dark)
    toggleDocumentClass('light', !dark)
  },
  { immediate: true },
)

export async function bootstrapPopup() {
  const {
    compatible: isCompatible,
    hasSettings,
    preloadedSettings,
    uiPreferences,
    monetColors,
  } = await inspectSettings()
  await initI18n(uiPreferences, ['newtab', 'ext', 'popup'])
  const app = createVaporApp(App, { hasInvalidSettings: !isCompatible })
  app.use(createPinia())
  i18n(app)

  if (!isCompatible) {
    await ensureI18nNamespaces('settings')
    app.mount('#app')
    return
  }

  const settings = useSettingsStore()
  await settings.init(hasSettings, preloadedSettings)
  setFaviconCacheEnabled(settings.faviconCacheEnabled)

  changeTheme(settings.theme.primaryColor)

  let monetApplied = false
  if (settings.theme.monetColor) {
    const resolvedColors = monetColors ?? (await getMonetColors())
    if (resolvedColors) {
      applyStoredMonetColors(resolvedColors)
      toggleDocumentClass('monet', true)
      monetApplied = true
    }
  }
  toggleDocumentClass('colorful', settings.theme.colorfulMode && !monetApplied)

  app.mount('#app')
}
