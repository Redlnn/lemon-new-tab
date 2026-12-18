import i18next from 'i18next'

import { openUrlInIncognito } from '@platform/runtime'

import { platformCapabilities } from '@/shared/platform/capabilities'

export async function openUrlInIncognitoWindow(url: string): Promise<void> {
  if (__LEMON_IS_WEB__ || !platformCapabilities.openInIncognito) return
  const result = await openUrlInIncognito(url)
  if (result === 'permission-denied') {
    await ElMessageBox.alert(
      i18next.t('settings:common.incognitoPermission.message'),
      i18next.t('settings:common.incognitoPermission.title'),
      { type: 'warning' },
    )
  }
}
