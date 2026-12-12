export type MeadowCatSelection = {
  asset: string
  mirror: boolean
}

/** 随机排列猫的素材与左右朝向，避免多只猫全部朝同一方向，场景增加猫时继续使用同一顺序。 */
export function chooseMeadowCats(
  assets: readonly string[],
  random = Math.random,
): MeadowCatSelection[] {
  const order = [...assets]
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const selected = order[j]!
    order[j] = order[i]!
    order[i] = selected
  }
  const firstMirror = random() < 0.5
  return order.map((asset, index) => ({
    asset,
    mirror: index === 0 ? firstMirror : index === 1 ? !firstMirror : random() < 0.5,
  }))
}
