import type { UploadProps, UploadRequestOptions } from 'element-plus'
import { useTranslation } from 'i18next-vue'

import { ensureI18nNamespaces } from '@/shared/i18n'
import { blobToDataURL, isImageFile } from '@/shared/media'

import { formatBytes } from '@newtab/shared/utils'

const WARN_SIZE_KB = 1024

export function useFaviconUpload() {
  const { t } = useTranslation()

  const beforeFaviconUpload: UploadProps['beforeUpload'] = async (rawFile) => {
    if (!isImageFile(rawFile, ['image/x-icon', 'image/svg+xml'])) {
      await ensureI18nNamespaces('settings')
      ElMessage.error(t('settings:background.warning.fileIsNotImage'))
      return false
    }
    if (rawFile.size / 1024 > WARN_SIZE_KB) {
      try {
        await ElMessageBox.confirm(
          t('common.tooLargeImageConfirm', { size: formatBytes(rawFile.size) }),
          t('common.warning'),
          { type: 'warning' },
        )
      } catch {
        return false
      }
    }
    return true
  }

  const httpRequest = async (option: UploadRequestOptions, onDone: (base64: string) => void) => {
    const base64 = await blobToDataURL(option.file as File)
    onDone(base64)
  }

  return { beforeFaviconUpload, httpRequest }
}
