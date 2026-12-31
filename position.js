import { chargeTravel } from './item-charges.js'

export const elevated = (a, t) => a.airborne > t || a.hoverUntil > t || a.highJumpUntil > t

export const buckshotRange = 1550

// Synaptic Obliterator protects only against pushes and pulls. The channel
// can end before its last scheduled beam. Resolve combined stun + push
// against the immunity on contact, even when the stun ends the channel
// in the same tick. The natural deadline is exclusive.
export function canDisplace(target, t) {
  return !(
    target.immuneUntil > t ||
    (target.reprisal?.amount > 0 && target.reprisal.until > t) ||
    (target.obliteratorUntil > t && target.channelUntil >= t)
  )
}

// Some isolated combat checks have no map coordinates. Treat them as colocated.
export function gap(a, b) {
  const dx = (a.x ?? 0) - (b.x ?? 0)
  const dy = (a.y ?? 0) - (b.y ?? 0)
  return Math.sqrt(dx * dx + dy * dy)
}

// A cast keeps its original bearing, even when the target moves. If two
// fighters overlap, aim away from the caster’s own side of the map.
export function facing(a, b) {
  const length = gap(a, b)
  return length
    ? { x: ((b.x ?? 0) - (a.x ?? 0)) / length, y: ((b.y ?? 0) - (a.y ?? 0)) / length }
    : { x: a.side ? -1 : 1, y: 0 }
}

export function projection(origin, dir, target) {
  return ((target.x ?? 0) - (origin.x ?? 0)) * dir.x + ((target.y ?? 0) - (origin.y ?? 0)) * dir.y
}

export function inPath(origin, dir, target, from, to, halfWidth) {
  const dx = (target.x ?? 0) - (origin.x ?? 0)
  const dy = (target.y ?? 0) - (origin.y ?? 0)
  const along = projection(origin, dir, target)
  return along >= from - 1e-8 && along <= to + 1e-8 && Math.abs(dx * dir.y - dy * dir.x) <= halfWidth
}

// Voluntary movement earns charges on the path actually covered. Forced
// displacement and aiming a landing point use the same geometry without credit.
export function travel(a, b, amount) {
  const step = displace(a, b, amount)
  chargeTravel(a, Math.abs(step))
}

export function moveTo(a, point) {
  chargeTravel(a, gap(a, point))
  a.x = point.x
  a.y = point.y
}

// Negative travel retreats along the same bearing. A dash may put two
// fighters on the same spot, in which case retreat toward the home side.
export function displace(a, b, amount) {
  const distance = gap(a, b)
  const step = Math.min(amount, distance)
  if (step === distance) {
    a.x = b.x
    a.y = b.y
  } else if (!distance) {
    a.x += (a.side ? -1 : 1) * step
  } else {
    a.x += ((b.x - a.x) / distance) * step
    a.y += ((b.y - a.y) / distance) * step
  }
  return step
}

// Positions are unknown. Sample both close encounters and ranged openings.
// In a group, spread each formation across a Blink's reach on either side.
export function formation(roster, rng) {
  const group = roster.length > 2
  const separation = group ? 1400 * rng() : 300 + 1200 * rng()
  for (const a of roster) {
    const depth = group ? 700 * (rng() - 0.5) : 0
    a.x = (a.side ? 1 : -1) * (separation / 2 + depth)
    a.y = group ? 1400 * (rng() - 0.5) : 0
  }
}

// For a split opening each attacker can start on a different opponent.
// Manual orders and protectors already have a reason to choose their target.
export function openingTargets(starters, rng) {
  let assigned = false
  for (const actor of starters) {
    if (actor.support || actor.focus != null || actor.style !== 'auto') continue
    const foes = starters.filter((other) => other.side !== actor.side)
    if (foes.length < 2) continue
    actor.opening = foes[Math.floor(foes.length * rng())].index
    assigned = true
  }
  return assigned
}
