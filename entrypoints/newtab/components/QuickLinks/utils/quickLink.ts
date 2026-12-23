import i18next from 'i18next'

import { resolveBuiltInAppId, type BuiltInAppId } from '@/shared/builtinApps'
import { useQuickLinksStore, type QuickLinkTarget } from '@/shared/quickLinks'
import { isValidUrl } from '@/shared/url'

import type { useAppDialogs } from '@newtab/composables/appDialogs'
import { showMessage } from '@newtab/shared/feedback'

export function tryOpenBuiltInApp(
  event: MouseEvent,
  item: { url: string; appId?: BuiltInAppId },
  openDialog: (appId: BuiltInAppId) => void,
): boolean {
  const appId = resolveBuiltInAppId(item)
  if (!appId) return false
  event.preventDefault()
  openDialog(appId)
  return true
}

export function isQuickLinkBatchEditable(
  item: { id?: string; appId?: BuiltInAppId; isPinned?: boolean },
  editing?: boolean,
): boolean {
  return (
    Boolean(editing) &&
    (!('isPinned' in item) || Boolean(item.isPinned)) &&
    Boolean(item.id) &&
    !item.appId
  )
}

export function handleBatchEditableLinkClick(
  event: MouseEvent,
  item: { id?: string; url: string; appId?: BuiltInAppId },
  editable: boolean,
  callbacks: {
    onEdit: (event: MouseEvent, id: string) => void
    onOpen?: (event: MouseEvent) => void
    openDialog: (appId: BuiltInAppId) => void
  },
): void {
  if (editable && item.id) {
    event.preventDefault()
    callbacks.onEdit(event, item.id)
    return
  }
  callbacks.onOpen?.(event)
  tryOpenBuiltInApp(event, item, callbacks.openDialog)
}

export function isQuickLinkEscapeBlocked(
  event: KeyboardEvent,
  options: {
    isComposing: boolean
    isDragging: boolean
    dialogStates: ReturnType<typeof useAppDialogs>['states']
  },
): boolean {
  return (
    options.isComposing ||
    event.isComposing ||
    event.keyCode === 229 ||
    event.defaultPrevented ||
    options.isDragging ||
    Boolean(document.querySelector('.quick-folder-layer')?.checkVisibility()) ||
    Boolean(document.querySelector('.quick-link-group-select-dialog')?.checkVisibility()) ||
    Object.values(options.dialogStates).some((dialog) => Boolean(dialog?.visible))
  )
}

export function openQuickLinkUrl(url: string, target: '_blank' | '_self') {
  if (!isValidUrl(url)) return
  window.open(url, target, target === '_blank' ? 'noopener,noreferrer' : undefined)
}

export async function removeQuickLink(
  target: QuickLinkTarget,
  store: ReturnType<typeof useQuickLinksStore>,
  refresh: () => Promise<void> | void,
) {
  const quickLink = store.getQuickLink(target)
  if (!quickLink) return
  const { url, title, favicon, faviconSource, appId } = quickLink

  if (typeof target === 'number') {
    await store.removeFlatQuickLink(target)
  } else {
    await store.removeQuickLinkFromGroup(target.groupId, target.index)
  }
  await refresh()
  void showMessage.success({
    message: h('p', null, [
      h(
        'span',
        { style: { color: 'var(--el-color-success)' } },
        i18next.t(
          resolveBuiltInAppId(quickLink)
            ? 'newtab:builtinApps.hidden'
            : 'newtab:quickLinks.removeMessage',
        ),
      ),
      h(
        'span',
        {
          style: { marginLeft: '20px', color: 'var(--el-color-primary)', cursor: 'pointer' },
          onClick: async () => {
            if (typeof target === 'number') {
              await store.insertFlatQuickLink({
                quickLink: { url, title, favicon, faviconSource, appId },
                index: target,
              })
            } else {
              await store.insertQuickLinkToGroup({
                groupId: target.groupId,
                quickLink: { url, title, favicon, faviconSource, appId },
                index: target.index,
              })
            }
            await refresh()
          },
        },
        i18next.t('newtab:common.undo'),
      ),
    ]),
  })
}

export async function pinQuickLink(
  store: ReturnType<typeof useQuickLinksStore>,
  refresh: () => Promise<void> | void,
  url: string,
  title: string,
  favicon?: string,
) {
  await store.addFlatQuickLink({
    url,
    title,
    favicon,
    faviconSource: favicon ? 'automatic' : undefined,
  })
  await refresh()
}
