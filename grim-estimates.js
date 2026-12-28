import {
  assaultCost,
  assaultShot,
  pulsefireCooldown,
  pulsefireDuration,
  sentrySpeed,
} from './attack-chains.js'
import { basicSequence, critChance, plasmaDuration, plasmaStacks } from './critical.js'
import { attackRate } from './stats.js'

// Estimate the number of mark detonations on one target. Space damaging
// contacts evenly. After cooldown the first contact can only apply a mark.
export function pulsefireCount(contacts, seconds) {
  const gap = seconds / contacts
  if (gap >= pulsefireDuration) return 0
  const cycle = Math.ceil(pulsefireCooldown / gap) + 1
  let count = 0
  for (let i = 1; i < contacts; i += cycle) count += Math.min(1, contacts - i)
  return count
}

// Reserve mana for the rotation first. The timed fight resolves actual
// cast order, movement, Energy Shield refunds and extra cleave targets.
export function grimSequence(profile, shots, seconds, casts, spent) {
  const { p, stats, assault } = profile
  const mana = Math.max(0, stats.mana - spent)
  if (!assault || mana >= assaultCost * Math.ceil(shots)) {
    const { rate, plasma } = basicSequence(profile, shots, seconds)
    const empowered = assault ? shots : 0
    return {
      shots,
      rate,
      plasma,
      empowered,
      crits: empowered * rate,
      pulses: pulsefireCount(shots + casts, seconds),
    }
  }

  // Sentry can fund later Assault hits. Keep the same time lost to casting
  // and count fractional attacks as in the other quick estimates.
  const a = { p, stats, assault, mana }
  const duration = shots / stats.attackRate
  const blade = p.items.includes('plasma-blade')
  const ring = p.items.includes('cursed-ring')
  let total = 0,
    rolls = 0,
    stacks = 0,
    empowered = 0,
    crits = 0
  for (let t = 0; t < duration; ) {
    const active = assaultShot(a, t)
    const speed = sentrySpeed(a, t)
    const rate = speed
      ? attackRate(p, { ...stats, attackSpeed: stats.attackSpeed + speed }, ring)
      : stats.attackRate
    const count = Math.min(1, (duration - t) * rate)
    const chance = critChance(a, t)
    if (active) {
      empowered += count
      crits += count * chance
    }
    if (blade) {
      const prior = a.stackUntil > t ? a.plasma : 0
      stacks += count * prior
      a.plasma = Math.min(plasmaStacks, prior + 1)
      a.stackUntil = t + plasmaDuration
    }
    rolls += chance * count
    total += count
    a.mana = Math.min(stats.mana, a.mana + (stats.manaRegen ?? 0) / rate)
    t += 1 / rate
  }
  return {
    shots: total,
    rate: rolls / total,
    plasma: stacks / total,
    empowered,
    crits,
    pulses: pulsefireCount(total + casts, seconds),
  }
}
