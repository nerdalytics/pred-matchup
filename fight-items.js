// One call per landed basic or damaging ability per target. Item damage
// travels through the normal mitigation and healing path without retriggering.
export const triggeredItems = ['mutilator', 'infernum']

export function triggerItems(a, b, t, source, hit, burn, onHit = 1) {
  if (!b.hp || b.buff.stasis) return
  if (a.p.items.includes('mutilator')) {
    const raw = b.max * 0.01 * (source === 'basic' ? 1 : 3.5)
    hit(a, b, raw * a.itemFactor * onHit, 'physical', t)
  }
  if (!b.hp || !a.p.items.includes('infernum') || b.cinderUntil > t) return

  // Each attacker's stacks are separate. A burning target cannot accumulate
  // more stacks until the damage ends. See data/fight-items.md.
  b.kindling ??= new Map()
  const stacks = (b.kindling.get(a) ?? []).filter((until) => until > t)
  stacks.push(t + 2.5)
  if (stacks.length < 4) {
    b.kindling.set(a, stacks)
    return
  }
  b.kindling.clear()
  b.cinderUntil = t + 2
  const power = a.stats.physicalPower * (1 + (a.buff.power ?? 0) + (a.linkPower ?? 0))
  const bonusPower = Math.max(0, power - a.base.physicalPower)
  const bonusArmor = Math.max(0, b.stats.physicalArmor - b.base.physicalArmor)
  const raw = b.max * ((4 + 0.015 * bonusPower) / 100) * (1 + 0.008 * bonusArmor)
  burn(b, a, 'cinder', raw * a.itemFactor, t, 2, 'physical')
}
