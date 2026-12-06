export const folderKey = (id: string) => 'folder:' + id
export const linkKey = (id: string) => 'link:' + id
export const topSitesFolderKey = folderKey('__top-sites__')

// Keep the interleaving while reflecting changes made in link-only or group-only views.
export function resolveFolderViewOrder(
  saved: readonly string[] | undefined,
  links: string[],
  folders: string[],
): string[] {
  if (!saved) return [...links, ...folders]
  const valid = new Set([...links, ...folders])
  const users = folders.filter((key) => key !== topSitesFolderKey)
  const result: string[] = []
  let link = 0
  let folder = 0
  for (const key of saved) {
    if (!valid.delete(key)) continue
    result.push(
      key === topSitesFolderKey ? key : key.startsWith('link:') ? links[link++]! : users[folder++]!,
    )
  }
  result.push(...links.slice(link), ...users.slice(folder))
  if (valid.has(topSitesFolderKey)) result.push(topSitesFolderKey)
  return result
}
