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
  await initI18n()

  const { compatible: isCompatible, hasSettings } = await inspectSettings()
  const app = createVaporApp(App, { hasInvalidSettings: !isCompatible })
  app.use(createPinia())
  i18n(app)

  if (!isCompatible) {
    await ensureI18nNamespaces('settings')
    app.mount('#app')
    return
  }

  const settings = useSettingsStore()
  await settings.init(hasSettings)
  setFaviconCacheEnabled(settings.faviconCacheEnabled)

  changeTheme(settings.theme.primaryColor)
  toggleDocumentClass('colorful', settings.theme.colorfulMode)

  if (settings.theme.monetColor) {
    const monetColors = await getMonetColors()
    if (monetColors) {
      applyStoredMonetColors(monetColors)
      toggleDocumentClass('monet', true)
    }
  }

  app.mount('#app')
}
