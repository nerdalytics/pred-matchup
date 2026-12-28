import { hitValue } from './fight-profile.js'
import { active, log, schedule, slow } from './hero-timing.js'
import { gap, travel } from './position.js'
import { shieldBlocks } from './steel.js'

const shredderRange = 1550
const shotPeriod = 0.25
const tick = 0.125

// Movement speed percentages in the loadout are relative to base speed.
// A positive manual count already contributes to the starting stats.
export function arcaneMoveSpeed(a, t) {
  return a.arcaneEngine?.until > t ? a.base.movementSpeed * 0.0175 * a.arcaneEngine.stacks : 0
}

function arcaneEngine(a, b, t) {
  if (a.p.augment !== 'arcane-engine' || !b.p.hero || a.p.conditions['augment-argus-arcane-engine']) return
  const prior = a.arcaneEngine
  if (prior?.ready > t) return
  const stacks = prior?.until > t ? prior.stacks + 1 : 1
  a.arcaneEngine = { ready: t + 0.15, until: t + 1.5, stacks }
  log(a, 'Arcane Engine increased movement speed')
}

// One caster can hit several heroes with Nova or Crystal between projectiles.
// Bonus damage uses the previous stacks and cannot itself apply another stack.
export function disintegrate(a, b, t, effects) {
  arcaneEngine(a, b, t)
  a.disintegration ??= new Map()
  const mark = a.disintegration.get(b)
  const stacks = mark?.until > t ? mark.stacks : 0
  a.disintegration.set(b, { stacks: stacks + 1, until: t + 2 })
  if (!stacks) return
  const bonus = hitValue(a.passive, a, b) * (1 + 0.5 * (stacks - 1))
  effects.hit(a, b, bonus, 'magical', t)
  log(a, 'Disintegration stacked')
}

function beamRange(a) {
  return a.p.augment === 'infinite-obliteration' ? Infinity : 5000
}
const beamFactor = (b) => 1 + 1.5 * (1 - b.hp / b.max)

// Prefer Shredder in reach after the stun and storm. Use the beams for a
// retreating target, a plausible finishing volley or downtime between channels.
export function argusReady(a, spell, b, t, distance) {
  if (spell.slot === 'alternative') return distance <= shredderRange
  if (spell.slot !== 'ultimate') return distance <= a.range
  if (distance > beamRange(a)) return false
  if (distance > shredderRange || a.cd.alternative > t || !a.p.ranks.alternative) return true
  const volley = hitValue(spell.rows[0], a, b) * beamFactor(b) * (2 + spell.rank)
  return (volley * 100) / (100 + b.stats.magicalArmor) >= b.hp
}

function shredder({ a, b, s, t, r, roll, strike, enemies }) {
  const end = r === 5 ? Infinity : t + 3.5
  a.obliteratorUntil = 0
  a.channelUntil = end
  a.shredder = { target: b, stop }
  log(a, 'Particle Shredder')
  function stop(time, reason) {
    a.shredder = null
    a.channelUntil = time
    // Unlike ordinary casts, the cooldown starts on release, even after CC.
    a.cd.alternative = time + s.cooldown
    if (reason) log(a, reason)
    return false
  }
  // Check interruptions on every tick, including the gap between shots.
  // Own the cancellation here so the cooldown always starts at the stop time.
  let shotAt = t + shotPeriod
  let first = true
  schedule(
    a,
    t + tick,
    (time) => {
      if (a.ccUntil > time || a.silenceUntil > time || a.buff.stasis) {
        return stop(time, 'Particle Shredder interrupted')
      }
      if (!active(b, time) || gap(a, b) > shredderRange) return stop(time)
      if (time < shotAt) return
      // cast() paid the initial cost. Misses and blocked shots still cost mana.
      if (!first && a.mana < s.cost) return stop(time, 'Particle Shredder ran out of mana')
      if (!first) a.mana -= s.cost
      first = false
      shotAt += shotPeriod
      if (roll() && !shieldBlocks(a, b, time, enemies, 'projectile')) strike(b, time)
      if (!b.hp || time >= end) return stop(time)
    },
    Infinity,
    tick,
  )
}

export function argus(ctx) {
  const { a, b, t, r, slot, area, roll, strike, repeat, rows, effects, lock } = ctx
  if (slot === 'primary') {
    if (roll()) {
      for (const x of area(b, 250)) {
        lock(x, t)
        strike(x, t)
      }
    }
  } else if (slot === 'secondary') {
    if (!roll()) return true
    const center = { x: b.x, y: b.y }
    repeat(4, 0.5, (time, i) => {
      for (const x of area(center, 400, time)) {
        if (strike(x, time)) slow(x, time, 0.2 + 0.05 * r, 1)
        if (
          i === 4 &&
          x.hp &&
          !(x.immuneUntil > time) &&
          !(x.obliteratorUntil > time && x.channelUntil > time) &&
          !effects.blocked(x, time)
        )
          travel(x, center, gap(x, center))
      }
    })
  } else if (slot === 'alternative') {
    shredder(ctx)
  } else {
    repeat(
      2 + r,
      0.65,
      (time) => {
        if (!active(b, time) || gap(a, b) > beamRange(a)) {
          a.channelUntil = time
          return false
        }
        if (roll() && strike(b, time, rows[0], beamFactor(b)))
          slow(b, time, 0.6, a.p.augment === 'infinite-obliteration' ? 1.5 : 1)
      },
      true,
    )
    a.obliteratorUntil = a.channelUntil
  }
  return true
}
