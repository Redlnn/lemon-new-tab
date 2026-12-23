import i18next from 'i18next'

import { ensureWebOnlyStyles } from '@platform/runtime'

import { IS_WEB, isFeatureAvailable, type PlatformFeatureKey } from '@/shared/platform/capabilities'

import { showMessage } from './feedback'

export { ensureWebOnlyStyles }
export const OFFICIAL_WEBSITE_URL = 'https://lemon.redlnn.top'
export const EXTENSION_LINK_TOKEN = '__LEMON_EXTENSION_LINK__'

export function renderExtensionPromoInline(
  template: string,
  linkText: string,
  linkClass: string,
) {
  const [prefix = '', suffix = ''] = template.split(EXTENSION_LINK_TOKEN)
  return [
    prefix,
    h(
      'a',
      {
        href: OFFICIAL_WEBSITE_URL,
        target: '_blank',
        rel: 'noopener noreferrer',
        class: linkClass,
      },
      linkText,
    ),
    suffix,
  ]
}

function renderFeatureUnavailableMessage() {
  const template = i18next.t('web:common.unavailable.useExtension', {
    extension: EXTENSION_LINK_TOKEN,
  })
  const linkText = i18next.t('web:common.unavailable.extensionLink')
  return h('span', renderExtensionPromoInline(template, linkText, 'feature-unavailable-toast-link'))
}

export function notifyFeatureUnavailable(feature: PlatformFeatureKey): void {
  if (!IS_WEB || isFeatureAvailable(feature)) return
  void ensureWebOnlyStyles().finally(() => {
    void showMessage.info({
      message: renderFeatureUnavailableMessage,
      grouping: true,
    })
  })
}
