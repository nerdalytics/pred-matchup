import { blessingPower } from './fight-blessings.js'
import { gap } from './position.js'

export const has = (a, id) => a.p.items.includes(id)
export const physical = (a) =>
  (a.stats.physicalPower ?? 0) * (1 + (a.buff.power ?? 0) + (a.linkPower ?? 0)) +
  (a.itemPower ?? 0) +
  (a.heroPower ?? 0) +
  (a.ortusPower ?? 0) +
  blessingPower(a, 'physical') +
  (a.anthem ?? 0) +
  (a.mosh ?? 0)
export const bonusPower = (a) => Math.max(0, physical(a) - (a.base.physicalPower ?? 0))
export const magic = (a) =>
  (a.stats.magicalPower ?? 0) * (1 + (a.linkPower ?? 0)) +
  (a.itemMagic ?? 0) +
  (a.heroMagic ?? 0) +
  (a.obeliskPower ?? 0) +
  blessingPower(a, 'magical')
export const bonusHealth = (a) => Math.max(0, a.max - (a.base.health ?? a.max))
export const missing = (a) => 1 - a.hp / a.max
export const levelScale = (a, min, max) => min + ((max - min) * (a.p.level - 1)) / 17
export const inRange = (a, b, r = 1000) => b.hp > 0 && gap(a, b) <= r
export const near = (a, list, r = 550) => list.filter((b) => inRange(a, b, r) && !b.buff.stasis)
export const hasAlly = (a, id) => a.allies?.some((c) => c !== a && has(c, id) && inRange(a, c))
export const hasEnemy = (a, id) => a.foes?.some((c) => has(c, id) && inRange(a, c, 550))
export const shielded = (a, t) => a.shields.some((s) => s.until > t && s.amount > 0)
export const basicSlots = ['primary', 'secondary', 'alternative']
export const activeAbility = (slot) => slot === 'ultimate' || basicSlots.includes(slot)
export const tracked = (a, label) => a.interactions?.add(label)
export function refund(a, t, fraction, flat = 0, skip) {
  for (const slot of basicSlots)
    if (slot !== skip && a.cd[slot] > t)
      a.cd[slot] = Math.max(t, a.cd[slot] - flat - fraction * (a.cd[slot] - t))
}

export function slow(a, t, amount, duration) {
  if (
    a.immuneUntil > t ||
    (a.reprisal?.amount > 0 && a.reprisal.until > t) ||
    (a.slowUntil > t && a.slow > amount)
  )
    return
  a.slow = amount
  a.slowDuration = 0
  a.slowUntil = t + duration
}

export function stack(a, key, t, limit, seconds, amount = 1) {
  const n = (a[key]?.until > t ? a[key].count : 0) + amount
  a[key] = { count: Math.min(limit, n), until: t + seconds }
  return a[key].count
}
export const stacks = (effect, t) => (effect?.until > t ? effect.count : 0)
export function shield(a, n, until) {
  if (a.hp > 0 && n > 0) a.shields.push({ amount: n, until })
}
