import { blessingLifesteal } from './fight-blessings.js'
import { basicHit, hitsPerCast, hitValue } from './fight-profile.js'
import { line } from './hero-support.js'
import { active, field, log, refund, slow, speed } from './hero-timing.js'
import { canDisplace, displace, facing, gap, projection, travel } from './position.js'
import { shieldBlocks } from './steel.js'

const point = (x) => ({ x: x.x ?? 0, y: x.y ?? 0 })
const ratio = (x) => x.hp / x.max
function haste(a, t, n, seconds) {
  a.haste = n
  a.hasteUntil = t + seconds
}
export function rotationTick(a, t) {
  if (a.trackPosition !== false) {
    a.trail ??= []
    a.trail.push({ ...point(a), t })
    if (a.trail.length > 17) a.trail.shift()
  }
  if (a.grip) {
    const { caster, target } = a.grip
    if (
      a.grip.until <= t ||
      !caster.hp ||
      !target.hp ||
      caster.ccUntil > t ||
      caster.silenceUntil > t ||
      gap(caster, target) > 1600 ||
      target.hidden > t
    ) {
      a.grip.until = Math.min(a.grip.until, t)
      if (target.debuff.grip === a.grip) {
        delete target.debuff.grip
        if (!target.crestExpiry?.ground) delete target.debuff.ground
        if (target.slowUntil === a.grip.end) target.slowUntil = 0
      }
      a.grip = null
    }
  }
}

function stack(a, b, t, count = 1) {
  a.relentless ??= new Map()
  const prior = a.relentless.get(b)
  const stacks = Math.min(8, (prior?.until > t ? prior.stacks : 0) + count)
  a.relentless.set(b, { stacks, until: t + 3 })
  return stacks
}
export function relentless(a, b, t, hit) {
  const extra = a.quiverUntil > t && a.quiverTarget === b && a.followCount === 1
  const n = stack(a, b, t, extra ? 2 : 1)
  hit(a, b, n * hitValue(a.passive, a, b) * (a.volleyUntil > t ? 0.3 : 1), 'physical', t)
}

function sparrow(ctx) {
  const { a, b, t, r, slot, rows, strike, roll, area, repeat, effects } = ctx
  if (slot === 'primary') {
    const center = point(b)
    repeat(8, 2.5 / 8, (time) => {
      for (const x of area(center, 400, time))
        if (strike(x, time, rows[0], 1 / 8)) {
          slow(x, time, rows[1].value / 100, 1)
          stack(a, x, time)
        }
    })
    log(a, 'Hail of Arrows · eight impacts')
  } else if (slot === 'secondary') {
    a.hidden = t + 1.5
    speed(a, t, rows[1].value / 100, 1.5)
    repeat(1, 1.5, (time) => {
      haste(a, time, 20 + 5 * r, 6)
      a.quiverUntil = time + 6
      a.followCount = 0
      log(a, 'Heightened Senses · follow-up arrows')
    })
  } else if (slot === 'alternative') {
    repeat(
      1,
      1,
      (time) => {
        if (!roll()) return
        let first = true
        for (const x of line(ctx, b, time, 75).sort((x, y) => gap(a, x) - gap(a, y))) {
          const prior = a.relentless?.get(x)
          const bonus = prior?.until > time ? prior.stacks * 0.08 : 0
          if (strike(x, time, rows[0], (1 + bonus) * (first ? 1 : 0.6))) stack(a, x, time)
          first = false
        }
      },
      true,
    )
  } else {
    const fury = a.p.augment === 'inner-fury'
    const count = hitsPerCast(a, ctx.s)
    const side = field(a, 'Side arrow')
    a.volleyUntil = t + 3.625
    repeat(
      count,
      3.5 / count,
      (time) => {
        const reach = 1775 * (fury ? 1.1 : 1)
        if (!active(b, time) || gap(a, b) > reach) return
        const center = line(ctx, b, time, 75)
        const sides = area(b, fury ? 600 : 350, time).filter((x) => !center.includes(x) && gap(a, x) <= reach)
        for (const x of [...center, ...sides]) {
          if (!roll()) continue
          const { damage, critical } = ctx.criticalHit(x, time, center.includes(x) ? rows[0] : side)
          if (damage) effects.onHit(a, x, time, 0.3, critical)
        }
      },
      true,
    )
    log(a, 'Inner Fire · piercing volleys')
  }
  return true
}

function terra(ctx) {
  const { a, b, t, s, r, slot, rows, strike, roll, area, repeat, lock, effects } = ctx
  if (slot === 'ultimate') {
    for (const x of area(a, 1650))
      if (!effects.blocked(x, t)) {
        slow(x, t, 0.6, 2)
        x.slowDuration = 2
      }
    if (a.p.augment === 'hersirs-will')
      repeat(2 * (7 + r), 0.5, () => {
        a.hersir = Math.min(5, (a.hersir ?? 0) + 1)
      })
    log(a, 'Unstoppable Force · full Hersir')
    return false // shared cleanse and armor
  }
  const empowered = a.hersir >= 5
  if (empowered) {
    a.hersir = 0
    log(a, 'Hersir · empowered ability')
  }
  if (slot === 'primary') {
    // Ruthless Assault opens with a spin. Estimate a frontal half-circle
    // for the second slash and empowered third strike.
    const dir = facing(a, b)
    repeat(
      empowered ? 3 : 2,
      0.375,
      (time, i) => {
        if (i > 1 && !roll()) return
        let contact = false
        for (const x of area(a, 500, time)) {
          if (i > 1 && projection(a, dir, x) < 0) continue
          if (strike(x, time, rows[0], 1, i === 3 ? hitValue(rows[1], a, x) : 0)) contact = true
        }
        if (contact) a.cd.primary = Math.max(time, a.cd.primary - 0.1 * s.cooldown)
      },
      false,
      0,
    )
  } else if (slot === 'secondary') {
    if (!roll()) return true
    for (const x of line(ctx, b, t, 90)) {
      if (!strike(x, t)) continue
      x.rendUntil = t + 4.5
      x.rend = 0.175 + r * 0.025
      if (empowered) lock(x, t, { rank: 1, control: { kind: 'root', duration: [1.5] } })
      else slow(x, t, 0.4, 1.5)
    }
  } else {
    a.immuneUntil = Math.max(a.immuneUntil ?? 0, t + 1.25)
    if (a.p.augment === 'iron-resolve') a.ironResolve = { until: t + 1.25, amount: 0.225 + 0.025 * r }
    repeat(
      1,
      1.25,
      (time) => {
        if (!roll() || !active(b, time)) return
        travel(a, b, 1550)
        if (gap(a, b) > 100 || effects.blocked(b, time)) return
        strike(b, time, field(a, 'Maximum charge'))
        lock(b, time)
        if (empowered) effects.protect(a, 5 + 60 * (r - 1) + a.max * (0.08 + 0.02 * r), time + 3.5, a, time)
      },
      true,
    )
  }
  return true
}

function infusionCount(a, t) {
  if ((a.infusionUntil ?? (a.arrival ?? 0) + 6) <= t) return 0
  return a.infusionStacks ?? a.p.conditions['augment-the-fey-natural-infusion'] ?? 0
}

// The entered starting stacks already contributed to the profile. Only
// apply the difference, including when that initial buff has expired.
export function infusionCooldown(a, spell, t) {
  const initial = a.p.conditions['augment-the-fey-natural-infusion'] ?? 0
  const stacks = infusionCount(a, t)
  const rating = (a.stats.abilityHaste ?? 0) + (spell.slot === 'ultimate' ? (a.stats.ultimateHaste ?? 0) : 0)
  a.hasteAtCast ??= {}
  a.hasteAtCast[spell.slot] = rating + 10 * (stacks - initial)
  return (spell.cooldown * (100 + rating)) / (100 + a.hasteAtCast[spell.slot])
}

export function growth({ a, b, t, rows, area, repeat, strike, effects, allies }) {
  const center = point(b)
  const healing = rows.find((row) => row.kind === 'heal')
  repeat(4, 0.5, (time, i) => {
    for (const x of area(center, 400, time)) {
      strike(x, time, rows[0], 0.125)
      if (i === 4) {
        const pulled = a.pulled?.get(x) > time && x.ccUntil > time
        if (strike(x, time, rows[0], 0.5) && pulled) log(a, 'Untamed Growth exploded during Fly Trap')
      }
    }
    if (healing)
      for (const x of allies)
        if (x.hp && gap(x, center) <= 400)
          effects.heal(x, hitValue(healing, a, x) * (i === 4 ? 1.25 : 0.25), time, a)
  })
  return { center, until: t + 2 }
}

function fey(ctx) {
  const { a, b, t, s, slot, rows, strike, roll, area, repeat, lock, effects, allies } = ctx
  const center = point(b)
  if (slot === 'primary') {
    const visited = new Set()
    function patch(time) {
      for (const x of area(center, 400, time)) {
        if (visited.has(x)) continue
        visited.add(x)
        if (strike(x, time)) slow(x, time, 0.35, 0.75)
      }
      for (const x of allies) if (x.hp && gap(x, center) <= 400) speed(x, time, 0.12, 0.75)
    }
    patch(t)
    repeat(39, 0.125, patch)
    a.setup = { target: b, until: t + 1, reach: 1400 }
    log(a, 'Bramble Patch · movement zone')
  } else if (slot === 'alternative') {
    a.growth = growth(ctx)
    a.setup = { target: b, until: t + 2, reach: 1400 }
    log(a, 'Untamed Growth · delayed explosion')
  } else if (slot === 'secondary') {
    if (!roll()) return true
    a.nettles ??= new Map()
    const prior = a.nettles.get(b)
    const stacks = prior?.until > t ? prior.stacks : 0
    if (strike(b, t, rows[0], 1 + 0.2 * stacks)) {
      a.mana = Math.min(a.stats.mana, a.mana + s.cost * 0.4)
      a.nettles.set(b, { until: t + 8, stacks: Math.min(stacks + 1, 4) })
      if (a.p.augment === 'natural-infusion') {
        a.infusionStacks = infusionCount(a, t) + 1
        a.infusionUntil = t + 6
        log(a, 'Natural Infusion gained haste')
      }
      if (stacks === 4) log(a, 'Harvest Nettles reached +80% damage')
      log(a, 'Harvest Nettles · refunded mana')
    }
  } else {
    if (!roll()) return true
    // Pull back into the existing plant if it can still catch the target.
    if (
      a.growth?.until > t + s.control.delay &&
      gap(b, a.growth.center) <= 450 &&
      gap(a, a.growth.center) <= 1300
    )
      Object.assign(center, a.growth.center)
    for (const x of area(center, 450)) {
      x.pendingHits ??= []
      x.pendingHits.push({
        at: t + s.control.delay,
        impact(time) {
          if (!active(x, time) || gap(x, center) > 1600 || effects.blocked(x, time)) return
          strike(x, time)
          if (!x.hp) return
          lock(x, time)
          if (!canDisplace(x, time)) return
          if (x.ccUntil > time) {
            a.pulled ??= new Map()
            a.pulled.set(x, x.ccUntil)
          }
          displace(x, center, gap(x, center))
          log(a, 'Fly Trap · delayed pull')
        },
      })
    }
  }
  return true
}

function twinblast(ctx) {
  const { a, b, t, slot, s, rows, strike, roll, area, repeat, effects } = ctx
  if (slot === 'primary') {
    repeat(2, 0.125, (time) => {
      if (!roll()) return
      for (const x of line(ctx, b, time, 60)) {
        if (gap(a, x) > 1350 * (a.p.augment === 'amplified-burst' ? 1.15 : 1)) continue
        if (shieldBlocks(a, x, time, ctx.enemies, 'projectile')) continue
        if (strike(x, time, rows[0], 0.5)) effects.onHit(a, x, time, 0.75)
      }
    })
    log(a, 'Vaporize · two piercing projectiles')
  } else if (slot === 'alternative') {
    const cap = a.p.augment === 'grenadier' ? 3 : 2
    if (a.restock == null || a.restock <= t) {
      a.grenades = cap
      a.restock = t + s.cooldown
    }
    a.grenades--
    a.cd.alternative = a.grenades ? t : a.restock
    if (roll() && !shieldBlocks(a, b, t, ctx.enemies, 'projectile'))
      for (const x of area(b, 300)) if (strike(x, t)) slow(x, t, 0.4, 1)
  } else if (slot === 'secondary') {
    travel(a, b, gap(a, b) < 800 ? -400 : 400)
    if (a.p.augment === 'grenadier' && a.grenades < 3) {
      a.grenades++
      if (a.grenades === 3) a.restock = undefined
      a.cd.alternative = t
    }
    log(a, 'Rocket Dash · reposition')
  } else {
    const count = hitsPerCast(a, s)
    repeat(
      count,
      3 / count,
      (time, i) => {
        if (!b.hp) return false
        if (!active(b, time) || gap(a, b) > 1800 || !roll()) return
        if (shieldBlocks(a, b, time, ctx.enemies, 'projectile')) return
        if (a.p.augment === 'spray-n-pray' && i > 1 && i % 5 !== 0 && !roll()) return
        ctx.criticalHit(b, time)
      },
      true,
    )
    log(a, 'Ventilate · automatic burst')
  }
  return true
}
function valmont({ a, b, t, r, s, slot, rows, strike, roll, area, repeat, effects }) {
  if (slot === 'primary') {
    repeat(5, 0.15, (time) => {
      if (!roll()) return
      for (const x of area(b, 350, time))
        strike(x, time, rows[0], a.p.augment === 'rupturing-fangs' ? 0.8 * (1 + 0.85 * (1 - ratio(x))) : 1)
    })
    log(a, 'Rupture · five blades')
  } else if (slot === 'secondary') {
    if (roll() && strike(b, t)) haste(a, t, 15 + 5 * r, 4)
  } else if (slot === 'alternative') {
    if (!roll() || effects.blocked(b, t)) return true
    const split = a.p.augment === 'vein-splitter'
    const targets = split ? area(b, 800) : [b]
    const grip = { target: b, caster: a, until: t + 3, end: t + 3, steal: 5 + 5 * r }
    a.grip = b.grip = grip
    if (!split && !(b.immuneUntil > t)) {
      b.debuff.grip = grip
      b.debuff.ground = true
      b.debuffUntil = Math.max(t + 3, b.debuffUntil ?? 0)
    }
    for (const x of targets) if (!effects.blocked(x, t)) slow(x, t, 0.25, 3)
    repeat(6, 0.5, (time) => {
      if (grip.until < time || !b.hp || gap(a, b) > 1600) return false
      for (const x of targets) if (active(x, time)) strike(x, time, rows[0], (x === b ? 1 : 0.8) / 6)
    })
    log(a, 'Arterial Grip · attack speed steal')
  } else {
    // One escalating payment per second, up to three distinct hero targets.
    function wave(time, i) {
      const cost = s.cost + 5 * i
      const targets = area(a, 1100, time)
        .sort((x, y) => gap(a, x) - gap(a, y))
        .slice(0, 3)
      if (!targets.length || (i && a.mana < cost)) return false
      if (i) a.mana -= cost
      for (const x of targets) if (strike(x, time)) effects.heal(a, hitValue(rows[1], a, a), time, a)
      a.cd.ultimate = time + s.cooldown
    }
    if (wave(t, 0) !== false) repeat(60, 1, wave)
    log(a, 'Exsanguinate · bat swarms')
  }
  return true
}

export const snipeRange = 2600
const markDuration = 3.5

// Keep the cast window free for a marked shot and its refund. Falling
// through to shoot() still checks range, attack speed, aim and control.
export function wraithReady(a, s, b, t, distance) {
  if (!b.hp || distance > snipeRange) return false
  if (s.slot === 'alternative') return true
  if (a.snipe?.target === b && a.snipe.until > t) return false
  if (s.slot === 'ultimate') return distance <= 1450 + 100 * s.rank
  if (distance > a.range) return false
  if (s.slot === 'primary') {
    const shot = a.spells.find((x) => x.slot === 'alternative')
    if (!shot) return true
    // At low mana prefer a single ready snipe. Otherwise time the
    // grenade so the next shot can still use the mark.
    if (a.mana < s.cost + shot.cost) return a.cd.alternative > t
    // A cooldown ending between the last two ticks is already too late.
    return (a.cd.alternative ?? 0) <= t + markDuration - 0.125
  }
  return true
}

function wraith(ctx) {
  const { a, b, t, r, s, slot, rows, strike, roll, area, allies, effects, repeat } = ctx
  if (slot === 'primary') {
    if (!roll()) return true
    a.nanites ??= new Map()
    const targets = new Set([...line(ctx, b, t, 70), ...area(b, 325)])
    for (const x of targets)
      if (!shieldBlocks(a, x, t, ctx.enemies, 'projectile') && strike(x, t)) {
        slow(x, t, 0.4, 1.5)
        a.nanites.set(x, t + markDuration)
      }
    if (a.nanites.get(b) > t && b.hp && a.spells.some((x) => x.slot === 'alternative' && x.cost <= a.mana))
      a.snipe = { target: b, until: a.nanites.get(b) }
  } else if (slot === 'alternative') {
    const prior = a.snipe
    a.snipe = null
    if (!roll() || gap(a, b) > snipeRange) return true
    // Peekaboo pierces. Knock, Knock! hits the first hero in the line.
    let target = b
    for (const x of line(ctx, b, t, 45)) if (gap(a, x) < gap(a, target)) target = x
    if (shieldBlocks(a, target, t, ctx.enemies, 'projectile')) return true
    const marked = a.nanites?.get(target) > t
    const damage = strike(target, t)
    if (damage) {
      effects.heal(a, (damage * blessingLifesteal(a, t)) / 100, t, a)
      if (prior?.target === target && prior.shots != null)
        log(
          a,
          a.shots > prior.shots ? 'Knock Knock · basic attacks between snipes' : 'Knock Knock · second snipe',
        )
      if (marked) {
        a.nanites.delete(target)
        if (a.detonation && strike(target, t, a.detonation)) log(a, 'Knock Knock detonated mark')
      }
      if (marked || !target.hp) {
        refund(a, slot, t, 0.75)
        a.mana = Math.min(a.stats.mana, a.mana + 0.35 * s.cost)
        // Include the first simulation tick at or after the refunded deadline.
        if (target.hp && a.mana >= s.cost)
          a.snipe = { target, until: a.cd.alternative + 0.125, shots: a.shots }
        log(a, 'Knock Knock · cooldown and mana refund')
      }
    }
  } else if (slot === 'secondary') {
    repeat(1, 0.375, (time) => {
      for (const x of allies)
        if (x === a || (a.p.augment === 'illusionist' && gap(a, x) <= 800)) {
          // The combat loop treats hidden actors as unable to attack. Break
          // camouflage as soon as the next close-range shot is ready.
          x.hidden = Math.min(time + 3, Math.max(time + 0.125, x.next ?? time + 3))
          speed(x, time, rows[0].value / 100, 3)
        }
      log(a, 'Surprise · camouflage')
    })
  } else {
    if (gap(a, b) > 1450 + 100 * r || effects.blocked(b, t)) return true
    const position = b.trail?.find((x) => x.t >= t - 2) ?? point(b)
    repeat(1, 1.5, (time) => {
      if (!b.hp || b.immuneUntil > time || b.buff.stasis) return
      b.x = position.x
      b.y = position.y
      log(a, 'Back It Up · position rewind')
    })
  }
  return true
}

export function windBarrier(a, b, t, hit) {
  if (b.whipUntil > t) {
    hit(b, a, basicHit(a, b), 'physical', t)
    b.deflected?.(t)
    log(b, 'Backlash · reflected ranged attack')
    return true
  }
  if (b.galeUntil > t) {
    log(b, 'Quelling Gale · stopped ranged attack')
    return true
  }
  return false
}
function yin({ a, b, t, slot, rows, effects, area, roll, strike, repeat }) {
  if (slot === 'primary') {
    travel(a, b, 1350)
    if (gap(a, b) <= 100 && roll() && strike(b, t)) {
      a.storm = Math.min(6, (a.stormUntil > t ? a.storm : 0) + 2)
      a.stormUntil = t + 3
      slow(b, t, 0.9, 1)
      log(a, 'Lash Kick · Rising Storm')
    }
  } else if (slot === 'alternative') {
    a.whipUntil = t + 0.8
    if (a.p.augment === 'energy-transfer')
      a.deflected = (time) => {
        effects.protect(a, hitValue(rows[1], a, a), time + 3, a, time)
        speed(a, time, 0.2, 2)
      }
    for (const x of area(a, 500)) if (strike(x, t) && canDisplace(x, t)) displace(x, a, -300)
  } else if (slot === 'secondary') {
    a.lashUntil = t + (a.p.augment === 'storm-of-salvation' ? 7 : 6)
    log(a, 'Windburn · cleaving attacks')
  } else {
    a.galeUntil = t + 5
    speed(a, t, 0.1, 5)
    repeat(
      40,
      0.125,
      (time) => {
        for (const x of area(a, 500, time)) slow(x, time, rows[0].value / 100, 0.125)
      },
      false,
      0,
    )
    log(a, 'Quelling Gale · wind field')
  }
  return true
}

function zarus({ a, b, t, slot, rows, area, repeat, roll, strike, lock, effects }) {
  if (slot === 'primary') {
    a.guardUntil = t + 1.5
    repeat(
      1,
      1.5,
      (time) => {
        if (!roll()) return
        for (const x of area(a, 550, time)) {
          strike(x, time, rows[0], 2.5)
          lock(x, time)
        }
        log(a, 'Barrier · charged stun')
      },
      true,
    )
  } else if (slot === 'alternative') {
    const thrust = gap(a, b) <= 550
    // Master of Spears already starts at 1.5 times the thrust duration.
    if (thrust) refund(a, slot, t, a.p.augment === 'master-of-spears' ? 1 / 3 : 0.6)
    if (gap(a, b) <= 2100 && roll()) strike(b, t, rows[0], (thrust ? 0.85 : 1) * (ratio(b) < 0.2 ? 1.8 : 1))
  } else if (slot === 'secondary') {
    travel(a, b, 400)
    speed(a, t, 0.2, 1)
    haste(a, t, rows[0].value, 3.5)
  } else {
    if (effects.blocked(b, t)) return true
    travel(a, b, gap(a, b))
    a.rival = b
    a.gladiatorUntil = t + 5
    const ring = { ...point(b), radius: 840, until: t + 4 }
    for (const x of area(ring, ring.radius)) x.fence = ring
    strike(b, t)
    log(a, 'Coliseum · trapped targets')
  }
  return true
}

export const rotations = { sparrow, terra, 'the-fey': fey, twinblast, valmont, wraith, yin, zarus }
