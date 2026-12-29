import { log, slow } from './hero-timing.js'
import { travel } from './position.js'
import { cooldownTiming } from './scaling.js'

// Swing in after the ranged opener, then return to shooting when the
// enemy escapes or both claws are on cooldown. See data/eden.md.
function changeForm(a, b, t, distance) {
  const ranks = a.p.ranks
  const canDash = !(a.rootUntil > t || a.debuff.ground || b.hoverUntil > t || b.airborne > t)
  const dash = canDash && ranks.alternative && distance <= 1300
  if (a.melee) {
    if (b.hoverUntil > t || b.airborne > t) return true
    if (distance > a.range) return !(dash && !(a.cd.alternative > t))
    if (a.heat >= 300) return false
    if (ranks.primary && !(a.cd.primary > t)) return false
    if (dash && !(a.cd.alternative > t)) return false
    // Keep melee healing at close range until ranged burst comes back.
    return a.hp >= 0.5 * a.max || (ranks.primary && !(a.edenRest?.primary > t))
  }
  if (distance > a.range || b.hoverUntil > t || b.airborne > t || a.heat >= 300) return false
  if (ranks.primary && !(a.cd.primary > t)) return false
  if (canDash && ranks.alternative && distance <= 900 && !(a.cd.alternative > t)) return false
  const close = distance <= a.edenOther.range
  if (close && ranks.primary && !(a.edenRest?.primary > t)) return true
  return dash && !(a.edenRest?.alternative > t) && (close || (!a.support && a.hp >= 0.3 * a.max))
}

// The normal cast path spends the action, applies on-cast effects and
// records the switch. No virtual damage ability enters Auto's spell list.
export function prepareEden(a, b, t, distance) {
  if (
    !a.edenOther ||
    !a.p.ranks.secondary ||
    a.cd.secondary > t ||
    a.castReady > t ||
    a.ccUntil > t ||
    a.silenceUntil > t ||
    a.channelUntil > t ||
    a.buff.stasis ||
    !changeForm(a, b, t, distance)
  )
    return null
  return {
    slot: 'secondary',
    rank: a.p.ranks.secondary,
    type: 'UTILITY',
    cost: 0,
    cooldown: cooldownTiming(a.stats, 'secondary', 0.3).value,
    rows: [],
  }
}

// Profiles are reused by other trials. Switch immutable field references
// on the actor and park only stance-specific absolute cooldown deadlines.
// Heat, buffs, control, item progress and Zero Shift itself are shared.
const formFields = [
  'p',
  'stats',
  'build',
  'base',
  'range',
  'melee',
  'attackMovement',
  'formulas',
  'basics',
  'spells',
  'extra',
  'passive',
]
export function shiftEden(a) {
  if (!a.edenOther) return
  const old = {}
  for (const key of formFields) {
    old[key] = a[key]
    a[key] = a.edenOther[key]
  }
  a.edenOther = old
  const parked = { primary: a.cd.primary, alternative: a.cd.alternative }
  a.cd.primary = a.edenRest?.primary ?? 0
  a.cd.alternative = a.edenRest?.alternative ?? 0
  a.edenRest = parked
  if (a.melee) a.edenMeleeStart = a.shots
  log(a, a.melee ? 'Zero Shift to melee' : 'Zero Shift to ranged')
}

export function edenContact(a, b, slot, t) {
  if (a.melee && slot === 'alternative') {
    travel(a, b, 1300)
    slow(b, t, 0.4, 1)
    log(a, 'Talon Drive closed the gap')
  } else if (a.melee && slot === 'primary') slow(b, t, 0.5, 1.25)
  else if (slot === 'ultimate') slow(b, t, a.melee ? 0.15 : 0.4, a.melee ? 0.5 : 1.5)
}

// Patch 1.16.4 gives Heat per ability hit, including each Axiom spin.
// Patch 1.10.2 gives 10 per claw. Only Nova Repeater still falls back
// to the health-loss estimate. See data/eden.md for sources and gaps.
export function edenHeat(a, t, slot, damage, hits = 1) {
  if (!damage || slot === 'ultimate') return
  let base = 20
  if (slot === 'basic') base = a.melee ? 10 : damage
  if (slot === 'primary' && a.melee) base = 6
  const bonus = [0, 0.125, 0.3, 0.475, 0.65][Math.min(4, a.p.ranks.ultimate ?? 0)]
  a.heat = Math.min(300, a.heat + hits * base * (1 + bonus))
  a.decayAt = t + 3.5
}

export function edenOnHit(a) {
  if (!a.melee) return 0.12
  return (a.shots - (a.edenMeleeStart ?? 0)) % 5 === 0 ? 0.95 : 0.32
}
