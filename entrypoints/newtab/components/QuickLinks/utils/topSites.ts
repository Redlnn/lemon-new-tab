import i18next from 'i18next'

import { fetchPlatformTopSites } from '@platform/features'

import { fetchFaviconWithCache, warmFaviconCache } from '@/shared/media'
import { CAP_TOP_SITES } from '@/shared/platform/capabilities'
import type { TopSiteItem } from '@/shared/platform/types'
import { blockedTopSitesStorage } from '@/shared/topSites/storage'

import { showMessage } from '@newtab/shared/feedback'

import { createSingleFlightCache } from './singleFlightCache'

const TOP_SITES_TTL = 30_000 // 30 秒
export const rawTopSites = shallowRef<TopSiteItem[]>([])

async function cacheBrowserFavicons(sites: TopSiteItem[]): Promise<void> {
  if (!CAP_TOP_SITES) return
  // Firefox 可能会直接返回 favicon；预热缓存以便在列表旋转时仍能保留它们。
  // 对于没有 favicon 的站点，触发后台获取。
  const tasks = sites
    .filter((s) => s.url)
    .map(async (s) => {
      if (s.favicon) {
        // 实际上 Firefox 返回的好像总是为空
        await warmFaviconCache(s.url, s.favicon).catch(() => {})
      } else {
        await fetchFaviconWithCache(s.url).catch(() => {})
      }
    })
  await Promise.allSettled(tasks)
}

async function fetchTopSites(): Promise<TopSiteItem[]> {
  if (!CAP_TOP_SITES) return []
  const topSites = await fetchPlatformTopSites()
  const blockedTopStites = new Set(await blockedTopSitesStorage.getValue())
  return topSites.filter((site) => !blockedTopStites.has(site.url))
}

const topSitesCache = CAP_TOP_SITES
  ? createSingleFlightCache({
      ttl: TOP_SITES_TTL,
      fetchValue: fetchTopSites,
      onValue: (value) => {
        rawTopSites.value = value
        void cacheBrowserFavicons(value).catch((error) => {
          console.warn('[top-sites] Failed to warm favicons:', error)
        })
      },
    })
  : null

const getTopSites = (force = false): Promise<TopSiteItem[]> =>
  CAP_TOP_SITES && topSitesCache ? topSitesCache.load(force) : Promise.resolve([])

function invalidateTopSitesCache() {
  if (!CAP_TOP_SITES || !topSitesCache) return
  topSitesCache.invalidate()
  rawTopSites.value = []
}

if (CAP_TOP_SITES) {
  blockedTopSitesStorage.watch(() => {
    invalidateTopSitesCache()
    void getTopSites()
  })
}

function showBlockedMessage(url: string, reloadFunc: () => Promise<void> | void) {
  void showMessage.success({
    message: h('p', null, [
      h(
        'span',
        { style: { color: 'var(--el-color-success)' } },
        i18next.t('newtab:quickLinks.hideTopMessage.content'),
      ),
      h(
        'span',
        {
          style: { marginLeft: '20px', color: 'var(--el-color-primary)', cursor: 'pointer' },
          onClick: async () => {
            await restoreBlockedSite(url)
            await reloadFunc()
          },
        },
        i18next.t('newtab:common.undo'),
      ),
      h(
        'span',
        {
          style: { marginLeft: '20px', color: 'var(--el-color-primary)', cursor: 'pointer' },
          onClick: async () => {
            await restoreAllBlockedSites()
            await reloadFunc()
            void showMessage.success({
              message: i18next.t('newtab:quickLinks.hideTopMessage.restoreSuccess'),
            })
          },
        },
        i18next.t('newtab:quickLinks.hideTopMessage.restoreDefault'),
      ),
    ]),
  })
}

async function blockSite(url: string, reloadFunc: () => Promise<void> | void) {
  if (!CAP_TOP_SITES) return
  await blockedTopSitesStorage.updateValue((list) => (list.includes(url) ? list : [...list, url]))
  invalidateTopSitesCache()
  showBlockedMessage(url, reloadFunc)
}

async function restoreBlockedSite(url: string) {
  if (!CAP_TOP_SITES) return
  await blockedTopSitesStorage.updateValue((list) => list.filter((item) => item !== url))
  invalidateTopSitesCache()
  await getTopSites(true)
}

async function restoreAllBlockedSites() {
  if (!CAP_TOP_SITES) return
  invalidateTopSitesCache()
  await blockedTopSitesStorage.setValue([])
  await getTopSites(true)
}

export {
  blockSite,
  getTopSites,
  invalidateTopSitesCache,
  restoreAllBlockedSites,
  restoreBlockedSite,
}
