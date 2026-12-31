import { spendCharge } from './cooldowns.js'
import { belica } from './belica.js'
import { lineTempo } from './line-tempo.js'
import { cleanse, commitUnstoppable } from './cc.js'
import { hitsPerCast } from './fight-profile.js'
import { grux } from './grux.js'
import { rally, transfer } from './hero-events.js'
import { active, control, field, log, schedule, slow, speed, value } from './hero-timing.js'
import { rampage } from './rampage.js'
import { riktor } from './riktor.js'
import { canDisplace, facing, gap, inPath, projection, travel } from './position.js'
import { sevarog } from './sevarog.js'
import { steel } from './steel.js'

const point = (x) => ({ x: x.x, y: x.y })

function ikra({ a, b, t, slot, r, roll, strike, area, effects, allies, repeat, lock }) {
  const tree = a.p.eternal
  if (slot === 'secondary') {
    const bubble = point(b)
    for (const x of area(bubble, 520)) slow(x, t, 0.2, 1.1)
    const gloom = a.p.augment === 'the-gloom'
    const radius = (time) => 520 * (1 + (gloom ? 0.25 * Math.min(1, (time - t) / 3) : 0))
    if (gloom) {
      for (const x of allies)
        if (x.hp && gap(x, bubble) <= 520) {
          // Combat breaks camouflage at the next attack or cast.
          x.hidden = Math.max(x.hidden ?? 0, Math.min(x.next ?? t + 0.75, t + 0.75))
        }
      log(a, 'The Gloom · expanding camouflage')
    }
    a.pop = (target, time) => {
      if (gap(bubble, target) > radius(time)) return false
      a.pop = null
      const boosted = time - t >= 1.1
      const row = field(a, boosted ? 'Amplified burst' : 'Early burst')
      for (const x of area(bubble, radius(time), time))
        if (strike(x, time, row) && boosted) slow(x, time, 0.35 + 0.05 * r, 1)
      if (['pilow', 'lotus', 'exarch'].includes(tree)) {
        for (const ally of allies)
          if (gap(ally, bubble) <= radius(time))
            effects.heal(ally, value(a, ally, 'Divine bubble healing'), time, a)
      }
      a.mana = Math.min(a.stats.mana, a.mana + 30)
      log(a, boosted ? 'Amplified bubble burst' : 'Early bubble burst')
      return true
    }
  } else if (slot === 'alternative') {
    if (roll()) {
      a.pop?.(b, t)
      strike(b, t)
    }
  } else if (slot === 'primary') {
    if (roll()) {
      const movable = canDisplace(b, t)
      lock(b, t)
      const dealt = strike(b, t)
      if (dealt && a.p.augment === 'undertow') {
        a.cd.primary = Math.max(t, a.cd.primary - 1.5)
        if (!movable) return true
        repeat(10, 0.125, (time) => {
          if (!(b.ccUntil > time) || !b.hp) return false
          if (canDisplace(b, time)) travel(b, a, 0.125 * b.stats.movementSpeed)
        })
        log(a, 'Undertow · suspended pull')
      }
      if (['knell', 'krix', 'idrisil'].includes(tree)) effects.heal(a, dealt, t, a)
    }
  } else
    repeat(
      1,
      1,
      (time) => {
        if (roll()) {
          lock(b, time)
          strike(b, time)
        }
      },
      true,
    )
  return true
}

function kaelen({ a, b, t, s, slot, repeat, roll, area, strike, lock, effects, rows, allies, criticalHit }) {
  const frost = field(a, 'Frostbite tick')
  function frostbite(x, time, factor = 1) {
    if (effects.blocked(x, time)) return
    x.frostbite = time + 1
    // Keep the stronger impact slow while the patch continues to deal damage.
    const remaining = x.slowDuration ? (x.slowUntil - time) / x.slowDuration : 1
    if (!(x.slowUntil > time && x.slow * remaining > 0.12)) slow(x, time, 0.12, 1)
    if (!(x.frostTick > time)) {
      x.frostTick = time + 0.5
      strike(x, time, frost, factor)
    }
  }
  if (slot === 'ultimate') {
    const center = point(b)
    const winter = a.p.augment === 'last-winter'
    if (winter) for (const x of allies) if (x.hp && gap(x, center) <= 550) speed(x, t, 0.2, 3)
    repeat(
      1,
      1.5,
      (time) => {
        cleanse(a, time)
        Object.assign(a, center)
        let count = 0
        for (const x of area(center, 550, time))
          if (strike(x, time)) {
            count++
            slow(x, time, 0.6, 1.5)
            if (gap(x, center) <= 250) control(a, x, time, 'root', 1.5, effects.immobilize)
          }
        if (winter) {
          effects.protect(
            a,
            value(a, a, 'Landing shield before hits') + count * value(a, a, 'Extra shield per hero hit'),
            time + 4,
            a,
            time,
          )
          log(a, 'Last Winter · landing shield')
        }
        schedule(
          a,
          time + 0.5,
          (now) => {
            for (const x of area(center, 550, now)) frostbite(x, now, 2)
          },
          14,
          0.5,
        )
      },
      true,
    )
    return true
  }
  const origin = slot === 'primary' ? a : point(b)
  if (slot === 'primary') {
    // Razorstorm continues even when Kaelen himself is stunned.
    a.channelUntil = t + 3.5
    const hunt = a.p.augment === 'relentless-hunt'
    const hits = hitsPerCast(a, s)
    repeat(hits, 3.5 / hits, (time) => {
      for (const x of area(a, 450, time)) criticalHit(x, time)
    })
    if (hunt) log(a, 'Relentless Hunt · extra spin strikes')
  } else if (slot === 'secondary') {
    travel(a, b, 900)
    if (roll()) {
      const frozen = b.frostbite > t
      if (strike(b, t, rows[0], frozen ? 1.75 : 1)) {
        slow(b, t, 0.25, 1.2)
        if (frozen) {
          control(a, b, t, 'root', 1.2, effects.immobilize)
          log(a, 'Frostbite empowered the dash')
        }
      }
    }
  } else if (roll() && !effects.blocked(b, t)) {
    lock(b, t)
    slow(b, t, 0.5, 1.5)
    strike(b, t)
  }
  repeat(
    11,
    0.5,
    (time) => {
      for (const x of area(origin, 400, time)) frostbite(x, time)
    },
    false,
    0,
  )
  return true
}

// Guillotine (73229) crosses all enemies in a straight line. Keep the
// existing 900-unit dash estimate and assume a 150-unit half-width.
export const guillotineRange = 900

function kallari({ a, b, t, slot, roll, strike, rows, enemies, repeat }) {
  if (slot === 'alternative') {
    if (roll() && strike(b, t)) slow(b, t, 0.4, 1)
  } else if (slot === 'primary') {
    speed(a, t, 0.4, 6)
  } else if (slot === 'ultimate') {
    const origin = { x: a.x ?? 0, y: a.y ?? 0 }
    const dir = facing(a, b)
    const aimed = roll()
    const hit = new Set()
    // Patch 1.19 grants CC immunity during the cast. Estimate one tick
    // of windup and two of travel. A miss still commits the dash.
    commitUnstoppable(a, t + 0.375)
    repeat(
      2,
      0.125,
      (time, i) => {
        const step = guillotineRange / 2
        const end = step * i
        a.x = origin.x + dir.x * end
        a.y = origin.y + dir.y * end
        if (!aimed) return
        const contacts = enemies.filter(
          (x) => !hit.has(x) && active(x, time) && inPath(origin, dir, x, end - step, end, 150),
        )
        contacts.sort((x, y) => projection(origin, dir, x) - projection(origin, dir, y))
        for (const x of contacts) {
          hit.add(x)
          strike(x, time, rows[0], 1 + 1.5 * (1 - x.hp / x.max))
        }
      },
      false,
      0.25,
    )
  } else if (active(b, t)) {
    // Shadow Dance locks on to the chosen enemy after the backflip.
    travel(a, b, 900)
    const marked = a.deaths?.get(b) > t + 6.5
    if (strike(b, t, rows[0], marked ? 2 : 1) && marked) log(a, 'Death Mark doubled the dash')
  }
  return true
}
// Use the same estimated radius for the decision to channel and each pulse.
const purgeRadius = 800
export function purgeInRange(a, t) {
  return a.foes.some((x) => active(x, t) && gap(a, x) <= purgeRadius)
}

function kira({ a, b, t, slot, rows, roll, criticalHit, area, effects, repeat }) {
  function bullet(x, time, factor) {
    const { damage, critical } = criticalHit(x, time, rows[0], factor)
    if (damage && slot === 'alternative') effects.onHit(a, x, time, 1, critical)
    return damage
  }
  if (slot === 'secondary') {
    a.glide = Math.min(5, (a.kiraUntil > t ? a.glide : 0) + 1)
    a.kiraUntil = t + 4
    if (a.p.augment === 'lenore') {
      a.ravenAt = t
      log(a, 'Lenore · Nevermore ready')
    }
    travel(a, b, Math.min(rows[0].value, Math.max(0, gap(a, b) - a.range)))
  } else if (slot === 'alternative') {
    if (roll()) bullet(b, t, 1)
  } else if (slot === 'ultimate') {
    slow(a, t, 0.3, 2.5)
    repeat(
      10,
      0.25,
      (time) => {
        for (const x of area(a, purgeRadius, time)) if (bullet(x, time, 0.1)) x.blight = time + 2
      },
      true,
    )
  } else return false
  return true
}

function kwang({ a, b, t, slot, r, area, roll, strike, effects, rows, repeat }) {
  if (slot === 'primary') {
    a.blade = point(b)
    if (!roll()) {
      // Estimate a missed throw just wide of the blade's 375-unit blast.
      // Retrieval must use that location too, even if the target stays put.
      const dir = facing(a, b)
      a.blade.x -= 376 * dir.y
      a.blade.y += 376 * dir.x
    }
    for (const x of area(a.blade, 300)) if (strike(x, t)) control(a, x, t, 'root', 1.45, effects.immobilize)
  } else if (slot === 'alternative') {
    const placed = !!a.blade
    if (!placed) effects.protect(a, value(a, a, 'Shield'), t + 2.5, a, t)
    for (const x of area(a.blade ?? a, placed ? 375 : 550))
      if (strike(x, t, placed ? field(a, 'Blade placed') : rows[0]) && placed)
        log(a, 'Planted blade dealt true damage')
  } else if (slot === 'secondary') {
    travel(a, a.blade ?? b, 900)
    const retrieve = a.blade && gap(a, a.blade) <= 300
    // The dash needs aim, but retrieving the blade strikes everyone around it.
    if (!retrieve && !roll()) return true
    for (const x of area(a, 350))
      if (strike(x, t) && retrieve) control(a, x, t, 'stun', 0.5, effects.immobilize)
    if (retrieve) a.blade = null
  } else {
    // The kit specifies a channel before the teleport. Estimate half a second.
    repeat(
      1,
      0.5,
      (time) => {
        if (a.blade) {
          Object.assign(a, a.blade)
          a.blade = null
        }
        for (const x of area(a, 550, time)) if (strike(x, time)) slow(x, time, 0.4 + 0.1 * r, 2)
      },
      true,
    )
  }
  return true
}

function legion({ a, b, t, slot, r, rows, area, allies, repeat, rng, roll, strike, effects }) {
  if (slot === 'primary') {
    // Aim the payload once. Mine positions determine each later contact.
    if (!roll()) return true
    const center = point(b)
    const hit = new Set()
    // Only the 220-unit spread is documented. Estimate ten positions
    // across the disk with a golden-angle spiral and a seeded rotation.
    // A 180-unit blast keeps the former 400-unit maximum footprint.
    const rotation = rng() * 2 * Math.PI
    // Swapping sides mirrors the formation across the y-axis.
    const direction = a.side ? -1 : 1
    repeat(10, 0.125, (time, i) => {
      const radius = 220 * Math.sqrt((i - 1) / 9)
      const angle = rotation + (10 - i) * Math.PI * (3 - Math.sqrt(5))
      const mine = {
        x: center.x + direction * radius * Math.cos(angle),
        y: center.y + radius * Math.sin(angle),
      }
      for (const x of area(mine, 180, time))
        if (strike(x, time, rows[0], hit.has(x) ? 0.25 : 1)) {
          hit.add(x)
          slow(x, time, 0.4, 1.5)
        }
    })
  } else if (slot === 'secondary') {
    const standard = point(a)
    a.immuneUntil = t + 0.5
    for (const x of area(a, 400)) if (strike(x, t, rows[1]) && canDisplace(x, t)) travel(x, a, -250)
    if (a.p.augment === 'press-the-advantage') {
      rally(a, standard, t, allies)
      return true
    }
    repeat(8, 1, (time) => {
      for (const ally of allies)
        if (ally.hp && gap(ally, standard) <= 1500) {
          effects.heal(ally, rows[0].value, time, a)
          speed(ally, time, 0.08, 1)
        }
    })
    log(a, 'Standard rallied nearby allies')
  } else if (slot === 'ultimate') {
    const beam = point(b)
    repeat(
      18 + 6 * r,
      0.25,
      (time) => {
        const targets = area(beam, 2000, time)
        const follow = targets.includes(b) ? b : targets[0]
        if (follow) travel(beam, follow, 100)
        for (const x of area(beam, 300, time)) strike(x, time)
      },
      false,
      0.75,
    )
  } else return false
  return true
}

function neon({ a, b, t, r, rows, slot, roll, repeat, strike, area, effects }) {
  const boosted = a.threads === 3 || a.overclock > t
  if (slot === 'ultimate') {
    const duration = 8
    const delay = 1
    const tick = 0.125
    speed(a, t, 0.1 + 0.05 * r, duration)
    a.overclock = t + duration
    // Try the recast after one second, waiting out control within the 8s window.
    // A single bomb hits the group. Each target has its own missing-health bonus.
    repeat(
      (duration - delay) / tick,
      tick,
      (time) => {
        if (time >= t + duration || !b.hp) return false
        if (
          !active(a, time) ||
          a.ccUntil > time ||
          a.silenceUntil > time ||
          a.rootUntil > time ||
          a.airborne > time ||
          a.debuff.ground ||
          !active(b, time)
        )
          return
        if (!roll()) return false
        for (const x of area(b, 500, time)) strike(x, time, rows[0], 1 + 0.9 * (1 - x.hp / x.max))
        return false
      },
      false,
      delay,
    )
    return true
  }
  a.threads = boosted ? 0 : (a.threads ?? 0) + 1
  if (slot === 'primary') {
    if (roll()) strike(b, t)
    repeat(boosted ? 2 : 1, 0.375, (time) => {
      if (roll() && strike(b, time, rows[0], 1, 0, 'true') && boosted)
        log(a, 'Overclock added a true damage pulse')
    })
  } else if (slot === 'alternative') {
    travel(a, b, 450)
    a.followUp = t + 3
    if (a.p.augment === 'ghost-in-the-machine') {
      a.hidden = t + 1
      log(a, 'Ghost in the Machine · invisible dash')
    }
  } else {
    if (!roll()) return true
    const center = point(b)
    repeat(1, 0.5, (time) => {
      for (const x of area(center, 475, time))
        if (strike(x, time)) {
          slow(x, time, 0.35, 0.9 + 0.1 * r)
          if (boosted) control(a, x, time, 'stun', 0.9 + 0.1 * r, effects.immobilize)
        }
    })
  }
  return true
}

function renna({ a, b, t, slot, r, repeat, roll, strike, area, rows, effects, lock }) {
  const center = point(b)
  const essence = a.p.conditions?.essence ?? 0
  const healthRatio = Math.floor(essence / 30) / 100
  const extraHits = Math.floor(essence / 50)
  if (slot === 'primary') {
    const communion = a.p.augment === 'communion'
    const radius = (communion ? 600 : 500) * (1 + Math.floor(essence / 10) / 100)
    repeat(8, 0.5, (time) => {
      for (const x of area(center, radius, time)) {
        const lost = strike(x, time, rows[0], 1 / 8)
        if (!lost) continue
        if (communion) x.orb = { owner: a, center, radius, until: time + 0.5, ratio: 0.14 + 0.02 * r }
        if (!communion && x.hp && x.hp / x.max < 0.06 + healthRatio) {
          effects.effect(a, x, x.hp, 'true', time)
          if (!x.hp) log(a, 'Soul Orb executed its target')
        }
        effects.heal(a, lost * (0.14 + 0.02 * r), time, a)
      }
    })
  } else if (slot === 'alternative') {
    if (a.p.augment === 'netherward') {
      effects.protect(a, value(a, a, 'Soulfire shield'), t + 2, a, t)
      log(a, 'Netherward · Soulfire shield')
    }
    const waves = 3 + extraHits
    repeat(waves, 1.5 / waves, (time) => {
      if (roll()) strike(b, time)
    })
  } else if (slot === 'secondary') {
    repeat(
      1,
      1.5,
      (time) => {
        if (roll()) {
          lock(b, time)
          strike(b, time, rows[0], 1, healthRatio * b.hp)
        }
      },
      true,
    )
  } else {
    repeat(
      1,
      1.5,
      (time) => {
        Object.assign(a, center)
        schedule(
          a,
          time + 0.5,
          (now) => {
            for (const x of area(a, 900, now)) strike(x, now)
          },
          10 + extraHits,
          0.5,
        )
      },
      true,
    )
  }
  return true
}

function revenant({ a, b, t, slot, r, roll, strike, repeat, rows, area, rng, effects }) {
  if (slot === 'secondary') {
    if (roll() && strike(b, t)) a.scar = { target: b, until: t + 6, count: 4 }
  } else if (slot === 'primary') {
    const marked = a.scar?.target === b && a.scar.until > t && a.scar.count
    const hits = new Set()
    repeat(
      10,
      0.1,
      (time) => {
        const candidates = area(b, 600, time)
        if (!candidates.length) return false
        const target =
          marked && candidates.includes(b) ? b : candidates[Math.floor(rng() * candidates.length)]
        if (target && strike(target, time, rows[0], hits.has(target) ? 0.1 : 1)) hits.add(target)
      },
      true,
    )
  } else if (slot === 'ultimate') {
    if (active(b, t) && !effects.blocked(b, t)) {
      const share = 0.05 + 0.01 * r
      transfer(a, b, t, share * b.stats.physicalPower, share * (b.stats.magicalPower ?? 0), 4 + r)
      slow(b, t, 0.8, 0.7)
      log(a, 'Nether Realm stole power')
    }
  } else return false
  return true
}

function swanSong({ a, b, t, s, r, enemies, allies, effects, roll, lock, strike, area, repeat }) {
  if (!roll()) return
  // Patch 1.16.4 gives the lantern's reach. Estimate the same half-width
  // as Imperial Lash and resolve the first contact on the cast tick.
  const dir = facing(a, b)
  let target
  for (const x of enemies) {
    if (!active(x, t) || !inPath(a, dir, x, 0, 960, 150)) continue
    if (!target || projection(a, dir, x) < projection(a, dir, target)) target = x
  }
  if (!target || effects.blocked(target, t)) return
  lock(target, t)
  for (const x of area(target, 600)) {
    if (x !== target && !effects.blocked(x, t)) slow(x, t, 0.65, 1)
  }
  // The throw commits Scarlett to the dive. She is still damageable.
  const duration = s.control.duration[0]
  a.airborne = t + duration
  a.immuneUntil = Math.max(a.immuneUntil ?? 0, a.airborne)
  repeat(1, duration, (time) => {
    if (!active(target, time) || a.buff.stasis) return
    Object.assign(a, point(target))
    for (const x of area(target, 600, time)) strike(x, time)
  })

  // Coup de Grâce's healing row is per second after the marked hero dies.
  // Reuse the strike radius as an estimate for the zone.
  if (a.p.augment !== 'coup-de-grace') return
  repeat((6 + 2 * r) * 8, 0.125, (time) => {
    if (target.hp) return
    const center = point(target)
    schedule(
      a,
      time + 1,
      (now) => {
        for (const ally of allies)
          if (ally.hp && gap(ally, center) <= 600)
            effects.heal(ally, value(a, ally, 'Zone healing per second'), now, a)
      },
      5,
      1,
    )
    return false
  })
}

function scarlett(ctx) {
  const { a, b, r, s, slot, rows, roll, strike, area, repeat, criticalHit } = ctx
  if (slot === 'primary') {
    // Estimate two ticks for the short channel. Check the edge on release.
    repeat(
      1,
      0.25,
      (time) => {
        for (const x of area(a, 560, time)) {
          const outer = gap(a, x) > 300
          if (strike(x, time, rows[0], 1, outer ? value(a, x, 'Outer bonus') : 0) && outer) {
            a.cindaraUntil = time + 4
            slow(x, time, 0.375 + 0.025 * r, 1.5)
          }
        }
      },
      true,
    )
  } else if (slot === 'alternative') {
    repeat(hitsPerCast(a, s), 0.25, (time) => {
      if (roll()) criticalHit(b, time)
    })
  } else if (slot === 'ultimate') swanSong(ctx)
  else return false
  return true
}

// Ascend can be confirmed early anywhere within 1,350 units (data/mobility.json).
// Estimate three ticks for a prompt dive, and a 450-unit landing radius.
export const ascendRange = 1350

function serath({ a, b, t, slot, r, rows, area, strike, roll, repeat, effects, lock }) {
  if (slot === 'primary') {
    // Heaven's Fury protects against incoming damage and control as well
    // as new targeting. Preserve any longer immunity from another source.
    const until = t + 1
    const immunity = a.immuneUntil ?? 0
    a.hidden = a.stoneUntil = until
    a.immuneUntil = Math.max(immunity, until)
    const fury = {
      target: b,
      finish(time) {
        Object.assign(a, point(b))
        a.hidden = a.stoneUntil = time
        if (a.immuneUntil === until) a.immuneUntil = Math.max(time, immunity)
        a.fury = null
      },
    }
    a.fury = fury
    const struck = new Set()
    repeat(5, 0.2, (time, i) => {
      if (a.fury !== fury) return false
      if (!b.hp) {
        fury.finish(time)
        return false
      }
      const targets = area(b, 450, time)
      const marked = targets.includes(b) ? b : null
      const target = i === 1 && marked ? b : (targets.find((x) => !struck.has(x)) ?? marked ?? targets[0])
      if (target) {
        const damage = strike(target, time, rows[0], struck.has(target) ? 0.3 : 1)
        struck.add(target)
        if (damage) effects.onHit(a, target, time, 0.35)
      }
      if (i === 5 || !b.hp) fury.finish(time)
    })
  } else if (slot === 'secondary') {
    const landing = point(a)
    travel(landing, b, ascendRange)
    const landed = roll()
    a.airborne = t + 0.375
    repeat(1, 0.375, (time) => {
      if (a.buff.stasis) return
      if (a.airborne !== t + 0.375) return
      Object.assign(a, landing)
      if (!landed) return
      for (const x of area(landing, 450, time)) if (strike(x, time)) lock(x, time)
    })
  } else if (slot === 'alternative') {
    // Chastise resets the basic timer on use. Approximate the wing clap
    // with the forward half of the usual melee ability reach.
    a.next = t
    if (!roll()) return true
    const dir = facing(a, b)
    for (const x of area(a, 550)) {
      if (projection(a, dir, x) < 0 || !strike(x, t)) continue
      slow(x, t, 0.45, 1.5)
      effects.onHit(a, x, t)
    }
  } else if (slot === 'ultimate') {
    a.hasteUntil = a.wingsUntil = t + 7
    a.haste = 20 * r
    speed(a, t, 0.15 + 0.05 * r, 7)
    for (const x of area(a, 550))
      if (strike(x, t)) effects.burn(x, a, 'wings', value(a, x, 'Burn'), t, 2, 'true')
    log(a, 'Infernal Strikes ignited nearby enemies')
  } else return false
  return true
}

function shinbi(ctx) {
  const { a, b, t, slot, roll, repeat, rows, strike, area, effects } = ctx
  if (slot === 'primary') lineTempo(ctx)
  else if (slot === 'secondary') {
    speed(a, t, 0.2, 2.4)
    effects.protect(a, rows[1].value, t + 2.4, a, t)
    repeat(3, 0.8, (time, i) => {
      for (const x of area(a, 500, time)) strike(x, time)
      if (i === 3) effects.protect(a, rows[1].value, time + 2.4, a, time)
    })
  } else if (slot === 'alternative') {
    spendCharge(a, t, 'alternative', 0.75)
    travel(a, b, 900)
    if (roll()) strike(b, t)
  } else if (slot === 'ultimate') {
    const marked = [...a.tracked].filter(([x, until]) => x.hp && until > t)
    a.track = 0
    a.tracked.clear()
    repeat(8, 0.25, (time) => {
      for (const [x] of marked) {
        if (strike(x, time) && !x.hp && !x.revivalAt && !x.reviveAt && a.p.augment === 'encore') {
          a.cd.ultimate = time
          log(a, 'Encore · All Kill reset')
        }
      }
    })
    log(a, 'Eight Track stacks released wolves on marked enemies')
  } else return false
  return true
}

export const combos = {
  steel,
  grux,
  ikra,
  kaelen,
  kallari,
  kira,
  kwang,
  legion,
  'lt-belica': belica,
  neon,
  rampage,
  renna,
  revenant,
  riktor,
  scarlett,
  serath,
  sevarog,
  shinbi,
}
