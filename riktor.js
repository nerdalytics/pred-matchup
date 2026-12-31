import { creditAid } from './aid.js'
import { interruptChannel } from './cc.js'
import { active, log, speed } from './hero-timing.js'
import { lineProjectile } from './line-tempo.js'
import { canDisplace, facing, gap, projection, travel } from './position.js'

// Riplash reach from 1.12, speed and projectile radius from 1.19.
export const riplashRange = 1925
export const hookSpeed = 3500
const hookRadius = 65
const meleeReach = 550

export function riplashReady(a, t) {
  return (
    !(a.cd.alternative > t || a.silenceUntil > t) &&
    a.spells.some((s) => s.slot === 'alternative' && s.cost <= a.mana)
  )
}

function rescue(a, team, t) {
  if (a.p.augment !== 'wardens-leash') return
  return team.find((x) => x !== a && x.index === a.aidFocus && active(x, t) && gap(a, x) <= riplashRange)
}

const airborne = (target, t) => target.airborne > t || target.hoverUntil > t

export function riktorReady(a, spell, b, t, distance, team) {
  if (spell.slot === 'alternative') return (b.hp > 0 && distance <= riplashRange) || !!rescue(a, team, t)
  return b.hp > 0 && distance <= meleeReach && !airborne(b, t)
}

function riplash(ctx) {
  const { a, b, t, s, allies, enemies, effects, strike } = ctx
  const ally = rescue(a, allies, t)
  a.riplashUntil = t + riplashRange / hookSpeed
  function impact(target, time) {
    a.riplashUntil = time
    if (target === ally) {
      travel(ally, a, gap(a, ally))
      a.cd.alternative = Math.max(time, a.cd.alternative - 0.6 * s.cooldown)
      a.mana = Math.min(a.stats.mana, a.mana + 0.6 * s.cost)
      creditAid(a, ally, 'rescue')
      log(a, 'Riplash rescued the chosen ally')
      return
    }
    if (effects.blocked(target, time)) return
    const movable = canDisplace(target, time)
    strike(target, time)
    if (!movable || !target.hp) return
    // The export gives no reel duration. Resolve the pull at contact,
    // including an interrupted jump or channel, without an extra stun.
    if (interruptChannel(target, time)) log(a, 'Interrupted an enemy channel')
    target.airborne = target.hoverUntil = time
    travel(target, a, gap(a, target))
    effects.immobilize(a, target, time)
    log(a, 'Hook pulled target into range')
  }
  // Only a selected rescue teammate is eligible. An enemy can intercept
  // the rescue before the ally, denying both refunds.
  lineProjectile(
    {
      ...ctx,
      b: ally ?? b,
      enemies: ally ? [ally, ...enemies] : enemies,
      defenders: enemies,
      strike: impact,
    },
    riplashRange,
    hookSpeed,
    hookRadius,
    true,
  )
}

function chains({ a, b, s, t, slot, area, roll, effects, strike, lock, repeat }) {
  const skewer = slot === 'ultimate'
  const chained = []
  // Approximate both forward swings with half of the usual melee area.
  const dir = facing(a, b)
  for (const x of roll() ? area(a, meleeReach) : []) {
    if (airborne(x, t) || projection(a, dir, x) < 0 || effects.blocked(x, t)) continue
    if (skewer) chained.push({ x, cc: x.ccUntil, halt: x.haltedUntil ?? 0 })
    else {
      // Reprisal must lose its immunity before Shock Therapy silences.
      // Keep the depleted shield reference for its break effect.
      if (x.reprisal) x.reprisal.amount = 0
      x.shields = []
    }
    lock(x, t)
    strike(x, t)
  }
  if (!skewer) return
  const duration = s.control.duration[0]
  function release(time) {
    // Preserve pre-existing holds and any longer control applied later.
    for (const { x, cc, halt } of chained) {
      if (x.ccUntil === t + duration) x.ccUntil = Math.max(time, cc)
      if (x.haltedUntil === t + duration) x.haltedUntil = Math.max(time, halt)
    }
  }
  function finish(time) {
    for (const { x } of chained) if (gap(a, x) <= meleeReach) strike(x, time)
  }
  repeat(1, duration, finish, true, duration, release)
}

export function riktor(ctx) {
  const { a, t, slot, r, strike, area, repeat, rows, effects } = ctx
  if (slot === 'alternative') riplash(ctx)
  else if (slot === 'primary' || slot === 'ultimate') chains(ctx)
  else if (slot === 'secondary') {
    a.fieldUntil = t + 4.5
    effects.protect(a, rows[0].value, a.fieldUntil, a, t)
    speed(a, t, 0.07 + 0.01 * r, 4.5)
    repeat(9, 0.5, (time) => {
      for (const x of area(a, 550, time)) strike(x, time, rows[1], 1 / 9)
    })
  } else return false
  return true
}
