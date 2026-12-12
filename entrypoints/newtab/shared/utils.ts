function parseMajorMinor(value: string): [number, number] | null {
  const [majorStr, minorStr] = value.split('.')
  if (majorStr == null || minorStr == null) return null
  const major = Number(majorStr)
  const minor = Number(minorStr)
  if (Number.isNaN(major) || Number.isNaN(minor)) return null
  return [major, minor]
}

export function shouldShowChangelog(
  previousVersion: string,
  nextVersion: string,
  hideOnUpgrade: boolean,
): boolean {
  const nextMajorMinor = parseMajorMinor(nextVersion)
  if (!nextMajorMinor) return false
  const previousMajorMinor = parseMajorMinor(previousVersion)
  if (!previousMajorMinor) return !hideOnUpgrade
  // 主版本升级始终展示，开关只影响同一主版本内的次版本升级。
  if (previousMajorMinor[0] < nextMajorMinor[0]) return true
  if (previousMajorMinor[0] > nextMajorMinor[0]) return false
  return !hideOnUpgrade && previousMajorMinor[1] < nextMajorMinor[1]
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
