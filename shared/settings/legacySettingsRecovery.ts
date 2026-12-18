import { reloadAppInstances } from '@platform/runtime'
import { clearLocalAppStorage, getLocalValues } from '@platform/storage'

export async function downloadLegacySettingsBackup() {
  const { downloadJSON } = await import('@/shared/download')

  const backupData = await getLocalValues([
    'settings',
    'quickLinks',
    'bookmark',
    'customSearchEngine',
  ])

  downloadJSON(backupData, `lemon-new-tab-backup-${new Date().toISOString()}.json`)
}

/** 清除应用持久化数据；扩展侧默认保留历史云端数据，避免用户未选择时一并删除。 */
export async function clearExtensionData({ includeSync = false }: { includeSync?: boolean } = {}) {
  await clearLocalAppStorage({ includeLegacySync: includeSync })
}

/** 重载所有已打开的同类页面；单个页面失败不会阻断其他页面。 */
export function reloadNewtabTabs(): Promise<boolean> {
  return reloadAppInstances()
}
