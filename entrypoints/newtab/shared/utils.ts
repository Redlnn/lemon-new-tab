function parseMajor(value: string): number | null {
  const [majorStr] = value.split('.')
  if (!majorStr) return null
  const major = Number(majorStr)
  return Number.isNaN(major) ? null : major
}

export function shouldShowChangelog(previousVersion: string, nextVersion: string): boolean {
  const previousMajor = parseMajor(previousVersion)
  const nextMajor = parseMajor(nextVersion)
  if (previousMajor === null || nextMajor === null) return false
  // 仅主版本升级时自动弹出更新日志，次版本与修订版本不弹出。
  return previousMajor < nextMajor
}

export function formatBytes(bytes: number, decimals = 2): string {
  if (bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  return `${Number.parseFloat((bytes / 1024 ** index).toFixed(decimals))} ${units[index]}`
}

export function formatPercent(value: number): string {
  return `${value}%`
}
