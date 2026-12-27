import { creditAid } from './aid.js'
import { cleanse } from './cc.js'
import { rally, transfer } from './hero-events.js'
import { active, control, field, log, schedule, slow, speed, value } from './hero-timing.js'
import { gap, travel } from './position.js'

const point = (x) => ({ x: x.x, y: x.y })

function grux({ a, t, slot, r, area, roll, strike, effects, lock }) {
  if (slot === 'ultimate') {
    a.haste = value(a, a, 'Attack speed (%)')
    a.hasteUntil = t + 6 + 2 * r
    for (const x of area(a, 550)) lock(x, t)
    return true
  }
  if (slot !== 'alternative') return false
  for (const x of area(a, 450))
    if (roll() && strike(x, t)) {
      effects.heal(a, value(a, x, 'Heal per target'), t, a)
      effects.onHit(a, x, t)
      effects.onHit(a, x, t)
      log(a, 'Double Pain applied two on-hits')
    }
  return true
}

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
      lock(b, t)
      const dealt = strike(b, t)
      if (dealt && a.p.augment === 'undertow') {
        a.cd.primary = Math.max(t, a.cd.primary - 1.5)
        repeat(10, 0.125, (time) => {
          if (!(b.ccUntil > time) || !b.hp || b.immuneUntil > time) return false
          travel(b, a, 0.125 * b.stats.movementSpeed)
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

function kaelen({ a, b, t, slot, repeat, roll, area, strike, effects, rows, allies, rng }) {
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
            for (const x of area(center, 550, now)) {
              x.frostbite = now + 1
              slow(x, now, 0.12, 1)
              if (!(x.frostTick > now)) {
                x.frostTick = now + 0.5
                strike(x, now, field(a, 'Frostbite tick'), 2)
              }
            }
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
    const extra = hunt ? Math.min(10, Math.floor(a.stats.attackSpeed / 20)) : 0
    const hits = 14 + extra
    repeat(hits, 3.5 / hits, (time) => {
      for (const x of area(a, 450, time)) {
        const critical = hunt && rng() * 100 < (a.stats.critChance ?? 0)
        strike(x, time, rows[0], critical ? (a.p.items.includes('imperator') ? 1.8 : 1.5) : 1)
      }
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
  } else if (roll()) strike(b, t)
  const frost = field(a, 'Frostbite tick')
  repeat(
    11,
    0.5,
    (time) => {
      for (const x of area(origin, 400, time)) {
        x.frostbite = time + 1
        slow(x, time, 0.12, 1)
        if (!(x.frostTick > time)) {
          x.frostTick = time + 0.5
          strike(x, time, frost)
        }
      }
    },
    false,
    0,
  )
  return true
}

function kallari({ a, b, t, slot, roll, strike, rows }) {
  if (slot === 'alternative') {
    if (roll() && strike(b, t)) slow(b, t, 0.4, 1)
  } else if (slot === 'primary') {
    speed(a, t, 0.4, 6)
  } else if (roll()) {
    travel(a, b, 900)
    const marked = a.deaths?.get(b) > t + 6.5
    const factor = slot === 'ultimate' ? 1 + 1.5 * (1 - b.hp / b.max) : marked ? 2 : 1
    if (strike(b, t, rows[0], factor) && slot === 'secondary' && marked) log(a, 'Death Mark doubled the dash')
  }
  return true
}
// Use the same estimated radius for the decision to channel and each pulse.
const purgeRadius = 800
export function purgeInRange(a, t) {
  return a.foes.some((x) => active(x, t) && gap(a, x) <= purgeRadius)
}

function kira({ a, b, t, slot, rows, roll, strike, area, effects, repeat, rng }) {
  function bullet(x, time, factor) {
    const chance = (a.stats.critChance ?? 0) + (a.stackUntil > time ? a.plasma * 4 : 0)
    const critical = chance > 0 && rng() * 100 < chance
    const multiplier = critical ? (a.p.items.includes('imperator') ? 1.8 : 1.5) : 1
    const damage = strike(x, time, rows[0], multiplier * factor)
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
        for (const x of area(a, purgeRadius, time)) if (roll() && bullet(x, time, 0.1)) x.blight = time + 2
      },
      true,
    )
  } else return false
  return true
}

function kwang({ a, b, t, slot, r, area, roll, strike, effects, rows }) {
  if (slot === 'primary') {
    a.blade = point(b)
    for (const x of area(a.blade, 300))
      if (roll() && strike(x, t)) control(a, x, t, 'root', 1.45, effects.immobilize)
  } else if (slot === 'alternative') {
    const placed = !!a.blade
    if (!placed) effects.protect(a, value(a, a, 'Shield'), t + 2.5, a, t)
    for (const x of area(a.blade ?? a, 550))
      if (strike(x, t, placed ? field(a, 'Blade placed') : rows[0]) && placed)
        log(a, 'Planted blade dealt true damage')
  } else if (slot === 'secondary') {
    travel(a, a.blade ?? b, 900)
    const retrieve = a.blade && gap(a, a.blade) <= 300
    for (const x of area(a, 350))
      if (roll() && strike(x, t) && retrieve) control(a, x, t, 'stun', 0.5, effects.immobilize)
    if (retrieve) a.blade = null
  } else {
    if (a.blade) {
      Object.assign(a, a.blade)
      a.blade = null
    }
    for (const x of area(a, 550)) if (roll() && strike(x, t)) slow(x, t, 0.4 + 0.1 * r, 2)
  }
  return true
}

function legion({ a, b, t, slot, r, rows, area, allies, repeat, roll, strike, effects }) {
  if (slot === 'primary') {
    const center = point(b)
    const hit = new Set()
    repeat(10, 0.125, (time) => {
      for (const x of area(center, 400, time))
        if (roll() && strike(x, time, rows[0], hit.has(x) ? 0.25 : 1)) hit.add(x)
    })
  } else if (slot === 'secondary') {
    const standard = point(a)
    a.immuneUntil = t + 0.5
    for (const x of area(a, 400)) if (strike(x, t, rows[1])) travel(x, a, -250)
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

function belica({ a, b, t, slot, r, roll, enemies, area, repeat, strike, rows, lock, effects }) {
  const center = point(b)
  if (slot === 'secondary') {
    const drone = {
      ...center,
      owner: a,
      until: t + 12,
      radius: 1000,
      fire(x, time) {
        if (strike(x, time)) {
          x.mana = Math.max(0, x.mana - (x.stats.mana ?? 0) * (r === 5 ? 0.06 : 0.025))
          log(a, 'Drone zapped a spellcaster')
        }
      },
    }
    for (const x of enemies) {
      x.drones ??= []
      x.drones.push(drone)
    }
    a.drone = drone
    repeat(12, 1, (time) => {
      for (const x of area(drone, 1000, time)) x.mana *= 1 - (0.0125 + 0.0075 * r)
    })
    return true
  }
  function zap(x, time) {
    if (a.drone?.until > time && gap(x, a.drone) <= a.drone.radius) a.drone.fire(x, time)
  }
  if (slot === 'ultimate') {
    if (roll()) {
      const extra = b.stats.mana
        ? (b.stats.mana - b.mana) * (0.2 + 0.05 * r)
        : (b.max - b.hp) * (0.15 + 0.05 * r)
      lock(b, t)
      if (strike(b, t, rows[0], 1, Math.max(0, extra))) zap(b, t)
    }
  } else {
    repeat(slot === 'alternative' && r === 5 ? 2 : 1, 0.5, (time, i) => {
      const targets = area(center, 350, time)
      const isolated = slot === 'alternative' && a.p.augment === 'devastating-bombs' && targets.length === 1
      for (const x of targets)
        if (roll()) {
          const extra = i === 2 ? 80 + 0.3 * (a.stats.magicalPower ?? 0) : 0
          const applied = rows[0].factors?.some((factor) => factor.name === 'Devastating Bombs')
          const multiplier = isolated && !applied ? 1.15 : 1
          if (!strike(x, time, rows[0], i === 2 ? 0 : multiplier, extra * (isolated || applied ? 1.15 : 1)))
            continue
          if (slot === 'primary') control(a, x, time, 'stun', r === 5 ? 1.5 : 1.2, effects.immobilize)
          else a.mana = Math.min(a.stats.mana, a.mana + 5 + r)
          zap(x, time)
        }
    })
  }
  return true
}

function neon({ a, b, t, r, rows, slot, roll, repeat, strike, area, effects }) {
  const boosted = a.threads === 3 || a.overclock > t
  if (slot === 'ultimate') {
    speed(a, t, 0.1 + 0.05 * r, 8)
    a.overclock = t + 8
    repeat(1, 1, (time) => {
      if (roll()) strike(b, time, rows[0], 1 + 0.9 * (1 - b.hp / b.max))
    })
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
    const center = point(b)
    repeat(1, 0.5, (time) => {
      for (const x of area(center, 350, time))
        if (roll() && strike(x, time)) {
          slow(x, time, 0.35, 0.9 + 0.1 * r)
          if (boosted) control(a, x, time, 'stun', 0.9 + 0.1 * r, effects.immobilize)
        }
    })
  }
  return true
}

function rampage({ a, b, t, slot, r, repeat, area, effects, roll, strike, lock, rows }) {
  if (slot === 'primary' && a.p.augment === 'rock-awe') {
    if (roll()) {
      strike(b, t, rows[0], 1 + Math.min(1, gap(a, b) / 4000))
      lock(b, t)
      log(a, 'Rock & Awe · distance bonus')
    }
    return true
  }
  if (slot === 'secondary' && a.p.augment === 'the-rumbling') {
    a.mana = Math.max(0, a.mana - 5)
    slow(a, t, 0.6, 0.5)
    repeat(2, 0.25, (time) => {
      for (const x of area(a, 500, time))
        if (strike(x, time, rows[0], 0.5)) {
          slow(x, time, 0.4, 1.5)
          a.cd.secondary = time
          log(a, 'The Rumbling · cooldown refunded')
        }
    })
    return true
  }
  if (slot !== 'ultimate') return false
  if (a.p.augment === 'tiny-titan') {
    a.tinyTitanUntil = t + 10
    a.tinyTitanSpeed = value(a, a, 'Total attack speed bonus (%)') / 100
    log(a, 'Tiny Titan · speed and vulnerability')
  }
  const health = value(a, a, 'Temporary maximum health')
  a.max += health
  a.hp += health
  speed(a, t, value(a, a, 'Movement speed (%)') / 100, 10)
  log(a, 'Behemoth increased maximum health')
  repeat(10, 1, (time, i) => {
    const nearby = area(a, 1000, time).length
    effects.heal(a, a.max * (0.015 * r + 0.03 * nearby), time, a)
    if (i === 10) {
      a.max -= health
      a.hp = Math.min(a.max, a.hp)
    }
  })
  return true
}

function renna({ a, b, t, slot, r, repeat, roll, strike, area, rows, effects, lock }) {
  const center = point(b)
  if (slot === 'primary') {
    const communion = a.p.augment === 'communion'
    repeat(8, 0.5, (time) => {
      for (const x of area(center, communion ? 600 : 500, time)) {
        const lost = strike(x, time, rows[0], 1 / 8)
        if (!lost) continue
        if (communion) x.orb = { owner: a, center, until: time + 0.5, ratio: 0.14 + 0.02 * r }
        if (!communion && x.hp && x.hp / x.max < 0.06) {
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
    repeat(3, 0.5, (time) => {
      if (roll()) strike(b, time)
    })
  } else if (slot === 'secondary') {
    repeat(1, 1.5, (time) => {
      if (roll()) {
        lock(b, time)
        strike(b, time)
      }
    })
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
            for (const x of area(a, 900, now)) if (roll()) strike(x, now)
          },
          10,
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
    if (roll() && !effects.blocked(b, t)) {
      const share = 0.05 + 0.01 * r
      transfer(a, b, t, share * b.stats.physicalPower, share * (b.stats.magicalPower ?? 0), 4 + r)
      slow(b, t, 0.8, 0.7)
      log(a, 'Nether Realm stole power')
    }
  } else return false
  return true
}

function riktor({ a, b, t, slot, r, roll, strike, area, repeat, rows, effects, lock, allies, s }) {
  if (slot === 'ultimate') {
    const chained = []
    for (const x of area(a, 550)) {
      const facing =
        ((b.x ?? 0) - (a.x ?? 0)) * ((x.x ?? 0) - (a.x ?? 0)) +
        ((b.y ?? 0) - (a.y ?? 0)) * ((x.y ?? 0) - (a.y ?? 0))
      if (facing < 0 || !roll() || effects.blocked(x, t)) continue
      lock(x, t)
      strike(x, t)
      chained.push(x)
    }
    repeat(
      1,
      1.3,
      (time) => {
        for (const x of chained) if (gap(a, x) <= 550) strike(x, time)
      },
      true,
    )
    return true
  }
  if (slot === 'alternative') {
    const ally =
      a.p.augment === 'wardens-leash' &&
      allies.find((x) => x !== a && x.index === a.aidFocus && x.hp && gap(a, x) <= 1500)
    if (ally) {
      travel(ally, a, gap(a, ally))
      a.cd.alternative -= 0.6 * s.cooldown
      a.mana = Math.min(a.stats.mana, a.mana + 0.6 * s.cost)
      creditAid(a, ally, 'rescue')
      log(a, 'Riplash rescued the chosen ally')
      return true
    }
    if (roll() && strike(b, t) && !(b.immuneUntil > t)) {
      travel(b, a, gap(a, b))
      log(a, 'Hook pulled target into range')
    }
  } else if (slot === 'secondary') {
    a.fieldUntil = t + 4.5
    effects.protect(a, rows[0].value, a.fieldUntil, a, t)
    speed(a, t, 0.07 + 0.01 * r, 4.5)
    repeat(9, 0.5, (time) => {
      for (const x of area(a, 550, time)) strike(x, time, rows[1], 1 / 9)
    })
  } else return false
  return true
}

function scarlett({ a, b, t, r, slot, rows, roll, strike, area, repeat }) {
  if (slot === 'primary') {
    for (const x of area(a, 550))
      if (roll()) {
        const outer = gap(a, x) > 300
        if (strike(x, t, rows[0], 1, outer ? value(a, x, 'Outer bonus') : 0) && outer) {
          a.cindaraUntil = t + 4
          slow(x, t, 0.375 + 0.025 * r, 1.5)
        }
      }
  } else if (slot === 'alternative') {
    repeat(3, 0.25, (time) => {
      if (roll()) strike(b, time)
    })
  } else return false
  return true
}

function serath({ a, b, t, slot, r, rows, area, strike, roll, repeat, effects }) {
  if (slot === 'primary') {
    a.hidden = t + 1
    const struck = new Set()
    repeat(5, 0.2, (time, i) => {
      const targets = area(b, 450, time)
      const target = targets.find((x) => !struck.has(x)) ?? targets[0]
      if (target && strike(target, time, rows[0], struck.has(target) ? 0.3 : 1)) {
        struck.add(target)
        effects.onHit(a, target, time, 0.35)
      }
      if (i === 5) Object.assign(a, point(b))
    })
  } else if (slot === 'alternative') {
    if (roll() && strike(b, t)) {
      slow(b, t, 0.45, 1.5)
      effects.onHit(a, b, t)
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

function sevarog({ a, b, t, r, slot, roll, area, repeat, rows, strike, effects }) {
  // Obelisk's actor.souls counter is unrelated to Sevarog's Reaper of Souls.
  const tier = Math.min(4, Math.floor(((a.p.conditions.souls ?? 0) + (a.pursuitSouls ?? 0)) / 40))
  if (slot === 'ultimate') {
    if (!roll()) return true
    // 1.17.2 specifies a 425-unit reach and a 120-degree cone. No base
    // knockback distance is published, so estimate displacement at one reach.
    const reach = 425
    const grave = a.p.augment === 'gravebreaker'
    const displacement = reach * (grave ? 1.15 + 0.35 * tier : 1)
    const length = gap(a, b)
    const dx = length ? (b.x - a.x) / length : a.side ? -1 : 1
    const dy = length ? ((b.y ?? 0) - (a.y ?? 0)) / length : 0
    for (const x of area(a, reach)) {
      const projection = dx * (x.x - a.x) + dy * ((x.y ?? 0) - (a.y ?? 0))
      if (projection < gap(a, x) * 0.5 || effects.blocked(x, t)) continue
      strike(x, t)
      if (!x.hp || x.immuneUntil > t) continue
      x.x += dx * displacement
      x.y = (x.y ?? 0) + dy * displacement
      log(a, grave ? 'Gravebreaker · Soul tier knockback' : 'Colossal Blow · knockback')
    }
    return true
  }
  if (slot === 'primary') {
    for (const x of area(a, 550))
      if (roll() && strike(x, t) && x.hp) {
        if (a.p.augment === 'grim-harvest' && x.hp < x.max * 0.06) {
          effects.effect(a, x, x.hp, 'true', t)
          if (!x.hp) {
            log(a, 'Grim Harvest · Siphon execute')
            continue
          }
        }
        const amount = x.max * (0.016 + 0.002 * r)
        x.max -= amount
        x.hp = Math.min(x.hp, x.max)
        const gain = tier >= 3 ? 2 * amount : amount
        a.max += gain
        a.hp += gain
        log(a, 'Siphon stole maximum health')
        // Restore each side independently, including when the opponent dies.
        for (const actor of [a, x]) {
          actor.maxChanges ??= []
          actor.maxChanges.push({ until: t + 15, amount: actor === a ? -gain : amount })
        }
      }
  } else if (slot === 'secondary') {
    const center = point(b)
    for (const x of area(center, 400))
      if (roll() && strike(x, t)) {
        slow(x, t, 0.3, 2)
        repeat(16, 0.125, (time) => {
          if (gap(center, x) <= 400) return
          if (strike(x, time, rows[0], 0, 60 + 15 * r + 0.6 * (a.stats.magicalPower ?? 0)))
            control(a, x, time, 'stun', 1.4, effects.immobilize)
          return false
        })
      }
  } else return false
  return true
}

function shinbi({ a, b, t, slot, roll, repeat, rows, strike, area, effects }) {
  if (slot === 'secondary') {
    speed(a, t, 0.2, 2.4)
    effects.protect(a, rows[1].value, t + 2.4, a, t)
    repeat(3, 0.8, (time, i) => {
      for (const x of area(a, 500, time)) strike(x, time)
      if (i === 3) effects.protect(a, rows[1].value, time + 2.4, a, time)
    })
  } else if (slot === 'alternative') {
    travel(a, b, 900)
    if (roll()) strike(b, t)
    if (!a.dashRecharge || a.dashRecharge <= t) {
      a.dashRecharge = a.cd.alternative
      a.cd.alternative = t + 0.75
    }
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

function steel({ a, b, t, slot, area, roll, strike, lock }) {
  if (slot !== 'ultimate') return false
  const crash = a.p.augment === 'colossal-crash'
  if (roll()) {
    const center = point(b)
    travel(a, b, gap(a, b))
    for (const x of area(center, crash ? 440 : 400)) {
      lock(x, t)
      if (strike(x, t) && crash && !(x.immuneUntil > t)) travel(x, a, -200)
    }
  }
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
