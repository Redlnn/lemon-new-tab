import {
  folderKey,
  linkKey,
  resolveFolderViewOrder,
  topSitesFolderKey,
} from '../quickLinks/folderViewOrder.ts'

import type { SyncQuickLinksDataV1, SyncSnapshotV1 } from './types.ts'

export const byId = (left: { id: string }, right: { id: string }) =>
  left.id < right.id ? -1 : left.id > right.id ? 1 : 0

export function normalizeSyncQuickLinks(links: SyncQuickLinksDataV1): SyncQuickLinksDataV1 {
  const groups = links.groups.map((group) => ({ ...group, itemIds: [...group.itemIds] }))
  // 本机只支持平铺或分组；混合结果的根链接归入现有默认组，没有默认组则归入首组。
  if (groups.length && links.rootOrder.length) {
    const target =
      groups.find((group) => group.id === 'default') ??
      groups.find((group) => group.id === links.groupOrder[0]) ??
      groups[0]!
    target.itemIds.push(...links.rootOrder)
  }
  return {
    ...links,
    ...(links.folderViewOrder
      ? {
          folderViewOrder: resolveFolderViewOrder(
            links.folderViewOrder,
            (groups.find((g) => g.id === 'default')?.itemIds ?? []).map(linkKey),
            [
              ...links.groupOrder.filter((id) => id !== 'default').map(folderKey),
              topSitesFolderKey,
            ],
          ),
        }
      : {}),
    items: [...links.items].sort(byId),
    groups: groups.sort(byId),
    rootOrder: groups.length ? [] : [...links.rootOrder],
  }
}

export function cleanOrder(order: readonly string[], validIds: ReadonlySet<string>): string[] {
  const result: string[] = []
  const seen = new Set<string>()
  for (const id of order) {
    if (validIds.has(id) && !seen.has(id)) {
      seen.add(id)
      result.push(id)
    }
  }
  if (seen.size < validIds.size) {
    result.push(...[...validIds].filter((id) => !seen.has(id)).sort())
  }
  return result
}

export function repairWallpaperGroupOrders(snapshot: SyncSnapshotV1): void {
  for (const variant of ['light', 'dark'] as const) {
    const group = snapshot.optional?.wallpapers?.[variant]
    if (!group) continue
    group.items.sort(byId)
    const ids = new Set(group.items.map((item) => item.id))
    group.order = cleanOrder(group.order, ids)
    if (!ids.has(group.fixedId)) group.fixedId = group.order[0] ?? ''
  }
}

/** 清理冲突决议后可能残留的孤儿排序引用，替代昂贵的自我三路合并。 */
export function repairSnapshotOrders(snapshot: SyncSnapshotV1): SyncSnapshotV1 {
  if (snapshot.quickLinks) {
    const links = snapshot.quickLinks
    const itemIds = new Set(links.items.map((item) => item.id))
    const groupIds = new Set(links.groups.map((group) => group.id))
    links.groupOrder = cleanOrder(links.groupOrder, groupIds)
    const assigned = new Set<string>()
    for (const group of links.groups) {
      const next: string[] = []
      for (const id of group.itemIds) {
        if (itemIds.has(id) && !assigned.has(id)) {
          assigned.add(id)
          next.push(id)
        }
      }
      group.itemIds = next
    }
    const rootOrder: string[] = []
    for (const id of links.rootOrder) {
      if (itemIds.has(id) && !assigned.has(id)) {
        assigned.add(id)
        rootOrder.push(id)
      }
    }
    if (assigned.size < itemIds.size) {
      rootOrder.push(...[...itemIds].filter((id) => !assigned.has(id)).sort())
    }
    links.rootOrder = rootOrder
    if (links.folderViewOrder !== undefined) {
      if (links.groups.length) {
        const defaultGroup = links.groups.find((group) => group.id === 'default')
        const validFolderKeys = new Set([
          ...[...(defaultGroup?.itemIds ?? []), ...rootOrder].map(linkKey),
          ...links.groups
            .filter((group) => group.id !== 'default')
            .map((group) => folderKey(group.id)),
          topSitesFolderKey,
        ])
        links.folderViewOrder = cleanOrder(links.folderViewOrder, validFolderKeys)
      } else {
        delete links.folderViewOrder
      }
    }
  }
  if (snapshot.customSearchEngines) {
    const ids = new Set(snapshot.customSearchEngines.items.map((item) => item.id))
    snapshot.customSearchEngines.order = cleanOrder(snapshot.customSearchEngines.order, ids)
  }
  repairWallpaperGroupOrders(snapshot)
  return normalizeSnapshotOrder(snapshot)
}

/** 仅规范化工作副本；签名和哈希始终使用原始远端内容。 */
export function normalizeSnapshotOrder(snapshot: SyncSnapshotV1): SyncSnapshotV1 {
  const wallpapers = snapshot.optional?.wallpapers
  return {
    ...snapshot,
    ...(snapshot.quickLinks
      ? {
          quickLinks: normalizeSyncQuickLinks(snapshot.quickLinks),
        }
      : {}),
    ...(snapshot.customSearchEngines
      ? {
          customSearchEngines: {
            ...snapshot.customSearchEngines,
            items: [...snapshot.customSearchEngines.items].sort(byId),
          },
        }
      : {}),
    ...(wallpapers
      ? {
          optional: {
            ...snapshot.optional,
            wallpapers: {
              ...wallpapers,
              ...(wallpapers.light
                ? { light: { ...wallpapers.light, items: [...wallpapers.light.items].sort(byId) } }
                : {}),
              ...(wallpapers.dark
                ? { dark: { ...wallpapers.dark, items: [...wallpapers.dark.items].sort(byId) } }
                : {}),
            },
          },
        }
      : {}),
  }
}
