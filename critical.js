import { fightRanks } from './skill-order.js'

// Damage and stored chance are percentages. Probability arguments and
// multipliers are fractions. Sources and assumptions in data/critical-damage.md.
export const imperatorPoints = 30

export function baseCritDamage(p) {
  if (p.hero !== 'revenant') return 150
  return 140 + 2 * (p.ranks?.alternative ?? fightRanks(p).alternative ?? 0)
}
export function critDamage(p) {
  return (
    baseCritDamage(p) +
    (p.items?.includes('imperator') ? imperatorPoints : 0) -
    (p.augment === 'critical-override' ? 35 : 0)
  )
}

export function critMultiplier(p, effectiveness = 1) {
  return 1 + ((critDamage(p) - 100) * effectiveness) / 100
}

const probability = (chance) => Math.min(1, Math.max(0, chance))

// Consume chance at the roll. Other formulas can use more than 100 points.
export function critChance(a, t = 0) {
  const { p, stats } = a
  if (p.minors?.includes('cursed-corrupted')) return 0
  const chance = (stats.critChance ?? 0) + (a.stackUntil > t ? (a.plasma ?? 0) * 4 : 0)
  const melee =
    a.melee ??
    (p.hero === 'eden'
      ? !!p.conditions?.melee
      : (stats.attackRange ?? { adele: 250, shinbi: 300 }[p.hero]) < 1000)
  return probability((chance * (melee && p.items?.includes('onixian-quiver') ? 1.25 : 1)) / 100)
}

export function basicCritRate(p, chance) {
  return p.hero === 'revenant' ? 0.25 + 0.75 * probability(chance) : probability(chance)
}

export function expectedCrit(p, chance, effectiveness = 1) {
  return 1 + probability(chance) * (critMultiplier(p, effectiveness) - 1)
}

// The effectiveness applies to the bonus damage, never the base hit.
export function abilityCritEffect(p, slot) {
  if (slot === 'alternative') {
    if (p.hero === 'kira') return 0.65
    if (p.hero === 'scarlett') return 0.4
  }
  if (slot === 'ultimate') {
    if (p.hero === 'twinblast') return 0.75
    if (p.hero === 'kira' || p.hero === 'sparrow') return 1
  }
  if (slot === 'primary' && p.augment === 'relentless-hunt') return 1
  return p.augment === 'critical-override' && slot !== 'basic' && slot !== 'effect' ? 1 : 0
}

export function rollAbilityCrit(a, slot, t, rng) {
  const effect = abilityCritEffect(a.p, slot)
  if (!effect) return 1
  const chance = critChance(a, t)
  return chance > 0 && rng() < chance ? critMultiplier(a.p, effect) : 1
}
