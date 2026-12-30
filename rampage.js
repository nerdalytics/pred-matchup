import { line } from './hero-support.js'
import { active, log, refund, slow, speed, value } from './hero-timing.js'
import { bonusHealth } from './item-helpers.js'
import { rumbleReduction } from './loadout.js'
import { canDisplace, gap, travel } from './position.js'
import { shieldBlocks } from './steel.js'

// Use the simulator's usual 900-unit leap and estimate throwing reach from
// Rock & Awe's cap. The 65% extension and 320/375 hitboxes are from the kit
// and patch 1.12 respectively. Treat those hitboxes as radii.
export const boulderReach = 4000
export const rumbleRadius = 500
const enraged = (a, t) => a.p.conditions.behemoth || a.behemothUntil > t
export const pounceReach = (a, t) => (enraged(a, t) ? 1485 : 900)
const pounceRadius = (a, t) => (enraged(a, t) ? 375 : 320)

function throwBoulder(ctx, time) {
  const { a, b, enemies, roll, strike, lock, rows } = ctx
  if (!active(b, time) || gap(a, b) > boulderReach || !roll()) return
  // Shatter on the first hero. Estimate a 100-unit projectile radius.
  let target = b
  for (const x of line(ctx, b, time, 100)) {
    if ((x.x - a.x) * (b.x - a.x) + (x.y - a.y) * (b.y - a.y) < 0) continue
    if (gap(a, x) < gap(a, target)) target = x
  }
  if (shieldBlocks(a, target, time, enemies, 'projectile')) return
  const bonus = a.p.augment === 'rock-awe' ? Math.min(1, gap(a, target) / 4000) : 0
  lock(target, time)
  strike(target, time, rows[0], 1 + bonus)
  if (bonus) log(a, 'Rock & Awe · distance bonus')
}

function boulder(ctx) {
  const { a, b, t, area, repeat } = ctx
  // Only delay a ranged stun if the next leap can shatter it on a group.
  if (
    enraged(a, t) ||
    a.rootUntil > t ||
    a.debuff.ground ||
    a.cd.alternative > t ||
    gap(a, b) > pounceReach(a, t) ||
    !a.spells.some((s) => s.slot === 'alternative' && s.cost <= a.mana) ||
    area(b, pounceRadius(a, t)).length < 2
  )
    return throwBoulder(ctx, t)
  const held = { t, lock: ctx.lock, strike: ctx.strike }
  a.boulder = held
  log(a, 'Boulder Throw · carrying for Pounce')
  // Give Pounce the normal 0.75s cast interval. If the leap falls through,
  // release when control permits, or drop the boulder after five seconds.
  repeat(40, 0.125, (time) => {
    if (a.boulder !== held) return false
    const disabled = !active(a, time) || a.airborne > time || a.ccUntil > time || a.silenceUntil > time
    if (time < t + 5 && (disabled || time <= t + 0.75)) return
    a.boulder = null
    if (!disabled) throwBoulder(ctx, time)
    return false
  })
}

function pounce({ a, b, t, area, roll, strike }) {
  const origin = { x: a.x, y: a.y }
  const held = a.boulder
  a.boulder = null
  travel(a, b, pounceReach(a, t))
  if (!roll()) return
  // Both abilities land at one point but keep their own spell effects.
  // Estimate a short 150-unit launch away from the impact center.
  for (const x of area(a, pounceRadius(a, t))) {
    const damaged = strike(x, t)
    if (held && t <= held.t + 5 && x.hp) {
      held.lock(x, t)
      held.strike(x, t)
    }
    if (damaged && x.hp && canDisplace(x, t)) travel(x, gap(a, x) ? a : origin, -150)
  }
}

function rumble({ a, t, area, effects, repeat, roll, strike, rows }) {
  if (a.behemothUntil > t && !a.p.conditions.behemoth) refund(a, 'secondary', t, rumbleReduction)
  const rumbling = a.p.augment === 'the-rumbling'
  if (rumbling) slow(a, t, 0.6, 0.8)
  repeat(2, 0.25, (time) => {
    // Patch 1.12.4 adds 0.4% of bonus HP in percentage points before
    // converting the 40% base slow to a fraction (1,000 bonus HP → 44%).
    const amount = Math.min(1, (40 + 0.004 * bonusHealth(a)) / 100)
    for (const x of area(a, rumbleRadius, time)) {
      if (!roll() || effects.blocked(x, time)) continue
      slow(x, time, amount, 1.5)
      if (strike(x, time, rows[0], 0.5) && rumbling) {
        a.cd.secondary = time
        log(a, 'The Rumbling · cooldown refunded')
      }
    }
  })
}

function behemoth({ a, t, r, repeat, area, effects }) {
  a.behemothUntil = t + 10
  if (a.p.augment === 'tiny-titan') {
    a.tinyTitanUntil = t + 10
    a.tinyTitanSpeed = value(a, a, 'Total attack speed bonus (%)') / 100
    log(a, 'Tiny Titan · speed and vulnerability')
  }
  if (!a.p.conditions.behemoth) {
    const health = value(a, a, 'Temporary maximum health')
    const power = value(a, a, 'Power from health')
    a.max += health
    a.hp += health
    if (a.rumblePower) a.heroPower += value(a, a, 'Power from health') - power
    // Expire the bonus even if a revival cancels the queued healing ticks.
    a.maxChanges ??= []
    a.maxChanges.push({ until: t + 10, amount: -health })
    log(a, 'Behemoth increased maximum health')
  }
  speed(a, t, value(a, a, 'Movement speed (%)') / 100, 10)
  repeat(10, 1, (time) => {
    const nearby = area(a, 1000, time).length
    effects.heal(a, a.max * (0.015 * r + 0.03 * nearby), time, a)
  })
}

export function rampage(ctx) {
  if (ctx.slot === 'primary') boulder(ctx)
  else if (ctx.slot === 'alternative') pounce(ctx)
  else if (ctx.slot === 'secondary') rumble(ctx)
  else behemoth(ctx)
  return true
}
