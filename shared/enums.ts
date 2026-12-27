/** @deprecated 使用 BgType 替代 */
export type OldBgType = 0 | 1 | 2 | 3

export const BgType = {
  None: 'none',
  Local: 'local',
  Bing: 'bing',
  Online: 'online',
  Meadow: 'meadow',
  Beach: 'beach',
  Ocean: 'ocean',
  Map: 'map',
  Cosmos: 'cosmos',
  Rain: 'rain',
  Aura: 'aura',
} as const
export type BgType = (typeof BgType)[keyof typeof BgType]

export const DYNAMIC_BG_TYPES = [
  BgType.Meadow,
  BgType.Beach,
  BgType.Ocean,
  BgType.Map,
  BgType.Cosmos,
  BgType.Rain,
  BgType.Aura,
] as const
export type DynamicBgType = (typeof DYNAMIC_BG_TYPES)[number]

export const DynamicBgCategory = {
  All: 'all',
  Illustrated: 'illustrated',
  Ambient: 'ambient',
} as const
export type DynamicBgCategory = (typeof DynamicBgCategory)[keyof typeof DynamicBgCategory]

export const ILLUSTRATED_DYNAMIC_BG_TYPES = [
  BgType.Meadow,
  BgType.Beach,
  BgType.Ocean,
  BgType.Map,
] as const
export const AMBIENT_DYNAMIC_BG_TYPES = [BgType.Cosmos, BgType.Rain, BgType.Aura] as const

export function getDynamicBgTypesByCategory(
  category: DynamicBgCategory,
): readonly DynamicBgType[] {
  if (category === DynamicBgCategory.Illustrated) return ILLUSTRATED_DYNAMIC_BG_TYPES
  if (category === DynamicBgCategory.Ambient) return AMBIENT_DYNAMIC_BG_TYPES
  return DYNAMIC_BG_TYPES
}

export const MeadowCharacter = {
  None: 'none',
  Random: 'random',
  Boy: 'boy',
  Girl: 'girl',
} as const
export type MeadowCharacter = (typeof MeadowCharacter)[keyof typeof MeadowCharacter]

export const RainPendant = {
  None: 'none',
  TeruBozu: 'teru-bozu',
  WindChime: 'wind-chime',
} as const
export type RainPendant = (typeof RainPendant)[keyof typeof RainPendant]

export const MonetScheme = {
  TonalSpot: 'tonal-spot',
  Neutral: 'neutral',
  Vibrant: 'vibrant',
  Expressive: 'expressive',
} as const
export type MonetScheme = (typeof MonetScheme)[keyof typeof MonetScheme]

export function isDynamicBgType(type: BgType): type is DynamicBgType {
  return (DYNAMIC_BG_TYPES as readonly BgType[]).includes(type)
}

/**
 * - Normal: 400
 * - Medium: 500
 * - Bold: 600
 * - ExtraBold: 700
 * - Heavy: 800
 * - Black: 900
 */
export const ClockWeight = {
  Normal: 'normal',
  Medium: 'medium',
  Bold: 'bold',
  ExtraBold: 'extra-bold',
  Heavy: 'heavy',
  Black: 'black',
} as const
export type ClockWeight = (typeof ClockWeight)[keyof typeof ClockWeight]

export const CLOCK_WEIGHT_VALUES: Record<ClockWeight, number> = {
  [ClockWeight.Normal]: 400,
  [ClockWeight.Medium]: 500,
  [ClockWeight.Bold]: 600,
  [ClockWeight.ExtraBold]: 700,
  [ClockWeight.Heavy]: 800,
  [ClockWeight.Black]: 900,
}

export const DrawerDirection = {
  ltr: 'ltr',
  rtl: 'rtl',
  ttb: 'ttb',
  btt: 'btt',
} as const
export type DrawerDirection = (typeof DrawerDirection)[keyof typeof DrawerDirection]

export const SortMode = {
  Original: 'original',
  NameAsc: 'name-asc',
  NameDesc: 'name-desc',
  CreatedAsc: 'created-asc',
  CreatedDesc: 'created-desc',
  ModifiedAsc: 'modified-asc',
  ModifiedDesc: 'modified-desc',
} as const
export type SortMode = (typeof SortMode)[keyof typeof SortMode]

export const QuickLinksHoverAnim = {
  None: 'none',
  Scale: 'scale',
  Float: 'float',
} as const
export type QuickLinksHoverAnim = (typeof QuickLinksHoverAnim)[keyof typeof QuickLinksHoverAnim]
