import i18next from 'i18next'

import { openUrlInIncognito } from '@platform/runtime'

import { CAP_OPEN_IN_INCOGNITO } from '@/shared/platform/capabilities'

import { alertMessageBox } from './feedback'

export async function openUrlInIncognitoWindow(url: string): Promise<void> {
  if (!CAP_OPEN_IN_INCOGNITO) return
  const result = await openUrlInIncognito(url)
  if (result === 'permission-denied') {
    await alertMessageBox(
      i18next.t('settings:common.incognitoPermission.message'),
      i18next.t('settings:common.incognitoPermission.title'),
      { type: 'warning' },
    )
  }
}
