import { hitValue } from './fight-profile.js'
import { active, schedule } from './hero-timing.js'
import { lineProjectile } from './line-tempo.js'
import { gap } from './position.js'

// Dissonance uses the defeated hero's position, not Skylar's current target.
export function dissonance(a, t, enemies, hit) {
  while (a.explosions?.[0]?.at <= t) {
    const origin = a.explosions.shift()
    for (const other of enemies) {
      if (!other.hp || other.buff.stasis || gap(origin, other) > 450) continue
      if (hit(a, other, 3 * hitValue(a.passive, a, other), 'physical', t))
        a.interactions?.add('Dissonance hit a nearby hero')
    }
  }
}

// Hypercharge replaces the normal hit. The attack scheduler accounts for
// ten beam hits per second even though movement runs at eight ticks per second.
export function starfire(a, b, t, base) {
  if (!a.starfire) return base
  const beam = a.beam
  if (!(beam?.until > t)) return base + hitValue(a.starfire, a, b)
  if (t >= beam.last + 1) beam.stacks = 0
  const damage = hitValue(beam.row, a, b) * (1 + 0.0075 * beam.stacks)
  beam.stacks = Math.min(30, beam.stacks + 1)
  if (beam.stacks === 30) a.interactions?.add('Hypercharge reached 30 stacks')
  beam.last = t
  return damage
}

export function missile(a, b, t, hit) {
  if (!b.hp || !a.airAssault || !(a.hoverUntil > t) || a.nextMissile > t) return
  const bonus = Math.max(0, a.stats.attackSpeed - a.base.attackSpeed + (a.flux?.until > t ? a.flux.speed : 0))
  // The export only specifies that bonus attack speed shortens this interval.
  if (a.beam?.until > t) a.nextMissile = t + 0.5 / (1 + bonus / 100)
  const raw = hitValue(a.airAssault, a, b)
  hit(a, b, raw, 'physical', t)
  if (a.p.augment === 'assault-mk-ii') hit(a, b, raw, 'physical', t)
  a.interactions?.add('Air Assault fired a missile')
}

// Keep the chosen target through the charge. If it disappears between
// shots, aim the next blast at the nearest visible enemy instead.
function aimAt(a, b, enemies, time) {
  if (active(b, time)) return b
  let nearest
  for (const other of enemies)
    if (active(other, time) && (!nearest || gap(a, other) < gap(a, nearest))) nearest = other
  return nearest
}

export function skylarCast(a, b, spell, t, rng, accuracy, enemies, { hit, spellEffects, blocked }) {
  const { slot, rows } = spell
  if (slot === 'alternative') {
    a.beam = { row: rows[0], until: t + 5, last: t, stacks: 0 }
    return
  }
  if (slot === 'secondary') {
    a.airAssault = rows[0]
    a.hoverUntil = t + (a.p.augment === 'assault-mk-ii' ? 4.25 : 3.75)
    return
  }
  const touched = new Set()
  function impact(target, time, parts) {
    if (!target.hp || target.buff.stasis) return
    const raw = parts.reduce((sum, row) => sum + hitValue(row, a, target), 0)
    const dealt = hit(a, target, raw, 'physical', time, slot)
    if (!dealt) return
    if (!touched.has(target)) {
      spellEffects(a, target, spell, time)
      touched.add(target)
    }
    missile(a, target, time, hit)
  }
  if (slot === 'primary') {
    if (rng() >= accuracy || blocked(b, t)) return
    impact(b, t, rows.slice(0, 1))
    if (a.p.augment === 'plasma-barrage') a.cd.primary -= 3.5
    a.grenade = (time) => {
      if (time < t + 0.75) return
      a.grenade = null
      for (const other of enemies) {
        if (!other.hp || other.buff.stasis || gap(b, other) > 350 || blocked(other, time)) continue
        impact(other, time, rows.slice(1))
        if (other.immuneUntil > time) continue
        other.slow = 0.4 + 0.05 * spell.rank
        other.slowDuration = 0
        other.slowUntil = time + 1.25
      }
    }
    return
  }
  const blasts = a.p.augment === 'atomised-artillery' ? 3 : 1
  const first = t + 0.6
  const interval = 0.65
  const speed = 3900
  const roll = () => rng() < accuracy
  function strike(center, time) {
    for (const target of enemies)
      if (active(target, time) && gap(center, target) <= 450) impact(target, time, rows)
  }
  function release(time) {
    const target = aimAt(a, b, enemies, time)
    if (!target) return
    // Estimate a 100-unit hero radius and one second of clear travel
    // before terrain. Released orbs travel independently of Skylar.
    lineProjectile({ a, b: target, t: time, enemies, roll, strike }, speed, speed, 100, true)
  }
  // Patch 1.19 lists Atomiser as CC buffered. Treat the full volley as one cast.
  schedule(a, first, release, blasts, interval, { until: first + interval * (blasts - 1), slot })
}
