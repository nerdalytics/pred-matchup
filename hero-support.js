import { terminalBonus } from './basic-on-hit.js'
import { circuitReset, spendCharge } from './cooldowns.js'
import { creditAid } from './aid.js'
import { immobilized, interruptChannel } from './cc.js'
import { blessingPower } from './fight-blessings.js'
import { hitValue } from './fight-profile.js'
import { active, cancelCasts, log, schedule, slow, speed } from './hero-timing.js'
import { lineProjectile } from './line-tempo.js'
import { canDisplace, displace, gap, travel } from './position.js'

// See data/support.md for the pinned ability descriptions and geometry estimates.
const point = (x) => ({ x: x.x ?? 0, y: x.y ?? 0 })
const magic = (a) =>
  (a.stats.magicalPower ?? 0) * (1 + (a.linkPower ?? 0)) +
  (a.itemMagic ?? 0) +
  (a.obeliskPower ?? 0) +
  blessingPower(a, 'magical')
const nearby = (allies, origin, radius, t) => allies.filter((x) => active(x, t) && gap(x, origin) <= radius)
function decay(x, t, amount, duration) {
  x.supportStride = { until: t + duration, amount, duration }
}
export function supportMove(a, t) {
  const stride = a.supportStride
  const pace = stride?.until > t ? 1 + (stride.amount * (stride.until - t)) / stride.duration : 1
  // Mourn's channel penalties end with the cast. Keep a separate enemy
  // slow intact if it is the pull that interrupts Beguile or Abduct.
  if (a.channelUntil > t) {
    if (a.abductChargeUntil === a.channelUntil) return pace * 0.75
    if (a.beguileUntil === a.channelUntil) return pace * 0.7
  }
  return pace
}
export function supportShield(a, t) {
  return a.sentinelUntil > t ? 1 + a.sentinel : 1
}
export function supportHealing(a, t) {
  // Blight is already applied in heal(). Use the stronger anti-heal once.
  const penalty = a.nullifiedUntil > t && !(a.blight > t) ? a.nullified : 0
  return supportShield(a, t) * (1 - penalty)
}
export function supportReduction(a, t) {
  const channel = a.beguileUntil > t && a.channelUntil > t && !(a.ccUntil > t || a.silenceUntil > t)
  const guard = a.guardUntil > t && a.channelUntil > t ? 0.25 : 1
  const iron = a.ironResolve?.until > t ? 1 - a.ironResolve.amount : 1
  return (
    (a.tinyTitanUntil > t ? 1.45 : 1) *
    guard *
    iron *
    (channel ? 0.8 : 1) *
    (a.reversalUntil > t ? 1 - a.reversal : 1)
  )
}
export function supportSpeed(a, t) {
  const steal = a.grip?.until > t ? ((a.grip.caster === a ? 1 : -1) * a.grip.steal) / a.stats.attackSpeed : 0
  return (
    (a.tinyTitanUntil > t ? 1 + a.tinyTitanSpeed : 1) *
    (1 + steal) *
    (a.consecratedUntil > t ? 1 + a.consecrated : 1) *
    (a.desecratedUntil > t ? 1 - a.desecrated : 1)
  )
}
export function supportArmor(b, t, armor, kind) {
  const key = kind === 'physical' ? 'physicalArmor' : 'magicalArmor'
  if (b.contagionUntil > t) armor += 5 + 0.08 * b.stats[key]
  if (b.infectedUntil > t) armor -= 5 + 0.12 * Math.max(0, b.stats[key] - b.base[key])
  return armor
}
export function supportFence(a, t) {
  const ring = a.fence
  if (ring?.until > t && gap(a, ring) > ring.radius) displace(a, ring, gap(a, ring) - ring.radius)
}

export function supportDamage(a, b, t, _kind, slot, lost, effects) {
  if (!lost || !['basic', 'primary', 'secondary', 'alternative', 'ultimate'].includes(slot)) return
  if (a.p.hero === 'zinx' && slot === 'basic' && b.hp && effects) {
    const bonus = terminalBonus(a.p, b.hp / b.max)
    const total = hitValue(a.basics[1], a, b)
    effects.burn(b, a, 'refibrillator', total * (1 + bonus), t, 3, 'magical', Infinity)
    if (bonus) log(a, 'Terminal Treatment · missing health burn')
  }
  if (a.p.hero === 'muriel' && slot !== 'basic') {
    b.nullifiedUntil = t + 4
    b.nullified = a.p.level < 7 ? 0.25 : a.p.level < 13 ? 0.35 : 0.45
  }
  if (a.p.hero !== 'zinx' || a.triageReady > t || a.triageUntil > t) return
  a.triage = (a.triage ?? []).filter((until) => until > t)
  a.triage.push(t + 5)
  if (a.triage.length === 5) {
    a.triage = []
    a.attackSlowUntil = t
    a.triageUntil = t + 5
    a.triageReady = t + [24, 17.5, 11, 4.5][Math.min(3, Math.floor((a.p.level - 1) / 5))]
    decay(a, t, 0.25, 5)
    log(a, 'Triage Protocol')
  }
}
export function supportRevive(b, t) {
  if (b.revivalAt) return true
  if (!(b.revival?.until > t)) return false
  b.revivalAt = t + 2.5
  b.contributors?.clear()
  cancelCasts(b, t)
  b.shields = []
  b.burns = []
  return true
}
export function supportReturn(a, t) {
  if (!a.revivalAt || t < a.revivalAt) return
  const { health, mana, source } = a.revival
  a.hp = Math.min(a.max, health)
  a.mana = Math.min(a.stats.mana, mana)
  a.revivalAt = 0
  a.revival = null
  creditAid(source, a, 'revival')
  log(source, 'Neural Regenesis · resurrection')
}

function zinx({ a, b, t, slot, r, rows, allies, recipient, area, strike, effects, repeat, roll }) {
  if (slot === 'primary') return false // preserve the existing ricochet and refund chain
  if (slot === 'alternative') {
    if (a.p.augment === 'heal-matrix') {
      spendCharge(a, t, 'alternative')
      log(a, 'Heal Matrix · Infuse charge')
    }
    if (recipient) {
      const amount = hitValue(rows[0], a, recipient) * (1 + 0.5 * (1 - recipient.hp / recipient.max))
      effects.heal(recipient, amount * (a.triageUntil > t ? 1 + a.passive.value / 100 : 1), t, a)
      if (a.p.items.includes('everbloom')) recipient.everbloomUntil = t + 2
    }
  } else if (slot === 'secondary') {
    if (!roll()) return true
    const center = point(b)
    function pool(time, row) {
      for (const x of area(center, 280, time)) {
        if (strike(x, time, row)) slow(x, time, 0.4, 1.25)
      }
    }
    pool(t, rows[0])
    repeat(1, 0.75, (time) => pool(time, rows[1]))
    log(a, 'Bad Medicine · radiation pool')
  } else {
    const danger = allies.filter((x) => x.hp > 0 && x.hp < x.max * 0.4)
    const x =
      danger.find((x) => x.index === a.aidFocus) ??
      danger.sort((l, r) => l.hp / l.max - r.hp / r.max)[0] ??
      recipient ??
      a
    const healthRow = (a.formulas ?? rows).find((row) => row.label === 'Resurrection')
    const manaRow = rows.find((row) => row.label === 'Mana restore')
    x.revival = {
      source: a,
      until: t + 4,
      health: healthRow ? hitValue(healthRow, a, x) : 100 + 400 * r + 2.35 * magic(a),
      mana: manaRow ? hitValue(manaRow, a, x) : 100 + 150 * r + 1.1 * magic(a),
    }
    decay(x, t, 0.45, 4)
    log(a, 'Neural Regenesis · revival window')
  }
  return true
}

// Patch 1.8 gives instant reach. Estimate double that at full charge
// because the export (73388) only specifies the one-second growth time.
const instantReach = 875
export const abductRange = 2 * instantReach
const vineSpeed = 5200 // Patch 1.19 also gives a 60-unit radius.

function chargeTime(distance) {
  const charge = Math.min(1, Math.max(0, (distance - instantReach) / (abductRange - instantReach)))
  return Math.ceil(charge * 8) / 8
}

export const abductDelay = (distance) => chargeTime(distance) + distance / vineSpeed

function abduct(ctx) {
  const { a, b, t, s, strike, repeat, effects } = ctx
  const delay = chargeTime(gap(a, b))
  const reach = instantReach + delay * (abductRange - instantReach)
  a.abductChargeUntil = t + delay
  a.abductUntil = t + delay + Math.ceil((8 * reach) / vineSpeed) / 8

  function pull(target, time) {
    a.abductUntil = time
    if (effects.blocked(target, time)) return
    // Dreadful Roots moves Mourn only on terrain contact. An enemy
    // intercepts the vine even if immune to the pull or shielded.
    const movable = canDisplace(target, time)
    slow(target, time, 0.9, 1.25)
    strike(target, time)
    const distance = gap(a, target)
    if (target.hp && distance && movable) {
      interruptChannel(target, time)
      target.airborne = target.hoverUntil = target.highJumpUntil = time
      displace(target, a, distance)
      effects.immobilize(a, target, time)
      log(a, 'Abduct · pull')
    }
  }
  function release(time) {
    lineProjectile({ ...ctx, t: time, strike: pull }, reach, vineSpeed, 60, true)
  }
  function cancel(time) {
    a.abductUntil = a.abductChargeUntil = time
    a.cd.alternative = Math.max(time, a.cd.alternative - 0.5 * s.cooldown)
  }
  if (delay) repeat(1, delay, release, true, delay, cancel)
  else release(t)
}

function contagion({ a, slot, r, rows, allies, enemies, area, strike, effects }, t) {
  const global = slot === 'ultimate'
  const primary = global ? a.spells.find((s) => s.slot === 'primary')?.rows : rows
  if (global) speed(a, t, (a.p.augment === 'nightstalker' ? [70, 120, 200][r - 1] : rows[0].value) / 100, 4)
  if (!primary) return
  const friends = nearby(allies, a, global ? Infinity : 700, t)
  const foes = (global ? enemies.filter((x) => x.hp && !x.buff.stasis) : area(a, 700, t)).filter(
    (x) => !effects.blocked(x, t),
  )
  // Patch 1.9 specifies seven ticks. Apply on contact, then every 0.5s.
  for (const x of friends) x.contagionUntil = t + 3
  for (const x of foes) x.infectedUntil = t + 3
  function pulse(time) {
    for (const x of friends)
      if (x.hp && x.contagionUntil === t + 3) effects.heal(x, hitValue(primary[1], a, x), time, a)
    for (const x of foes) if (x.hp && x.infectedUntil === t + 3) strike(x, time, primary[0])
  }
  pulse(t)
  schedule(a, t + 0.5, pulse, 6, 0.5)
  log(a, global ? 'Eclipse · global Contagion' : 'Contagion · heal and armor shift')
}

function mourn(ctx) {
  const { a, b, t, slot, area, strike, lock, repeat } = ctx
  if (slot === 'primary') {
    contagion(ctx, t)
  } else if (slot === 'ultimate') {
    // Patch 1.12. The channel can be interrupted, the released effects persist.
    repeat(1, 1.08, (time) => contagion(ctx, time), true)
  } else if (slot === 'alternative') {
    abduct(ctx)
  } else if (gap(a, b) <= 250) {
    for (const x of area(a, 250)) {
      strike(x, t)
      lock(x, t)
    }
    log(a, 'Beguile · immediate mesmerize')
  } else {
    a.beguileUntil = t + 1.5
    repeat(
      1,
      1.5,
      (time) => {
        for (const x of area(a, 800, time)) {
          strike(x, time)
          lock(x, time, { rank: 1, control: { kind: 'mesmerize', duration: [1.5] } })
        }
        log(a, 'Beguile · charged mesmerize')
      },
      true,
      1.5,
      (time) => {
        a.beguileUntil = time
      },
    )
  }
  return true
}

function sentinel(a, x, t) {
  x.sentinelUntil = t + 4
  x.sentinel = 0.1 + 0.004 * a.p.level
}
function ground({ a, allies, t, strike, area, effects }, origin, rows) {
  const center = point(origin)
  function pulse(time, i) {
    for (const x of nearby(allies, center, 550, time)) {
      if (i > 0) effects.heal(x, hitValue(rows[1], a, x) / 12, time, a)
      sentinel(a, x, time)
      x.consecratedUntil = Math.min(t + 6, time + 0.5)
      x.consecrated = rows[2].value / 100
    }
    for (const x of area(center, 550, time)) {
      if (effects.blocked(x, time)) continue
      if (i > 0) strike(x, time, rows[0], 1 / 12)
      x.desecratedUntil = Math.min(t + 6, time + 0.5)
      x.desecrated = rows[3].value / 100
    }
  }
  pulse(t, 0)
  schedule(a, t + 0.5, pulse, 12, 0.5)
  log(a, 'Consecrated Ground · attack speed zone')
}
function muriel(ctx) {
  const { a, b, t, slot, r, rows, recipient, allies, area, strike, lock, repeat, effects, roll } = ctx
  if (slot === 'primary') {
    ground(ctx, recipient && recipient !== a ? recipient : b, rows)
  } else if (slot === 'secondary') {
    const x = recipient ?? a
    effects.protect(x, hitValue(rows[0], a, x), t + 4, a, t)
    sentinel(a, x, t)
    decay(x, t, 0.125 + r * 0.025, 4)
    if (a.p.augment === 'circuit-reset') circuitReset(x, t)
    log(a, 'Alacrity · shield and speed')
  } else if (slot === 'alternative') {
    const charged = gap(a, b) > 500
    function release(time) {
      if (!roll() || !active(b, time)) return
      for (const x of line(ctx, b, time, 100)) {
        if (!strike(x, time, rows[0], charged ? 1.4 : 1)) continue
        const duration = 1.15 + 0.05 * r
        if (!charged) slow(x, time, 0.35, duration)
        else {
          lock(x, time, { stun: duration })
          if (a.p.augment === 'essence-nullifier') {
            const burn = Math.min(x.mana, 10 + 0.015 * (r + 1) * x.mana)
            x.mana -= burn
            effects.hit(a, x, burn, 'true', time, slot)
          }
        }
      }
      log(a, charged ? 'Serenity · charged stun' : 'Serenity · slow')
    }
    if (charged) repeat(1, 1.1, release, true)
    else release(t)
  } else {
    const x =
      recipient && recipient !== a
        ? recipient
        : allies.filter((x) => x !== a && x.hp).sort((l, r) => l.hp / l.max - r.hp / r.max)[0]
    if (!x) return true
    effects.protect(x, hitValue(rows[0], a, x), t + 2.5, a, t)
    sentinel(a, x, t)
    x.reversalUntil = t + 2.5
    x.reversal = Math.min(1, 0.2 + 0.0005 * magic(a))
    const primary = a.spells.find((s) => s.slot === 'primary')
    if (a.p.augment === 'sacrosanct' && primary) ground(ctx, x, primary.rows)
    // The 0.6s preparation (patch 0.4) can be interrupted. Model high
    // flight as out of targeting range until landing. Keep the existing
    // estimate of 2,500 units/s and the shield's 2.5s maximum duration.
    const charge = 0.6
    const arrival = t + Math.min(2.5, charge + gap(a, x) / 2500)
    function land(time) {
      if (!x.hp) return
      travel(a, x, gap(a, x))
      for (const target of area(x, 500, time)) {
        strike(target, time, rows[0], 0, 40 + 60 * r + 0.4 * magic(a), 'magical')
        lock(target, time)
      }
      log(a, 'Reversal of Fortune · arrival')
    }
    repeat(
      1,
      charge,
      (time) => {
        if (!x.hp) return
        if (time >= arrival) return land(time)
        a.airborne = a.flightUntil = arrival
        a.hidden = Math.max(a.hidden ?? 0, arrival)
        a.immuneUntil = Math.max(a.immuneUntil ?? 0, arrival)
        log(a, 'Reversal of Fortune · out of reach')
        schedule(a, arrival, land)
      },
      true,
    )
  }
  return true
}

// Project onto the segment from caster to the intended point in the fight plane.
export function line({ a, area }, end, time, width) {
  const distance = gap(a, end)
  if (!distance) return area(end, width, time)
  const dx = (end.x ?? 0) - (a.x ?? 0),
    dy = (end.y ?? 0) - (a.y ?? 0)
  return area(a, distance + width, time).filter((x) => {
    const f = Math.max(
      0,
      Math.min(1, (((x.x ?? 0) - (a.x ?? 0)) * dx + ((x.y ?? 0) - (a.y ?? 0)) * dy) / distance ** 2),
    )
    return gap(x, { x: (a.x ?? 0) + f * dx, y: (a.y ?? 0) + f * dy }) <= width
  })
}

function maco({
  a,
  b,
  t,
  r,
  slot,
  rows,
  recipient,
  healingGem,
  area,
  strike,
  effects,
  allies,
  roll,
  lock,
  repeat,
}) {
  if (slot === 'primary') {
    if (healingGem) {
      for (const x of nearby(allies, recipient, 430, t)) {
        effects.heal(x, hitValue(rows[0], a, x), t, a)
        speed(x, t, rows[2].value / 100, 2.5)
      }
      log(a, 'Maco Gift · healing burst')
    } else if (roll()) for (const x of area(b, 300)) strike(x, t, rows[1])
  } else if (slot === 'secondary') {
    if (!roll()) return true
    const center = point(b)
    travel(a, center, gap(a, b))
    let hits = 0
    for (const x of area(center, 400)) {
      if (effects.blocked(x, t)) continue
      strike(x, t, rows[1])
      hits++
      slow(x, t, rows[2].value / 100, 1.5)
    }
    if (hits) {
      const extra = rows.find((row) => row.label === 'Extra shield per hero')
      effects.protect(a, hitValue(rows[0], a, a) + (extra ? hits * hitValue(extra, a, a) : 0), t + 3.5, a, t)
      if (extra) a.cd.secondary = Math.max(t, a.cd.secondary - 1.5 * hits)
      log(a, 'Maco Fly · impact shield')
    }
  } else if (slot === 'alternative') {
    if (!roll()) return true
    const distance = Math.min(1, gap(a, b) / 2000)
    for (const x of area(b, 300)) {
      strike(x, t, rows[0], a.p.augment === 'longshot' ? 1 + distance : 1)
      lock(x, t, { stun: 0.35 + (0.7 + r * 0.05) * distance })
    }
  } else {
    const center = point(b)
    repeat(
      1,
      1,
      (time) => {
        if (!roll()) return
        for (const x of area(center, 400, time)) {
          strike(x, time, rows[0], 0, 30 + 40 * r + 0.35 * magic(a), 'magical')
          strike(x, time)
          lock(x, time, { stun: 1.5 })
        }
        const field = rows.find((row) => row.label === 'Field heal per 0.25s')
        if (field)
          schedule(
            a,
            time + 0.25,
            (now) => {
              for (const x of nearby(allies, center, 400, now)) effects.heal(x, hitValue(field, a, x), now, a)
            },
            20,
            0.25,
          )
        log(a, 'Maco Strike · charged explosion')
      },
      true,
    )
  }
  return true
}

function dekker(ctx) {
  const { a, b, t, slot, rows, s, recipient, allies, area, strike, lock, roll, effects } = ctx
  if (slot === 'primary') {
    if (!roll()) return true
    let hit = false
    for (const x of line(ctx, b, t, 150)) {
      if (!strike(x, t)) continue
      hit = true
      slow(x, t, 0.325 + 0.025 * s.rank, 1)
    }
    if (hit && a.p.augment === 'photon-efficiency') a.cd.primary -= s.cooldown * 0.15
  } else if (slot === 'alternative') {
    if (!roll()) return true
    let damaged = 0
    for (const x of area(b, 325)) {
      if (strike(x, t)) damaged++
      lock(x, t)
    }
    if (damaged && a.p.augment === 'nothin-but-net') {
      // Entered hits already contribute to the build. New power starts after
      // every target in this explosion has taken damage from the same bomb.
      const gain = 2 * damaged
      a.stasisPower = (a.stasisPower ?? 0) + gain
      a.heroMagic = (a.heroMagic ?? 0) + gain
      log(a, 'Nothin’ But Net · gained magical power')
    }
  } else if (slot === 'secondary') {
    const ring = { ...point(b), radius: 450, until: t + rows[0].value }
    for (const x of area(ring, ring.radius)) if (!effects.blocked(x, t)) x.fence = ring
    log(a, 'Containment Fence · trapped targets')
  } else {
    const shield = rows.find((row) => row.kind === 'shield')
    const center = shield && recipient && recipient !== a ? recipient : b
    if (shield) {
      for (const x of nearby(allies, center, 485, t)) {
        if (a.aidFocus != null && x === a && center !== a) continue
        effects.protect(x, hitValue(shield, a, x), t + 3.5, a, t)
      }
    }
    if (!roll()) return true
    for (const x of area(center, 485)) {
      if (effects.blocked(x, t)) continue
      const centered = immobilized(x, t) && gap(x, center) <= 225
      strike(x, t)
      if (centered) lock(x, t)
      else slow(x, t, 0.5, 1.5)
    }
    log(a, 'Ion Strike · centered stun or slow')
  }
  return true
}

export const supportCasts = { zinx, mourn, muriel, maco, dekker }
