// 基于 GB/T 33661-2017（紫金山天文台 / 香港天文台历表）核验的 1900–2100 年农历压缩表：
// bit 0..3: 闰月月份（0 表示无闰月，1–12 表示闰正月至闰腊月）
// bit 4..15: 十二月至正月大小月（0x8000 >> (month - 1)，1 为 30 天，0 为 29 天）
// bit 16: 闰月大小（1 为 30 天，0 为 29 天）
// oxfmt-ignore
const LUNAR_INFO = [
  0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2, // 1900
  0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977, // 1910
  0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970, // 1920
  0x06566, 0x0d4a0, 0x0ea50, 0x16a95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950, // 1930
  0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557, // 1940
  0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0, // 1950
  0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0, // 1960
  0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6, // 1970
  0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570, // 1980
  0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x05ac0, 0x0ab60, 0x096d5, 0x092e0, // 1990
  0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5, // 2000
  0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930, // 2010
  0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530, // 2020
  0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45, // 2030
  0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0, // 2040
  0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06b20, 0x1a6c4, 0x0aae0, // 2050
  0x092e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4, // 2060
  0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0, // 2070
  0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160, // 2080
  0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a2d0, 0x0d150, 0x0f252, // 2090
  0x0d520, // 2100
] as const

// 农历 1900 年正月初一对应公历 1900-01-31
const BASE_UTC_DAYS = Math.floor(Date.UTC(1900, 0, 31) / 86_400_000)

const LUNAR_MONTHS = [
  '',
  '正月',
  '二月',
  '三月',
  '四月',
  '五月',
  '六月',
  '七月',
  '八月',
  '九月',
  '十月',
  '冬月',
  '腊月',
] as const

const LUNAR_DAYS = [
  '',
  '初一',
  '初二',
  '初三',
  '初四',
  '初五',
  '初六',
  '初七',
  '初八',
  '初九',
  '初十',
  '十一',
  '十二',
  '十三',
  '十四',
  '十五',
  '十六',
  '十七',
  '十八',
  '十九',
  '二十',
  '廿一',
  '廿二',
  '廿三',
  '廿四',
  '廿五',
  '廿六',
  '廿七',
  '廿八',
  '廿九',
  '三十',
] as const

const FALLBACK_MONTH_ALIASES: Record<string, string> = {
  十一月: '冬月',
  十二月: '腊月',
  闰十一月: '闰冬月',
  闰十二月: '闰腊月',
}

let fallbackFormatter: Intl.DateTimeFormat | undefined

function leapDaysOf(code: number): number {
  return (code & 0xf) === 0 ? 0 : code & 0x10000 ? 30 : 29
}

function yearDaysOf(code: number): number {
  let sum = 348
  for (let bit = 0x8000; bit > 0x8; bit >>= 1) {
    if (code & bit) sum++
  }
  return sum + leapDaysOf(code)
}

function formatLunarFallback(date: Date): string {
  fallbackFormatter ??= new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
    month: 'long',
    day: 'numeric',
  })
  let month = ''
  let day = ''
  for (const part of fallbackFormatter.formatToParts(date)) {
    if (part.type === 'month') month = part.value
    else if (part.type === 'day') day = part.value
  }
  return `${FALLBACK_MONTH_ALIASES[month] ?? month}${LUNAR_DAYS[Number(day)] || day}`
}

export function formatLunarDate(date: Date | number): string {
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return ''

  let offset =
    Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000) - BASE_UTC_DAYS
  if (offset < 0) return formatLunarFallback(d)

  let yearIdx = 0
  while (yearIdx < LUNAR_INFO.length) {
    const days = yearDaysOf(LUNAR_INFO[yearIdx]!)
    if (offset < days) break
    offset -= days
    yearIdx++
  }
  if (yearIdx >= LUNAR_INFO.length) return formatLunarFallback(d)

  const code = LUNAR_INFO[yearIdx]!
  const leapMonth = code & 0xf
  let isLeap = false
  let month = 1

  for (; month <= 12; month++) {
    const monthDays = code & (0x8000 >> (month - 1)) ? 30 : 29
    if (offset < monthDays) break
    offset -= monthDays

    if (leapMonth === month) {
      const ld = leapDaysOf(code)
      if (offset < ld) {
        isLeap = true
        break
      }
      offset -= ld
    }
  }

  return `${isLeap ? '闰' : ''}${LUNAR_MONTHS[month]}${LUNAR_DAYS[offset + 1]}`
}
