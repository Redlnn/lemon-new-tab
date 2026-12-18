import i18next from 'i18next'

import { isFeatureAvailable, type PlatformFeatureKey } from '@/shared/platform/capabilities'

const OFFICIAL_WEBSITE_URL = 'https://lemon.redlnn.top'
const EXTENSION_TOKEN = '__LEMON_EXTENSION_LINK__'

function renderFeatureUnavailableMessage() {
  const template = i18next.t('settings:common.unavailable.useExtension', {
    extension: EXTENSION_TOKEN,
  })
  const linkText = i18next.t('settings:common.unavailable.extensionLink')
  const [prefix = '', suffix = ''] = template.split(EXTENSION_TOKEN)

  return h('span', [
    prefix,
    h(
      'a',
      {
        href: OFFICIAL_WEBSITE_URL,
        target: '_blank',
        rel: 'noopener noreferrer',
        class: 'feature-unavailable-toast-link',
      },
      linkText,
    ),
    suffix,
  ])
}

export function notifyFeatureUnavailable(feature: PlatformFeatureKey): void {
  if (!__LEMON_IS_WEB__ || isFeatureAvailable(feature)) return
  ElMessage.info({
    message: renderFeatureUnavailableMessage,
    grouping: true,
  })
}
