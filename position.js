export const buckshotRange = 1550

// Synaptic Obliterator protects only against pushes and pulls. The channel
// can end before its last scheduled beam, for example after a silence.
export function canDisplace(target, t) {
  return !(
    target.immuneUntil > t ||
    (target.reprisal?.amount > 0 && target.reprisal.until > t) ||
    (target.obliteratorUntil > t && target.channelUntil > t)
  )
}

// Some isolated combat checks have no map coordinates. Treat them as colocated.
export function gap(a, b) {
  const dx = (a.x ?? 0) - (b.x ?? 0)
  const dy = (a.y ?? 0) - (b.y ?? 0)
  return Math.sqrt(dx * dx + dy * dy)
}

// Negative travel retreats along the same bearing. A dash may put two
// fighters on the same spot, in which case retreat toward the home side.
export function travel(a, b, amount) {
  const distance = gap(a, b)
  const step = Math.min(amount, distance)
  if (step === distance) {
    a.x = b.x
    a.y = b.y
    return
  }
  if (!distance) {
    a.x += (a.side ? -1 : 1) * step
    return
  }
  a.x += ((b.x - a.x) / distance) * step
  a.y += ((b.y - a.y) / distance) * step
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
