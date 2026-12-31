import { creditAid } from './aid.js'
import { awaken, updatePact } from './akeron.js'
import { hellfireCount, hellfireFactor } from './akeron-scaling.js'
import { argus } from './argus.js'
import { commitUnstoppable, interruptChannel } from './cc.js'
import { hitValue } from './fight-profile.js'
import { active, control, field, log, refund, schedule, slow, speed, value } from './hero-timing.js'
import { bonusPower, magic } from './item-helpers.js'
import { lineProjectile } from './line-tempo.js'
import { canDisplace, displace, facing, gap, inPath, moveTo, projection, travel } from './position.js'

// Entered conditional modifiers already affect the profile's rows.
const dynamic = (a, id) => a.p.augment === id && !a.p.conditions[`augment-${a.p.hero}-${id}-active`]
const closest = (a, targets) =>
  targets.reduce((best, x) => (!best || gap(a, x) < gap(a, best) ? x : best), null)

export const vineRadius = 800
// Patch 1.13 gives the reach. Estimate the same half-width as Bull Rush.
export const lashRange = 1300
const lashHalfWidth = 150
const thornbushRadius = 550
// Eventide uses the estimated ranged ability reach. Its width and speed come from 1.19.
export const eventideReach = 1200
// Torn Space scales by rank (1.9). Black Hole's damage radius rose in
// 1.12. Use the same radius for the pull and check it again on each tick.
export const tornSpaceReach = (rank) => 725 + 75 * rank
export const blackHoleRadius = 950

// Both bushes stay at the original impact location. Estimate the same
// 550-unit radius for Seeds of Dominion and Queen's Garden.
function thornbush({ t, r, slot, area, strike, repeat, rows, effects }, origin) {
  const center = { x: origin.x, y: origin.y }
  const seed = slot === 'alternative'
  const damage = seed ? rows[1].value : 1 + 3 * r
  const amount = seed ? 0.1 : 0.3 + 0.05 * r
  const positions = new Map()
  function observe(time) {
    for (const x of positions.keys())
      if (!active(x, time) || gap(center, x) > thornbushRadius) positions.delete(x)
    for (const x of area(center, thornbushRadius, time)) {
      if (effects.blocked(x, time)) continue
      if (!(x.slowUntil > time && x.slow > amount)) slow(x, time, amount, seed ? 1 : 0.125)
      const last = positions.get(x)
      const distance = last ? last.remaining + gap(last, x) : 0
      positions.set(x, { x: x.x, y: x.y, remaining: distance % 35 })
      if (distance >= 35) strike(x, time, rows[0], 0, Math.floor(distance / 35) * damage, 'true')
    }
  }
  observe(t)
  // Patch 1.13 specifies a four-second bush for Seeds and eight for Garden.
  repeat(seed ? 32 : 64, 0.125, observe)
}

function imperialLash(ctx) {
  const { a, b, t, slot, area, roll, strike, lock, effects } = ctx
  if (!roll()) return
  const dir = facing(a, b)
  const line = area(a, lashRange)
    .filter((x) => inPath(a, dir, x, 0, lashRange, lashHalfWidth))
    .sort((x, y) => projection(a, dir, x) - projection(a, dir, y))
  let farthest
  for (const x of line) {
    if (effects.blocked(x, t)) continue
    lock(x, t)
    strike(x, t)
    farthest = x
  }
  if (!farthest || !a.hp || a.rootUntil > t || a.debuff.ground) return
  // The sword roots everyone it hits. Only Adele moves.
  travel(a, farthest, gap(a, farthest))
  if (a.p.augment === 'seeds-of-dominion') {
    refund(a, slot, t, 0.1)
    thornbush(ctx, farthest)
  }
}

// Handlers replace the generic cast only for the slots they model. Shared
// damage, per-target effects, armor, ward checks and healing stay in context.
function adele(ctx) {
  const { a, t, s, slot, r, area, strike, lock, repeat, rows, effects, allies } = ctx
  if (slot === 'primary') {
    for (const x of area(a, 550)) {
      lock(x, t)
      strike(x, t)
      strike(x, t)
      strike(x, t, rows[1])
    }
  } else if (slot === 'ultimate') {
    const slam = { ...s, interrupts: true }
    for (const x of area(a, thornbushRadius)) {
      if (effects.blocked(x, t)) continue
      // The initial slam grounds flying enemies without a horizontal pull.
      if (canDisplace(x, t)) x.airborne = x.hoverUntil = x.highJumpUntil = t
      lock(x, t, slam)
      strike(x, t)
    }
    thornbush(ctx, a)
  } else if (slot === 'alternative') {
    imperialLash(ctx)
  } else if (slot === 'secondary') {
    a.vineUntil = t + 4.5
    a.vineDefense = 0.175 + 0.025 * r
    const tether = (origin, count, factor) => {
      const vines = new Set(area(origin, vineRadius))
      repeat(count, 0.5, (time) => {
        if (!origin.hp) return false
        for (const x of vines) {
          if (!active(x, time) || gap(origin, x) > 1000) {
            vines.delete(x)
            continue
          }
          if (strike(x, time, rows[0], factor)) log(a, 'Vine held through a pulse')
        }
      })
    }
    tether(a, 9, 1)
    if (a.p.augment === 'court-of-roses') {
      const ally = closest(
        a,
        allies.filter((x) => x !== a && active(x, t)),
      )
      if (ally) {
        // This barrier reduces damage. It adds no shield HP and must not
        // trigger equipment that requires a heal or a shield grant.
        creditAid(a, ally, 'barrier')
        ally.vineDefense = 0.2
        ally.vineUntil = t + 5
        tether(ally, 10, 0.75)
        log(a, 'Court of Roses protected the nearest ally')
      }
    }
  } else return false
  return true
}

function akeron({ a, b, t, r, rows, slot, roll, area, repeat, strike, lock, effects }) {
  updatePact(a, t)
  const awakened = a.pact?.awakenedUntil > t
  if (slot === 'primary') {
    const count = hellfireCount(rows[1].value, awakened)
    let hits = 0
    repeat(count, 0.15, (time, i) => {
      if (!active(b, time)) return false
      // hellfireCount includes one extra homing shot at the acquired target.
      if ((i === count || roll()) && strike(b, time, rows[0], hellfireFactor(hits))) {
        slow(b, time, 0.07 * Math.min(5, ++hits), 1)
        if (hits === 5) log(a, 'Fireballs reached maximum slow')
      }
    })
  } else if (slot === 'secondary' && awakened) {
    if (roll()) {
      lock(b, t, { control: { kind: 'root', duration: [1.5] }, rank: 1 })
      strike(b, t)
    }
  } else if (slot === 'alternative') {
    if (roll())
      for (const x of area(b, 320)) {
        if (!strike(x, t, rows[0], gap(a, x) < 300 ? 1.35 : 1)) continue
        if (awakened) {
          x.mawShred = 0.125 + 0.025 * r
          x.mawUntil = t + 5
          log(a, 'Awakened Crushing Maw reduced both armors')
        }
        effects.heal(a, hitValue(rows[1], a, a) * (x.hp ? 1 : 3), t, a)
      }
  } else if (slot === 'ultimate') {
    slow(a, t, 0.35, 3)
    const bitten = new Set()
    repeat(
      12,
      0.25,
      (time) => {
        for (const x of area(a, 550, time)) {
          // The pinned perk describes a 275% increase, applied to the
          // ordinary tick before mitigation. The push replaces the bite.
          if (a.p.augment === 'roar-of-torment') {
            if (strike(x, time, rows[0], 3.75) && canDisplace(x, time)) displace(x, a, -90)
            continue
          }
          if (bitten.has(x) || !strike(x, time) || !x.hp) continue
          if (canDisplace(x, time)) displace(x, a, 90)
          if (gap(a, x) > 120) continue
          bitten.add(x)
          const damage = strike(x, time, rows[1])
          const recovery = (a.max - a.hp) * (0.015 + 0.01 * r) + (0.3 + 0.1 * r) * damage
          log(a, 'Pull reached a bite')
          // Infer per-point scaling from 1.8 and the later changes to the
          // two ratios. See the patch chain in data/hero-interactions.md.
          const threshold = (10 + 0.03 * bonusPower(a) + 0.02 * magic(a)) / 100
          const execute = x.hp > 0 && x.hp < x.max * threshold
          if (execute) strike(x, time, rows[1], 0, x.hp, 'true')
          if (execute && !x.hp) {
            awaken(a, time)
            a.max += 75 + 25 * r
            log(a, 'Consume execution increased maximum health')
            effects.heal(a, 2.5 * recovery, time, a)
          } else effects.heal(a, recovery, time, a)
        }
      },
      true,
    )
  } else return false
  return true
}

// Ursine Burst has a published 1,500-unit reach. Kingslayer uses the
// default dash estimate. Resolve the first contact along the aimed line.
export const grabReach = (hero) => (hero === 'boris' ? 1500 : 900)

function grabUltimate({ a, b, t, roll, enemies, effects, area, strike, rows, r, repeat }) {
  const boris = a.p.hero === 'boris'
  const reach = grabReach(a.p.hero)
  const dir = facing(a, b)
  const start = { x: a.x, y: a.y }
  const aimed = roll()
  // The cards give no windup or hang times. Treat the committed dash
  // and slam as unstoppable, while still allowing damage to the caster.
  // Cover the contact tick regardless of which fighter updates first.
  commitUnstoppable(a, t + 0.375)
  repeat(1, 0.25, (time) => {
    let target
    let distance = reach
    if (aimed)
      for (const x of enemies) {
        if (!active(x, time) || !inPath(start, dir, x, 0, distance, 150)) continue
        target = x
        distance = projection(start, dir, x)
      }
    moveTo(a, { x: start.x + dir.x * distance, y: start.y + dir.y * distance })
    if (!target || effects.blocked(target, time)) return
    const duration = boris ? 0.625 : 1
    commitUnstoppable(a, time + duration)
    if (canDisplace(target, time)) control(a, target, time, 'suspend', duration, effects.immobilize)
    const center = { x: a.x, y: a.y }
    const bonus = Math.max(0, target.max - target.base.health) * (0.15 + 0.15 * r)
    if (boris) {
      schedule(a, time + duration, (now) => {
        for (const x of area(center, 350, now))
          if (strike(x, now, rows[0], 1, bonus)) slow(x, now, 0.75, 1.25)
      })
    } else {
      schedule(
        a,
        time + 0.125,
        (now, i) => {
          strike(target, now)
          if (i === 8) for (const x of area(center, 350, now)) strike(x, now, rows[1])
        },
        8,
        0.125,
      )
    }
  })
}

function bayle(ctx) {
  const { a, b, t, slot, r, roll, strike, repeat, rows, effects, area } = ctx
  if (slot === 'primary') {
    let landed = 0
    repeat(
      3,
      0.35,
      (time, i) => {
        if (roll() && strike(b, time)) landed++
        else return
        if (i === 3) control(a, b, time, 'stun', 1, effects.immobilize)
        if (landed === 3) {
          log(a, 'Third slash opened a bleed')
          effects.burn(b, a, 'bayle', 6 * hitValue(rows[1], a, b), time, 3, 'physical')
        }
      },
      true,
    )
  } else if (slot === 'secondary') {
    a.howl = { until: t + 5, loss: 0, ratio: 0.05 + 0.05 * r, power: rows[1].value, vamp: 6 + 2 * r }
    for (const x of area(a, 550)) if (strike(x, t)) slow(x, t, 0.4, 1.5)
  } else if (slot === 'ultimate') grabUltimate(ctx)
  else return false
  return true
}

function boris(ctx) {
  const { a, b, t, r, slot, roll, rows, area, strike, repeat, lock, effects } = ctx
  if (slot === 'primary') {
    a.scent = b
    a.scentUntil = t + 8
    speed(a, t, rows[0].value / 100, 8)
  } else if (slot === 'alternative') {
    travel(a, b, 900)
    for (let i = 0; i < 2; i++) {
      const apex = dynamic(a, 'apex-hunter') && b.hp < b.max * 0.2
      if (roll() && strike(b, t, rows[0], apex ? 1.7 : 1)) effects.onHit(a, b, t, 1)
    }
  } else if (slot === 'secondary') {
    a.barrierUntil = t + 2.5
    a.barrierDefense = 0.17 + 0.03 * r
    repeat(1, 2.5, (time) => {
      for (const x of area(a, 550, time)) {
        lock(x, time, {
          ...a.spells.find((s) => s.slot === 'secondary'),
          control: { kind: 'fear', duration: [1.4] },
        })
        strike(x, time)
      }
    })
  } else grabUltimate(ctx)
  return true
}

// Don't swap into a second enemy or close the gap to a fleeing target.
function saferShadow(a, shadow, enemies, time) {
  let here = Infinity
  let there = Infinity
  for (const x of enemies) {
    if (!active(x, time)) continue
    here = Math.min(here, gap(a, x))
    there = Math.min(there, gap(shadow, x))
  }
  return there > here
}

function countess(ctx) {
  const { a, b, t, slot, rows, roll, strike, lock, repeat, effects, area } = ctx
  if (slot === 'secondary') lineProjectile(ctx, eventideReach, 2500, 125 / 2)
  else if (slot === 'ultimate') {
    if (active(b, t) && !effects.blocked(b, t)) {
      const hold = { other: b.ccUntil, until: t + 0.75 }
      const enhanced = a.hemorrhage?.get(b) > t
      travel(a, b, gap(a, b))
      lock(b, t)
      if (b.ccUntil > hold.other) b.feastHold = hold
      repeat(
        1,
        0.75,
        (time) => {
          if (b.feastHold === hold) b.feastHold = null
          // The scaling row already includes 5% of target max health.
          const lost = strike(b, time, rows[0], enhanced ? 1.5 : 1)
          if (lost && enhanced) {
            effects.heal(a, lost, time, a)
            log(a, 'Feast healed from Haemorrhage')
          }
        },
        true,
        0.75,
        (time) => {
          if (b.feastHold !== hold) return
          b.feastHold = null
          if (b.ccUntil === hold.until) b.ccUntil = Math.max(time, hold.other)
        },
      )
    }
  } else if (slot === 'primary') {
    const shadow = { x: a.x, y: a.y }
    // Aim the dash once. Model a misplaced long dash as stopping just
    // short of contact. The landing point determines every hit and slow.
    const distance = gap(a, b)
    const radius = 350
    const travelDistance = distance <= radius || roll() ? distance : Math.max(0, distance - radius - 1)
    travel(a, b, travelDistance)
    for (const x of area(a, radius)) if (strike(x, t)) slow(x, t, 0.35, 1.5)
    // Choose the return as an escape. The 35% threshold is a tactical
    // preference, not an activation condition imposed by Shadow Slip.
    repeat(27, 0.125, (time) => {
      if (time >= t + 3.5) return false
      if (
        a.hp > a.max * 0.35 ||
        !active(a, time) ||
        a.castReady > time ||
        a.channelUntil > time ||
        a.ccUntil > time ||
        a.silenceUntil > time ||
        a.rootUntil > time ||
        a.airborne > time ||
        a.debuff.ground ||
        !gap(a, shadow) ||
        !saferShadow(a, shadow, ctx.enemies, time)
      )
        return
      const departure = { x: a.x, y: a.y }
      travel(a, shadow, gap(a, shadow))
      // Give the escape time to work while both close-range skills recover.
      a.shadowRetreat = time + 1.5
      log(a, 'Shadow Slip returned to the starting position')
      if (a.p.augment === 'shadow-echo') {
        for (const x of area(departure, 350, time))
          if (strike(x, time)) log(a, 'Shadow Echo hit at the departure point')
      }
      return false
    })
  } else if (slot === 'alternative') {
    const targets = area(a, 550)
    const isolated = dynamic(a, 'sanguine-slash') && targets.length === 1
    const healing = 5.5 * hitValue(rows[1], a, a) * (isolated ? 1.5 : 1)
    for (const x of targets) if (strike(x, t, rows[0], isolated ? 1.2 : 1)) effects.heal(a, healing, t, a)
  } else return false
  return true
}

function crunch({ a, b, t, s, slot, roll, strike, lock, effects }) {
  const skill = slot === 'ultimate' ? a.lastCombo : s
  if (!skill) return true
  if (slot === 'ultimate') log(a, 'Re-Crunch repeated an ability')
  else a.lastCombo = s
  const enhanced = a.turbo === 2 && a.turboUntil > t
  a.turbo = enhanced ? 0 : (a.turboUntil > t ? a.turbo : 0) + 1
  a.turboUntil = t + 10
  a.punch = true
  if (skill.slot === 'alternative') {
    // 1.19 explicitly names Forward Crunch as a dash that completes
    // through CC received in windup. Estimate two ticks of preparation.
    const until = t + 0.25
    a.rushUntil = until
    schedule(
      a,
      until,
      (time) => {
        if (!roll() || !active(b, time) || effects.blocked(b, time)) return
        travel(a, b, 900 * (a.p.augment === 'lunge-crunch' ? 1.15 : 1))
        lock(b, time, skill)
        if (enhanced && canDisplace(b, time)) displace(b, a, -300)
        strike(b, time, skill.rows[0])
        if (enhanced) log(a, 'Turbo empowered a cast')
      },
      1,
      0,
      { until, slot: skill.slot },
    )
    return true
  }
  // Right Crunch normally jabs forward. Turbo replaces the jab with
  // an uppercut on nearby enemies, including when Re-Crunch repeats it.
  const uppercut = enhanced && skill.slot === 'secondary'
  if (uppercut ? !active(b, t) || gap(a, b) > 550 : !roll()) return true
  if (effects.blocked(b, t)) return true
  if (skill.slot === 'secondary') {
    slow(b, t, 0.5, 1)
    if (enhanced) control(a, b, t, 'stun', 1, effects.immobilize)
  }
  const falcon = uppercut && a.p.augment === 'falcon-crunch'
  if (falcon && a.airborne > t && a.cd.secondary > t) a.cd.secondary += (a.cd.secondary - t) * 0.25
  strike(b, t, enhanced && skill.slot === 'primary' ? field(a, 'Empowered') : skill.rows[0], falcon ? 1.2 : 1)
  if (enhanced) log(a, 'Turbo empowered a cast')
  return true
}

function drongo({ a, b, t, r, slot, roll, strike, repeat, effects, area, lock, allies }) {
  if (slot === 'secondary') {
    a.radsUntil = t + 4
    a.hasteUntil = t + 4
    a.haste = 17.5 + 2.5 * r
  } else if (slot === 'primary') {
    const center = { x: b.x, y: b.y }
    // Patch 1.19 specifies the explosion only. Gas and Smog Therapy
    // still share the estimated lingering radius.
    const gasRadius = 350
    if (roll())
      for (const x of area(center, 375)) {
        lock(x, t)
        strike(x, t)
      }
    const therapy = field(a, 'Full cloud healing')
    repeat(10, 0.3, (time) => {
      if (therapy)
        for (const x of allies)
          if (x.hp && gap(x, center) <= gasRadius) effects.heal(x, hitValue(therapy, a, x) / 10, time, a)
      for (const x of area(center, gasRadius, time))
        if (!effects.blocked(x, time))
          effects.burn(x, a, 'drongo', hitValue(a.passive, a, x), time, 3, 'physical')
    })
  } else if (slot === 'alternative') {
    const pass = (time) => {
      if (!active(b, time) || !roll() || !strike(b, time)) return false
      slow(b, time, 0.325 + 0.025 * r, 1.5)
      return true
    }
    pass(t)
    repeat(1, 0.6, (time) => {
      if (pass(time)) log(a, 'Boomerang hit on return')
    })
  } else if (slot === 'ultimate') {
    // Patch 1.19 restores recoil on the ground and gives the 1,550 reach.
    // Estimate a 60-degree cone, a 300-unit push and one tick of immunity.
    const dir = facing(a, b)
    const aimed = roll()
    a.immuneUntil = Math.max(a.immuneUntil ?? 0, t + 0.125)
    for (const x of area(a, 1550)) {
      if (!aimed || projection(a, dir, x) < gap(a, x) * Math.cos(Math.PI / 6) || effects.blocked(x, t))
        continue
      const movable = canDisplace(x, t)
      strike(x, t)
      if (!movable || !x.hp) continue
      if (interruptChannel(x, t)) log(a, 'Interrupted an enemy channel')
      displace(x, a, -300)
      effects.immobilize(a, x, t)
    }
    // The last published self-knockback was 800 units (0.6).
    moveTo(a, { x: (a.x ?? 0) - 800 * dir.x, y: (a.y ?? 0) - 800 * dir.y })
  } else return false
  return true
}

function faith({ a, b, t, slot, r, rows, area, allies, roll, strike, lock, repeat, effects, recipient }) {
  if (slot === 'secondary') {
    if (recipient)
      repeat(
        7,
        0.2,
        (time, i) => {
          if (!recipient.hp) return false
          effects.heal(recipient, rows[0].value / 7, time, a)
          if (i === 7) {
            effects.heal(recipient, rows[1].value, time, a)
            speed(a, time, 0.4, 1.5)
            speed(recipient, time, 0.4, 1.5)
            log(a, 'Heal channel completed')
          }
        },
        true,
      )
  } else if (slot === 'ultimate') {
    speed(a, t, 0.12 + 0.08 * r, 5.5)
    for (const x of area(a, 550)) {
      lock(x, t)
      strike(x, t)
    }
    for (const ally of allies) if (gap(a, ally) <= 1000) effects.heal(ally, rows[1].value, t, a)
    repeat(11, 0.5, (time) => {
      for (const ally of allies) if (gap(a, ally) <= 1000) effects.heal(ally, rows[2].value / 11, time, a)
    })
  } else if (slot === 'alternative') {
    const center = { x: b.x, y: b.y }
    const weaken = (x, time, first = false) => {
      slow(x, time, 0.325 + 0.025 * r, first ? 1.5 : 1)
      x.tomeUntil = time + (first ? 1.75 : 1)
      x.tome = 0.05 + 0.01 * r
    }
    const expand = (start) => {
      schedule(
        a,
        start + 0.5,
        (time, i) => {
          for (const x of area(center, 70 * i, time)) if (strike(x, time, rows[1])) weaken(x, time)
        },
        5,
        0.5,
      )
    }
    const impact = roll()
    if (impact && strike(b, t)) weaken(b, t, true)
    if (impact || a.p.augment !== 'book-buddy') expand(t)
    else {
      // Approximate a miss one detection radius beyond the aim point.
      // Book speed is unpublished, so use Faith's unbuffed movement speed.
      displace(center, a, -300)
      const lifetime = [6, 7, 8, 10, 15][r - 1]
      let target
      let deadline
      repeat((lifetime + 2.5) * 8, 0.125, (time) => {
        if (!deadline && time >= t + lifetime) return false
        if (!target || !active(target, time)) target = closest(center, area(center, 300, time))
        if (target) {
          deadline ??= time + 2.5
          displace(center, target, 0.125 * a.base.movementSpeed)
        }
        if ((target && !gap(center, target)) || time >= deadline) {
          // A missed cast has no impact hit. Start exactly one field.
          expand(time)
          log(a, 'Book Buddy expanded a missed Sacred Tome')
          return false
        }
      })
    }
  } else return false
  return true
}

export function canExecute(a, b) {
  return b.hp > 0 && b.hp < value(a, b, 'Execute threshold')
}

function feng({ a, b, t, slot, area, enemies, roll, strike, effects, rows }) {
  if (slot === 'primary') a.fengWard = t + 1.5
  else if (slot === 'alternative') {
    // Reaping Dash hits each enemy once, along its path or at the landing.
    // Estimate a 200-unit-wide path and a slightly wider 150-unit end radius.
    const { along, across, length, dx, dy } = castLine(a, b)
    const exiting = a.swept === b && a.sweepUntil > t && length <= 550 && !canExecute(a, b)
    const reach = exiting ? 900 : Math.min(length, 900)
    if (exiting) {
      // Dash through the slowed opponent. Do not Blink straight back in
      // during cast recovery. A newly available execution ends the pause.
      moveTo(a, { x: a.x + reach * dx, y: (a.y ?? 0) + reach * dy })
      a.dashExitUntil = t + 0.75
      log(a, 'Reaping Dash · disengaged after Hamstring')
    } else travel(a, b, reach)
    a.swept = null
    if (roll())
      for (const x of enemies) {
        if (!active(x, t)) continue
        const distance = along(x)
        const inPath = distance >= 0 && distance <= reach && across(x) <= 100
        if (inPath || gap(a, x) <= 150) strike(x, t)
      }
  } else if (slot === 'secondary') {
    for (let i = 0; i < 2; i++) {
      const hits = area(a, 550).filter((x) => !effects.blocked(x, t))
      for (const x of hits)
        if (strike(x, t, rows[0], 1, hits.length === 1 ? value(a, x, 'Extra when isolated') : 0)) {
          slow(x, t, 0.4, 1.25)
          if (a.style === 'auto' && !a.tower && x === b) {
            a.swept = b
            a.sweepUntil = t + 1.25
          }
          if (hits.length === 1) log(a, 'Isolated glaive hit')
        }
    }
  } else if (slot === 'ultimate') {
    // Use the simulator's estimated cast reach. Patch 1.4 gives 200 width.
    if (!roll()) return true
    const { along, across } = castLine(a, b)
    for (const x of enemies) {
      const distance = along(x)
      if (!active(x, t) || distance < 0 || distance > 550 || across(x) > 100 || effects.blocked(x, t))
        continue
      if (canExecute(a, x)) {
        // Only a credited kill unlocks the recast. Neural Regenesis can
        // prevent death even though the strike takes the target to 0 HP.
        a.shatterTarget = x
        strike(x, t, rows[0], 0, x.hp, 'true')
        a.shatterTarget = null
      } else strike(x, t)
    }
  } else return false
  return true
}

// Project a hero onto the cast's fixed line. Moving Gadget after release
// must not swivel the gate or change the mine's original landing point.
function castLine(a, b) {
  const x = a.x ?? 0
  const y = a.y ?? 0
  const length = gap(a, b)
  const dx = length ? (b.x - x) / length : a.side ? -1 : 1
  const dy = length ? (b.y - y) / length : 0
  return {
    along: (p) => ((p.x ?? 0) - x) * dx + ((p.y ?? 0) - y) * dy,
    across: (p) => Math.abs(((p.x ?? 0) - x) * dy - ((p.y ?? 0) - y) * dx),
    dx,
    dy,
    length,
  }
}

function securityGate({ a, b, t, allies, enemies, repeat, roll, lock, strike }) {
  const { along, across } = castLine(a, b)
  const aimed = roll()
  const previous = new Map()
  const hit = new Set()
  // The gate travels for 1.2s, then stays in place. Compare successive
  // signed distances so that both the gate and the hero can move in a tick.
  let depth = 0
  repeat(
    20,
    0.125,
    (time) => {
      const next = 1750 * Math.min(1, (time - t - 0.2) / 1.2)
      function crossed(p) {
        const position = along(p)
        const before = previous.get(p) ?? position - depth
        const after = position - next
        previous.set(p, after)
        return active(p, time) && before * after <= 0 && (before !== 0 || depth === 0) && across(p) <= 200
      }
      for (const ally of allies) {
        if (!crossed(ally)) continue
        ally.supportStride = { until: time + 2.5, amount: 0.5, duration: 2.5 }
        if (ally !== a) log(a, 'Security Gate sped up an ally')
      }
      for (const x of enemies) {
        if (!aimed || hit.has(x) || !crossed(x)) continue
        hit.add(x)
        const until = x.rootUntil ?? 0
        lock(x, time)
        strike(x, time)
        if (x.rootUntil > until) log(a, 'Security Gate rooted an enemy')
      }
      depth = next
    },
    false,
    0.2,
  )
}

function stickyMine({ a, b, t, allies, enemies, roll, strike, rows, area }) {
  if (!roll()) return
  const line = castLine(a, b)
  const landing = { x: b.x, y: b.y }
  schedule(a, t + 0.2, (time) => {
    // The first hero on the projectile path takes priority over units
    // inside the larger landing footprint. Only heroes exist in a fight.
    let target
    let nearest = line.length
    for (const x of enemies) {
      if (!active(x, time) || line.across(x) > 75) continue
      const along = line.along(x)
      if (along < 0 || along > nearest) continue
      nearest = along
      target = x
    }
    target ??= closest(
      landing,
      [...enemies, ...allies].filter((x) => active(x, time) && gap(x, landing) <= 240),
    )
    const mine = { target, boosted: allies.includes(target) }
    if (target && !mine.boosted) {
      a.mine = mine
      a.gadgetFocus = { target, until: t + 2.7 }
      log(a, 'Sticky Mine attached to an enemy')
    }
    schedule(a, t + 2.7, (impact) => {
      if (a.mine === mine) a.mine = null
      const radius = 350 * (a.p.augment === 'blast-zone' ? 1.35 : 1)
      for (const x of area(target ?? landing, radius, impact)) {
        const row = mine.boosted ? field(a, 'Empowered mine') : rows[0]
        if (strike(x, impact, row) && mine.boosted)
          log(
            a,
            allies.includes(target) ? 'Ally attachment empowered Sticky Mine' : 'Basic empowered Sticky Mine',
          )
      }
    })
  })
}

function gadget(ctx) {
  const { a, b, slot, t, repeat, roll, strike, rows, area } = ctx
  if (slot === 'primary') stickyMine(ctx)
  else if (slot === 'secondary') securityGate(ctx)
  else if (slot === 'ultimate' || slot === 'alternative') {
    if (!roll()) return true
    const dome = slot === 'ultimate'
    if (!dome) a.gadgetFocus = { target: b, until: t + 2.5 }
    const center = { x: b.x, y: b.y }
    const n = dome ? 10 : 5
    repeat(n, 0.5, (time, i) => {
      if (!dome) {
        // Estimate the droid's unreported pursuit speed from Gadget's
        // base movement. Reacquire on each pulse after a dash or death.
        const target = closest(center, area(center, a.range, time))
        if (target)
          displace(center, target, 0.5 * a.base.movementSpeed * (a.p.augment === 'auto-lock-amp' ? 1.2 : 1))
      }
      const radius = dome ? 500 + 75 * Math.min(i, 4) : 300
      for (const x of area(center, radius, time)) {
        if (!strike(x, time, rows[0], 1 / n)) continue
        const amount = dome ? 0.5 : 0.3
        if (!(x.slowUntil > time && x.slow > amount)) slow(x, time, amount, dome ? 0.5 : 1)
        if (dome) {
          x.tesla = Math.min(10, (x.teslaUntil > time ? x.tesla : 0) + 1)
          x.teslaUntil = time + 3
          if (x.rootUntil > time) log(a, 'Tesla Dome hit a rooted enemy')
          if (x.tesla > 1) log(a, 'Tesla Dome stacked armor shred')
        } else if (x.slowUntil > time && x.slow === amount && !x.buff.slowImmune && !(x.immuneUntil > time))
          log(a, 'Seek and Destroy slowed an enemy')
      }
    })
  } else return false
  return true
}

function gideon({ a, b, t, r, slot, area, roll, strike, rows, effects }) {
  if (slot === 'ultimate') {
    const center = { x: a.x, y: a.y }
    if (a.p.augment === 'abyssal-mantle') effects.protect(a, value(a, a, 'Cast shield'), t + 4, a, t)
    schedule(
      a,
      t + 0.25,
      (time) => {
        for (const x of area(center, blackHoleRadius, time))
          if (strike(x, time, rows[0], 1 / 14) && canDisplace(x, time)) {
            displace(x, center, 70)
            log(a, 'Black Hole pulled a hero')
          }
      },
      14,
      0.25,
      { until: t + 2.75, slot },
    )
  } else if (slot === 'secondary') {
    travel(a, b, tornSpaceReach(r))
    a.portalMana = rows[0].value
    a.portalUntil = t + 8
  } else {
    const bonus = a.portalUntil > t ? a.portalMana : 0
    const comet = slot === 'alternative'
    if (comet) refund(a, slot, t, 1 - 1 / (1 + ((a.stats.mana ?? 0) + bonus) / 10000))
    if (roll())
      for (const x of area(b, 350)) {
        const centerBonus = !comet && x === b ? value(a, x, 'Center hit bonus') : 0
        if (strike(x, t, rows[0], 1, centerBonus + bonus * (comet ? 0.02 : 0.05)) && comet)
          slow(x, t, 0.4, 1.5)
      }
  }
  return true
}

function greystone({ a, b, t, r, slot, rows, area, repeat, strike, effects, roll }) {
  if (slot === 'primary') {
    repeat(8, 0.5, (time) => {
      const targets = area(a, 550, time)
      const nearest = dynamic(a, 'close-cut') ? closest(a, targets) : null
      for (const x of targets)
        if (strike(x, time, rows[0], (x === nearest ? 1.2 : 1) / 8)) {
          x.whirl = Math.min(4, (x.whirlUntil > time ? x.whirl : 0) + 1)
          x.whirlUntil = time + 4
          x.whirlShred = x.whirl * (0.03 + 0.01 * r)
        }
    })
  } else if (slot === 'secondary') a.flameSword = { row: rows[0], until: t + 5 }
  else if (slot === 'alternative') {
    travel(a, b, gap(a, b))
    let landed = false
    if (roll()) for (const x of area(a, 350)) if (strike(x, t)) landed = true
    if (landed) {
      refund(a, slot, t, 0.3)
      speed(a, t, 0.25, 2.5)
    }
  } else if (slot === 'ultimate') {
    const missing = 1 - a.hp / a.max
    const amount = (0.12 + 0.02 * r) * a.max * (1 + 1.5 * missing)
    // 1.4.5 cleanses on cast. 1.19 protects the heal even if Tainted Charm reapplies Blight.
    effects.clearAntiHeal(a)
    a.stoneUntil = t + 2.5
    a.hidden = a.stoneUntil
    repeat(1, 2.5, (time) => {
      effects.heal(a, amount, time, a, { ignoreAntiHeal: true })
      for (const x of area(a, 550 * (a.p.augment === 'imperial-soul' ? 1.2 : 1), time)) strike(x, time)
      log(a, 'Stone form restored health')
    })
  } else return false
  return true
}

function iggy({ a, b, t, r, slot, area, repeat, roll, strike, rows }) {
  const fire = (x, time, row, factor = 1, extra = 0) => {
    if (!strike(x, time, row, factor, extra)) return
    if (slot === 'alternative' && row === rows[0] && a.p.augment === 'hold-this')
      a.molotovBonus = (a.molotovBonus ?? 0) + 5
    const oil = a.slick?.get(x)
    if (oil?.until > time) {
      // Refresh the end time without postponing the next tick every
      // time a turret or Molotov connects. Track each target separately.
      a.ignitions ??= new Map()
      const old = a.ignitions.get(x)
      if (old) {
        old.until = time + 3
        old.stacks = oil.stacks
      } else {
        const ignition = { until: time + 3, stacks: oil.stacks }
        a.ignitions.set(x, ignition)
        const tick = (now) => {
          if (now <= ignition.until && x.hp) strike(x, now, a.passive, ignition.stacks)
          if (now + 1 <= ignition.until && x.hp) schedule(a, now + 1, tick)
          else a.ignitions.delete(x)
        }
        schedule(a, time + 1, tick)
      }
      log(a, 'Fire ignited Slick')
    }
    if (a.oil?.until > time && gap(a.oil, x) <= 350 && !a.oil.burning) {
      const pool = a.oil
      pool.burning = true
      pool.until = time + 5
      schedule(
        a,
        time + 0.5,
        (now) => {
          for (const y of area(pool, 350, now)) strike(y, now, pool.row)
        },
        10,
        0.5,
      )
      log(a, 'Oil pool ignited')
    }
  }
  if (slot === 'primary') {
    const turret = { x: a.x, y: a.y }
    a.turrets ??= []
    a.turrets.push(turret)
    if (a.turrets.length > (a.p.augment === 'turret-maniac' ? 4 : 3)) a.turrets.shift()
    // A 1 s base cadence is an estimate. All simulated targets are
    // heroes, so firing grants the listed 40% attack speed bonus.
    const shoot = (time) => {
      if (!a.turrets.includes(turret)) return
      const choices = area(turret, 1500, time)
      const target = choices.includes(a.redirect) ? a.redirect : choices.includes(b) ? b : choices[0]
      if (target) fire(target, time, rows[0])
      turret.next += target || a.infernoUntil > time ? 1 / 1.4 : 1
      schedule(a, turret.next, shoot)
    }
    turret.next = t + 1
    schedule(a, turret.next, shoot)
  } else if (slot === 'secondary') {
    if (roll() && strike(b, t)) slow(b, t, 0.25 + 0.05 * r, 5)
    a.oil = { x: b.x, y: b.y, row: rows[1], until: t + 5 }
  } else if (slot === 'alternative') {
    const center = { x: b.x, y: b.y }
    if (a.p.augment === 'hold-this') a.molotovBonus ??= 5 * (a.p.conditions.molotovHits ?? 0)
    if (roll()) fire(b, t, rows[0], 1, a.molotovBonus ?? 0)
    repeat(5, 0.5, (time) => {
      for (const x of area(center, 350, time)) fire(x, time, rows[1], 0.2)
    })
  } else {
    a.infernoUntil = t + 3
    speed(a, t, 0.15 + 0.05 * r, 3)
    repeat(
      6,
      0.5,
      (time, i) => {
        for (const x of area(a, 550, time)) {
          fire(x, time, rows[1], 1 / 6)
          if (i === 6) fire(x, time, rows[0], 1, value(a, x, 'Final blast bonus'))
        }
      },
      true,
    )
  }
  return true
}

export const abilities = {
  adele,
  akeron,
  argus,
  bayle,
  boris,
  countess,
  crunch,
  drongo,
  faith,
  'feng-mao': feng,
  gadget,
  gideon,
  greystone,
  'iggy-scorch': iggy,
}
