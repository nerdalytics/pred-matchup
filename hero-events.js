import { critMultiplier } from './critical.js'
import { disintegrate } from './argus.js'
import { basicMagicOnHit } from './basic-on-hit.js'
import { energizedRefund, mercyRefund, refund as refundBasics, refundSlot } from './cooldowns.js'
import { basicHit, hitValue } from './fight-profile.js'
import { control, field, log, refund, schedule, slow, tier, value } from './hero-timing.js'
import { physical } from './item-helpers.js'
import { gap } from './position.js'

const skills = ['primary', 'alternative', 'secondary']
function reduce(a, t, seconds, slots = skills) {
  for (const slot of slots) if (a.cd[slot] > t) a.cd[slot] = Math.max(t, a.cd[slot] - seconds)
}
function add(a, key, n) {
  a[key] = (a[key] ?? 0) + n
}
// Keep timed gains and losses on actors. Profile and build objects are
// reused across trials. Expiring one steal must leave later hits intact.
export function transfer(a, b, t, physical, magical, duration) {
  const change = (sign) => {
    add(a, 'heroPower', physical * sign)
    add(b, 'heroPower', -physical * sign)
    add(a, 'heroMagic', magical * sign)
    add(b, 'heroMagic', -magical * sign)
  }
  change(1)
  for (const x of [a, b]) {
    x.expiries ??= []
    x.expiries.push({
      at: t + duration,
      power: (x === a ? 1 : -1) * physical,
      magic: (x === a ? 1 : -1) * magical,
    })
  }
}
export function canStart(a, s, t) {
  if (a.p.hero === 'argus' && s.slot === 'alternative')
    return a.mana >= s.cost && !(a.channelUntil > t) && !(a.cd.alternative > t)
  if (s.slot !== 'ultimate') return true
  if (a.p.hero === 'eden') return a.heat >= s.cost
  if (a.p.hero === 'shinbi') return a.track === 8 && a.trackUntil > t
  if (a.p.hero === 'crunch') return !!a.lastCombo
  return true
}
export function prepareCast(a, b, s, t, enemies = [b]) {
  if (a.p.augment === 'nightmare-extractor' && a.extractAt > t) {
    // The modifier says 20% each cast. Apply it to the remaining cooldown.
    a.extractAt -= 0.2 * (a.extractAt - t)
    log(a, 'Nightmare Extractor · passive cooldown reduced')
  }
  if (a.p.hero === 'twinblast') a.burstUntil = t + 4
  if (a.p.hero === 'terra' && s.slot === 'ultimate') a.hersir = 5
  if (a.p.hero === 'zarus' && s.slot === 'ultimate') {
    a.gladiator = 8
    a.arenaUntil = t + 4
    a.rival = b
    a.gladiatorUntil = t + 5
  }
  // Check the field at cast time. The caster may have arrived after deployment.
  for (const owner of enemies) {
    const d = owner.drone
    if (d?.until > t && owner.hp && gap(a, d) <= d.radius) d.fire(a, t, true)
  }
}
export function parry(a, t) {
  if (!(a.fengWard > t)) return false
  a.fengWard = 0
  // Damage can follow a block in this same tick, before the next refresh.
  if (!(a.parryUntil > t)) add(a, 'heroPower', value(a, a, 'Passive physical power'))
  a.parryUntil = t + 5
  log(a, 'Spellshield doubled passive')
  return true
}
export function deflect(a, t) {
  if (a.p.hero !== 'greystone' || a.deflectAt > t) return false
  a.deflectAt = t + 15 - 0.6 * (a.p.level - 1)
  log(a, 'Deflected a basic attack')
  return true
}
function canister(a, t) {
  a.cells = Math.min(4, (a.cellsUntil > t ? a.cells : 0) + 1)
  a.cellsUntil = t + 5
}
export function track(a, b, t) {
  a.track = Math.min(8, (a.trackUntil > t ? a.track : 0) + 1)
  a.trackUntil = t + 6
  a.tracked ??= new Map()
  a.tracked.set(b, t + 6)
}
function rend(b, t, ratio, duration) {
  b.rend = ratio
  b.rendUntil = t + duration
}
function raven(a, b, t, e) {
  if (a.ravenAt > t) return
  a.ravenAt = t + 15 - 0.5 * (a.p.level - 1)
  const bonus = a.p.augment === 'lenore' ? 0.3 * physical(a) : 0
  for (const x of a.foes ?? [b])
    if (gap(x, b) <= 300) e.hit(a, x, hitValue(a.passive, a, x) + bonus, 'physical', t)
  log(a, 'Nevermore fired a Raven')
}
function hair(a) {
  a.cloneHits = ((a.cloneHits ?? 0) + 1) % 5
  if (a.cloneHits) return
  // 84000 Hairs is innate. Model its four clone limits at 1/6/11/16.
  const max = 2 + tier(a) + Number(a.p.augment === 'masterful-mimicry')
  a.clones ??= []
  const line = a.clones
  if (line.length >= max) return
  const tail = line.at(-1) ?? a
  line.push({ x: tail.x, y: tail.y })
  log(a, 'Spawned a clone')
}

// Each follower visits its predecessor's last position. One simulation
// tick per link is an estimate. Working backwards preserves turns and
// lets the tail catch up while Wukong stands still.
function followWukong(a) {
  for (let i = a.clones.length - 1; i >= 0; i--) {
    const ahead = i ? a.clones[i - 1] : a
    a.clones[i].x = ahead.x
    a.clones[i].y = ahead.y
  }
}
function fullBloodlust(a, b, t) {
  return b.burns.filter((x) => x.key === 'bleed' && x.owner === a && x.until > t).length >= 6
}
// Warlord applies on each on-hit, including both contacts of Double Pain.
export function warlord(a, b, t) {
  const power = value(a, b, 'Power stolen per hit')
  transfer(a, b, t, power, 0, 4)
  if (fullBloodlust(a, b, t)) a.hasteUntil += 0.5
  log(a, 'Warlord stole physical power')
}
export function redMist(a, t) {
  let enemies = 0
  for (const x of a.foes ?? [])
    if (x.hp && gap(a, x) <= 1800 && x.burns.some((b) => b.owner === a && b.key === 'bleed' && b.until > t))
      enemies++
  return enemies * 0.1
}
function augmentHit(a, b, t, slot, lost, e) {
  const id = a.p.augment
  if (b.p.augment === 'wanton-warden' && b.hp) {
    b.recoveries ??= []
    b.recoveries.push({ until: t + 5, rate: (lost * (0.04 + (0.03 * (b.p.level - 1)) / 17)) / 5 })
  }
  if (!id) return
  if (id === 'mana-catalyst')
    a.mana = Math.min(a.stats.mana, a.mana + lost * (slot === 'basic' ? 0.24 : 0.12))
  if (id === 'lust-for-blood' && fullBloodlust(a, b, t))
    e.heal(a, lost * (0.05 + 0.005 * (a.p.level - 1)), t, a)
  if (slot === 'effect') return
  const saved = mercyRefund(a.p, slot)
  if (saved) reduce(a, t, saved, [...skills, 'ultimate'])
  if (id === 'siphoning-purge' && slot === 'ultimate') e.heal(a, lost * 0.25, t, a)
  if (id === 'neverending-chase') refund(a, 'secondary', t, 0.03)
  if (id === 'deadly-finesse' && slot === 'alternative') {
    reduce(a, t, 1.25, ['alternative'])
    a.mana = Math.min(a.stats.mana, a.mana + 20)
  }
  if (id === 'scarlet-dawn' && (slot !== 'basic' || a.cindaraUntil > t || a.shots % 3 === 0))
    refund(a, 'secondary', t, slot === 'alternative' ? 0.05 : 0.08)
  // Serath's basics, Heaven's Fury and Chastise apply on-hit effects.
  // Count each damaging contact once, regardless of attached item effects.
  if (
    id === 'wrath-unleashed' &&
    (slot === 'basic' || slot === 'primary' || slot === 'alternative') &&
    !a.p.conditions['augment-serath-wrath-unleashed']
  ) {
    a.wrath ??= []
    while (a.wrath[0] <= t) a.wrath.shift()
    a.wrath.push(t + 3)
  }
  if (id === 'instant-reload' && slot === 'ultimate' && b.hp / b.max < 0.05) {
    a.damage += b.hp
    b.hp = 0
  }
}
export function heroDamage(a, b, t, slot, lost, e) {
  if (
    b.orb?.until > t &&
    a !== b.orb.owner &&
    a.side === b.orb.owner.side &&
    gap(b, b.orb.center) <= b.orb.radius
  )
    e.heal(a, b.orb.ratio * lost, t, a)
  augmentHit(a, b, t, slot, lost, e)
  if (slot === 'effect') return
  const spell = slot !== 'basic'
  const h = a.p.hero
  if (b.thornsUntil > t && b.thornsOwner !== a && b.thornsOwner.side === a.side) {
    e.hit(b.thornsOwner, b, 0.05 * lost, 'true', t)
    log(b.thornsOwner, 'Ally triggered bonus true damage')
  }
  if (b.fieldUntil > t && !(b.pulseAt > t)) {
    b.pulseAt = t + 0.5
    for (const x of b.foes ?? [a]) if (gap(x, b) <= 550) e.hit(b, x, value(b, x, 'Aura') / 12, 'magical', t)
  }
  if (h === 'adele') {
    b.thornsOwner = a
    b.thornsUntil = t + 4
  }
  if (h === 'gideon' && spell) a.tetherUntil = t + 3
  if (h === 'argus' && spell) disintegrate(a, b, t, e)
  if (h === 'bayle' && slot === 'alternative') rend(b, t, 0.175 + 0.025 * a.p.ranks.alternative, 4)
  if (h === 'boris' && a.scent === b && a.scentUntil > t) {
    a.scent = null
    // A later allied movement buff can replace the trail before contact.
    if (a.strideUntil === a.scentUntil && a.stride === field(a, 'Trail movement speed (%)').value / 100)
      a.strideUntil = t
    if (a.p.augment === 'savage-shred') {
      b.savageShredUntil = t + 5
      log(a, 'Savage Shred reduced physical armor')
    }
    canister(a, t)
    slow(b, t, 0.4, 1.5)
  }
  if (h === 'countess' && spell) {
    a.hits ??= new Map()
    const paired = a.hits.get(b) > t
    if (paired) a.hits.delete(b)
    else a.hits.set(b, t + 4)
    // Feast guarantees a bleed even as an opener. Count one application
    // when it is also the second hit, without replacing an earlier bleed.
    if (paired || slot === 'ultimate') {
      a.hemorrhage ??= new Map()
      a.hemorrhage.set(b, t + 4)
      a.bloodTithe = (a.bloodTithe ?? []).filter((until) => until > t)
      a.bloodTithe.push(t + 4)
      e.burn(b, a, 'haemorrhage', hitValue(a.passive, a, b), t, 4, 'true', Infinity)
      log(a, paired ? 'Two hits triggered Haemorrhage' : 'Feast applied Haemorrhage')
    }
  }
  if (h === 'crunch' && a.p.ranks.ultimate) {
    a.comboHits = ((a.comboHits ?? 0) + 1) % 3
    if (!a.comboHits) e.heal(a, value(a, a, 'Third-hit heal'), t, a)
  }
  if (h === 'drongo' && spell) {
    e.burn(b, a, 'drongo', hitValue(a.passive, a, b), t, 3, 'physical')
    if (slot === 'ultimate') rend(b, t, 0.3, 4)
    if (slot === 'ultimate' || slot === 'alternative') erupt(a, b, t, e, a.rads?.get(b))
  }
  if (h === 'kallari') {
    a.deaths ??= new Map()
    if (!(a.deaths.get(b) > t)) {
      a.deaths.set(b, t + 10)
      schedule(a, t + 3.5, (time) => {
        if (b.hp) {
          e.hit(a, b, hitValue(a.passive, a, b), 'true', time)
          log(a, 'Death Mark resolved on missing health')
        }
      })
    }
  }
  if (h === 'kira' && (slot === 'basic' || slot === 'alternative')) raven(a, b, t, e)
  if (h === 'kwang' && spell) {
    a.energy = Math.min(3, (a.energyUntil > t ? a.energy : 0) + 1)
    a.energyUntil = t + 4
  }
  if (h === 'revenant' && slot !== 'secondary' && a.scar?.target === b && a.scar.until > t && a.scar.count) {
    if (!--a.scar.count) {
      control(a, b, t, 'root', 1.2, e.immobilize)
      log(a, 'Fourth mark rooted target')
    }
    e.hit(a, b, value(a, b, 'Orb or one mark stack'), 'physical', t)
  }
  if (h === 'shinbi' && spell && slot !== 'ultimate') track(a, b, t)
  if (h === 'terra' && slot !== 'ultimate') a.hersir = Math.min(5, (a.hersir ?? 0) + 1)
  if (h === 'twinblast' && a.p.ranks.secondary) refund(a, 'secondary', t, 0.07 + 0.01 * a.p.ranks.secondary)
  if (h === 'valmont' && (slot === 'basic' || slot === 'secondary') && !(a.lilithAt > t)) {
    a.lilithAt = t + 100 / a.stats.attackSpeed
    e.hit(a, b, hitValue(a.passive, a, b), 'magical', t)
  }
  if (h === 'wukong' && spell) hair(a)
  if (h === 'zarus') {
    a.gladiator = Math.min(8, (a.gladiator ?? 0) + 1)
    a.gladiatorUntil = t + 5
  }
}

// A new shot refreshes the deadline. Early detonation or a newer shot
// invalidates the previously scheduled event for that target.
function erupt(a, b, t, e, shot) {
  if (!shot || a.rads.get(b) !== shot) return
  a.rads.delete(b)
  if (!b.hp) return
  const burst = value(a, b, 'Each stack') * shot.count
  e.hit(a, b, burst, 'physical', t)
  if (a.p.augment === 'bring-the-boom')
    for (const x of a.foes ?? []) if (x !== b && gap(b, x) <= 600) e.hit(a, x, 0.6 * burst, 'physical', t)
  if (b.hp) e.burn(b, a, 'irradiated', shot.count * hitValue(a.passive, a, b), t, 3, 'physical', Infinity)
  log(a, 'Rad Rounds detonated')
}
function rads(a, b, t, e) {
  a.rads ??= new Map()
  const shot = { count: 1 + (a.rads.get(b)?.count ?? 0) }
  a.rads.set(b, shot)
  schedule(a, t + 1.5, (time) => erupt(a, b, time, e, shot))
}
// Extract uses the audited 1.5/1.7.3 damage and 1.14 healing rows. The
// export's older menu mixes different health ratios with the base attack.
function extract(a, b, t, crit, damage, e, enemies) {
  a.extractAt = t + 14 - 0.3 * (a.p.level - 1)
  let landed = damage > 0
  function empowered(x) {
    if (e.hit(a, x, value(a, x, 'Empowered strike'), 'magical', t) > 0) landed = true
  }
  if (b.hp) empowered(b)
  // 100% cleave. Approximate the arc with the forward half of melee reach.
  for (const x of enemies) {
    if (x === b || !x.hp || x.buff.stasis || x.hidden > t || gap(a, x) > a.range) continue
    if ((x.x - a.x) * (b.x - a.x) + ((x.y ?? 0) - (a.y ?? 0)) * ((b.y ?? 0) - (a.y ?? 0)) < 0) continue
    const raw = basicHit(a, x) * (crit ? critMultiplier(a.p) : 1)
    if (e.hit(a, x, raw, 'physical', t, 'effect', crit) > 0) landed = true
    if (x.hp) empowered(x)
  }
  if (landed) {
    e.heal(a, value(a, a, 'Healing'), t, a)
    log(a, 'Extract · empowered cleave and heal')
  }
}
// The build already includes the power from the entered stacks. Apply
// only newly crossed thresholds, preserving progress towards the next six.
export function gainFDA(a, stacks) {
  const initial = a.p.conditions.fda ?? 0
  a.fda = (a.fda ?? initial) + stacks
  const power = Math.floor(a.fda / 6) - Math.floor(initial / 6)
  if (power > (a.fdaPower ?? 0)) {
    add(a, 'heroMagic', power - (a.fdaPower ?? 0))
    a.fdaPower = power
    log(a, 'FDA granted magical power')
  }
}
export function heroBasic(a, b, t, crit, damage, e, enemies) {
  if (a.p.hero === 'mourn' && !(a.extractAt > t)) extract(a, b, t, crit, damage, e, enemies)
  const h = a.p.hero
  if (h === 'boris') {
    if (a.shots % 2 === 0) canister(a, t)
    if (a.cellsUntil > t) {
      e.heal(a, a.cells * (1 + 0.25 * (a.p.level - 1)), t, a)
      if (a.cells === 4) {
        e.hit(a, b, hitValue(a.passive, a, b), 'magical', t)
        e.heal(a, 3 + a.p.level, t, a)
        log(a, 'Full canisters activated Core')
      }
    }
  }
  if (h === 'crunch' && a.punch) {
    a.punch = false
    const lost = e.hit(a, b, hitValue(a.passive, a, b), 'magical', t)
    if (lost && a.p.augment === 'combo-crunch' && !a.p.conditions['augment-crunch-combo-crunch']) {
      a.crossStacks = Math.min(4, (a.crossUntil > t ? a.crossStacks : 0) + 1)
      a.crossUntil = t + 3
      log(a, 'Combo Crunch increased attack speed')
    }
    reduce(a, t, 1, [...skills, 'ultimate'])
    log(a, 'Empowered punch refunded cooldowns')
  }
  if (h === 'drongo') {
    if (crit) e.burn(b, a, 'drongo', hitValue(a.passive, a, b), t, 3, 'physical')
    if (a.radsUntil > t) rads(a, b, t, e)
  }
  if (a.p.augment === 'imperial-duelist' && !a.fixedDuel && b.p.hero && b.hp > 0) {
    b.duelists ??= new Map()
    b.duelists.set(a, t + 3)
    log(a, 'Imperial Duelist marked a hero')
  }
  if (h === 'gadget' && a.mine?.target === b && !a.mine.boosted) {
    a.mine.boosted = true
    if (a.p.augment === 'blast-zone') gainFDA(a, 3)
  }
  if (h === 'gideon')
    e.hit(a, b, value(a, b, 'On-hit bonus') + 0.02 * (a.portalUntil > t ? a.portalMana : 0), 'magical', t)
  if (h === 'gideon' && a.tetherUntil > t) {
    a.tetherUntil = 0
    e.burn(b, a, 'tether', hitValue(a.passive, a, b), t, 2.1, 'magical')
    schedule(a, t + 2.1, (time) => {
      if (b.hp && gap(a, b) <= 1600) {
        control(a, b, time, 'root', 1.25, e.immobilize)
        log(a, 'Tether completed')
      }
    })
  }
  if (h === 'greystone' && a.flameSword?.until > t) {
    const bonus = hitValue(a.flameSword.row, a, b)
    if (a.p.augment === 'tainted-oath') b.oathUntil = t + 4.5
    a.flameSword = null
    e.hit(a, b, bonus, 'physical', t)
    for (const x of enemies) if (x !== b && gap(b, x) <= 350) e.hit(a, x, bonus, 'physical', t)
  }
  // A positive entered count is already included in the build. Otherwise
  // assume each landed shot refreshes the group after its damage resolves.
  if (
    h === 'howitzer' &&
    a.p.augment === 'sniper-shells' &&
    !a.p.conditions['augment-howitzer-sniper-shells']
  ) {
    a.shells = Math.min(5, (a.shellsUntil > t ? a.shells : 0) + 1)
    a.shellsUntil = t + 4.5
    log(a, 'Sniper Shells increased attack speed and omnivamp')
  }
  if (h === 'iggy-scorch') {
    a.slick ??= new Map()
    const old = a.slick.get(b)
    const stacks = Math.min(5, (old?.until > t ? old.stacks : 0) + 1)
    a.slick.set(b, { stacks, until: t + 3 })
    slow(b, t, 0.025 * stacks, 3)
    a.redirect = b
  }
  if (h === 'ikra') {
    if (a.pop) a.pop(b, t)
    if (['marrow', 'vermis', 'weald'].includes(a.p.eternal)) {
      e.hit(a, b, value(a, b, 'Harbinger on-hit'), 'magical', t)
      reduce(a, t, 0.5, ['alternative'])
    }
  }
  if (h === 'kwang' && a.energyUntil > t) {
    let damaged = false
    for (const x of enemies.length ? enemies : [b]) {
      if (gap(b, x) > 300) continue
      if (e.hit(a, x, hitValue(a.passive, a, x), 'magical', t) > 0) damaged = true
    }
    a.energyUntil = 0
    if (damaged && refundBasics(a, t, null, 0, a.energy * energizedRefund(a.p)))
      log(a, 'Energized strike refunded cooldowns')
  }
  if (h === 'neon' && a.followUp > t) {
    a.followUp = 0
    for (const x of enemies.length ? enemies : [b])
      if (gap(b, x) <= 300) {
        e.hit(a, x, value(a, x, 'Dash follow-up'), 'magical', t)
        slow(x, t, 0.3, 1)
      }
  }
  if (a.cindaraUntil > t) {
    a.cindaraUntil = 0
    a.mana = Math.min(a.stats.mana ?? 100, a.mana + 30 + 10 * Math.min(2, tier(a)))
    e.hit(a, b, value(a, b, 'Empowered Cindara bonus'), 'physical', t)
    log(a, 'Outer hit empowered Cindara')
  }
  if (h === 'serath' || h === 'lt-belica') e.hit(a, b, basicMagicOnHit(a, b), 'magical', t)
  if (h === 'serath' && a.wingsUntil > t) e.burn(b, a, 'wings', value(a, b, 'Burn'), t, 2, 'true')
  if (h === 'shinbi') {
    const charged = !(a.wolfAt > t)
    if (charged) {
      a.mana = Math.min(a.stats.mana, a.mana + 14 + 6 * a.p.level)
      track(a, b, t)
      a.wolfAt = t + 10 - 0.4 * (a.p.level - 1)
    }
    e.hit(a, b, hitValue(a.passive, a, b) * (charged ? 2.5 : 1), 'magical', t)
  }
  if (h === 'sparrow' && a.quiverUntil > t) {
    a.followCount = a.quiverTarget === b ? (a.followCount + 1) % 2 : 1
    a.quiverTarget = b
    if (!a.followCount) e.hit(a, b, value(a, b, 'Extra damage'), 'physical', t)
  }
  if (h === 'wukong') {
    // Only existing clones can mirror this swing. Their individual hits
    // are effects, so they cannot generate more Hair themselves.
    if (a.clones && b.hp) {
      const hit = value(a, b, 'Clone hit')
      for (const clone of a.clones) if (b.hp && gap(clone, b) <= a.range) e.hit(a, b, hit, 'physical', t)
    }
    if (damage) hair(a)
  }
  if (h === 'yin') {
    a.storm = Math.min(6, (a.stormUntil > t ? a.storm : 0) + 1)
    a.stormUntil = t + 3
    if (a.p.ranks.secondary && a.shots % 3 === 0) {
      e.hit(a, b, value(a, b, 'Third attack bonus'), 'physical', t)
      e.heal(a, value(a, b, 'Third attack heal'), t, a)
      log(a, 'Third whip hit restored health')
    }
    if (a.lashUntil > t)
      for (const x of enemies)
        if (x !== b && gap(b, x) <= 350)
          e.hit(a, x, damage * (0.2 + 0.1 * a.p.ranks.secondary), 'physical', t)
  }
}
export function assassinMovement(a, t) {
  if (a.p.hero === 'feng-mao' && a.p.ranks.primary)
    return 1 + (value(a, a, 'Passive movement speed (%)') / 100) * (a.parryUntil > t ? 2 : 1)
  let factor = 1
  if (a.bloodTithe) for (const until of a.bloodTithe) if (until > t) factor += 0.05
  return factor
}

export function heroSpeed(a, t) {
  let bonus = a.rallyUntil > t ? a.rallySpeed : 0
  if (a.p.hero === 'mourn' && !(a.extractAt > t)) bonus += 15 + 3 * tier(a)
  if (a.berserkUntil > t) bonus += 15 + 4.5 * (a.p.level - 1)
  if (a.cellsUntil > t) bonus += a.cells * (7 + 3 * tier(a))
  if (a.energyUntil > t) bonus += 45
  if (a.burstUntil > t) bonus += 0.2 * a.stats.attackSpeed
  if (a.wrath) for (const until of a.wrath) if (until > t) bonus += 0.75
  if (a.stormUntil > t) bonus += a.stats.attackSpeed * a.storm * (0.03 + 0.01 * tier(a))
  return bonus
}
export function heroTick(a, t, dt, e) {
  if (a.fury && !a.fury.target.hp) a.fury.finish(t)
  if (a.visages?.length) collectVisages(a, t, e.heal)
  if (a.clones) followWukong(a)
  if (a.p.hero === 'bayle' && a.hp < a.max * 0.35) {
    if (a.p.augment === 'frenzied-fighter' || !(a.berserkReady > t)) {
      a.berserkUntil = t + 7
      a.berserkReady = t + 20
      log(a, 'Berserk increased speed and tenacity')
    }
  }

  if (a.recoveries?.length) {
    let total = 0
    for (const r of a.recoveries) if (t <= r.until) total += r.rate * dt
    a.recoveries = a.recoveries.filter((x) => x.until > t)
    e.heal(a, total, t, a)
  }
  if (a.p.augment === 'masterful-mimicry') {
    a.hairAt ??= (a.arrival ?? 0) + 5.5
    if (t >= a.hairAt) {
      a.hairAt += 5.5
      hair(a)
    }
  }
  if (a.maxChanges?.length)
    a.maxChanges = a.maxChanges.filter((x) => {
      if (x.until > t) return true
      a.max += x.amount
      a.hp = Math.min(a.hp, a.max)
      return false
    })
  if (a.howl && a.howl.until <= t) {
    e.heal(a, a.howl.loss * a.howl.ratio, t, a)
    a.howl = null
  }
  if (a.expiries?.length) a.expiries = a.expiries.filter((x) => x.at > t)
  a.heroPower = (a.howl?.power ?? 0) + (a.coliseum ?? 0)
  a.heroMagic = (a.fdaPower ?? 0) + (a.stasisPower ?? 0)
  if (a.expiries)
    for (const x of a.expiries) {
      a.heroPower += x.power
      a.heroMagic += x.magic
    }
  const h = a.p.hero
  if (a.rumblePower) a.heroPower += hitValue(a.rumblePower, a, a)
  if (h === 'feng-mao' && a.p.ranks.primary)
    a.heroPower += value(a, a, 'Passive physical power') * (a.parryUntil > t ? 2 : 1)
  if (a.kiraUntil > t) a.heroPower += a.glide * value(a, a, 'Physical power per stack')
  if (a.gladiator) {
    if (a.gladiatorUntil <= t) {
      a.gladiator--
      a.gladiatorUntil = t + 1
      e.heal(a, value(a, a, 'Healing per consumed stack'), t, a)
    }
    a.heroPower += a.stats.physicalPower * a.gladiator * (a.arenaUntil > t ? 0.02 : 0.01)
  }
  if (h === 'steel' && !(a.steelAt > t) && !a.shields.some((x) => x.steel)) {
    e.protect(a, value(a, a, 'Passive shield'), Infinity, a, t)
    if (a.shields.length) a.shields.at(-1).steel = true
    log(a, 'Passive shield ready')
  }
}
export function rally(a, center, t, allies) {
  const rank = a.p.ranks.secondary
  if (!rank) return
  const origin = { x: center.x, y: center.y }
  function boost(time) {
    for (const x of allies)
      if (x.hp && gap(x, origin) <= 1500) {
        x.rallyUntil = time + 0.25
        x.rallySpeed = x === a ? 10 + 4 * rank : 7.5 + 2.5 * rank
        x.rallySelf = x === a
      }
  }
  boost(t)
  schedule(a, t + 0.25, boost, 31, 0.25)
  log(a, 'Rally Point increased fire rate')
}
function bloodWell(a, b, t, heal) {
  // The card gives the duration and charges but no radius. Anchor a small
  // pool at the defeat and only spend a charge when Countess is inside.
  const center = { x: b.x, y: b.y }
  let charges = 18
  schedule(
    a,
    t + 0.25,
    (time) => {
      if (gap(a, center) > 250) return
      heal(a, value(a, a, 'Health per pool charge'), time, a)
      a.mana = Math.min(a.stats.mana, a.mana + value(a, a, 'Mana per pool charge'))
      log(a, 'Blood Well restored health and mana')
      return --charges > 0
    },
    120 / 0.25,
    0.25,
  )
}

// A visage stays at the defeat location for 10s. Use Serath's melee
// reach for contact. Hidden or airborne Serath must reappear first.
function collectVisages(a, t, heal) {
  if (!a.hp || a.hidden > t || a.airborne > t || a.buff.stasis) return
  a.visages = a.visages.filter((drop) => {
    if (drop.until <= t) return false
    if (gap(a, drop) > a.range) return true
    for (const s of skills) refund(a, s, t, a.passive.value / 100)
    if (a.p.augment === 'vital-resonance' && a.hp < a.max && heal) {
      heal(a, value(a, a, 'Healing per visage'), t, a)
      log(a, 'Vital Resonance · visage collected')
    }
    if (a.p.ranks.ultimate) add(a, 'freeHeresies', 1)
    return false
  })
}

export function heroTakedown(a, b, t, heal, kill) {
  if (a.p.hero === 'gadget') gainFDA(a, 20)
  if (a.p.hero === 'the-fey') {
    a.stride = 0.3
    a.strideUntil = t + 3
    if (a.p.ranks.alternative) {
      a.blooms ??= []
      a.blooms.push({ x: b.x, y: b.y, at: t })
    }
  }
  if (a.p.augment === 'press-the-advantage') rally(a, b, t, a.allies ?? [a])

  const h = a.p.hero
  if (a.p.augment === 'blood-well' && heal) bloodWell(a, b, t, heal)
  if (a.p.augment === 'execution-mandate') for (const s of skills) refund(a, s, t, 0.4)
  if (a.p.augment === 'flow-state' && refundSlot(a, t, 'secondary', null, 1)) {
    a.resets++
    log(a, 'Flow State reset Evade')
  }
  if (a.p.augment === 'endless-hunt') {
    if (refundBasics(a, t, null, 1)) a.resets++
    // Both stat readers share the entered total. Keep new stacks local to this trial.
    a.stats = { ...a.stats, physicalPenetration: (a.stats.physicalPenetration ?? 0) + 1 }
    a.build = { ...a.build, total: a.stats }
    log(a, 'Endless Hunt · gained physical penetration')
  }
  if (h === 'feng-mao') {
    refund(a, 'alternative', t, 0.8)
    if (a.tower && a.side !== a.tower.side) a.diveExitUntil = t + 3
    if (kill) {
      const execution = a.shatterTarget === b
      if (execution) {
        a.shatterUntil = t + 14
        log(a, 'Execution unlocked Earth Shatter')
      }
      if (a.p.augment === 'ichorous-glaive' && heal)
        heal(a, value(a, a, execution ? 'Execution heal' : 'Ordinary kill'), t, a)
    }
  }
  if (h === 'kira' || h === 'wraith') {
    a.cd.secondary = t
    log(a, 'Takedown refreshed mobility')
  }
  if (kill && a.p.augment === 'prosperous-path' && a.spells[0]?.spirit && a.hp < a.max) {
    heal(a, value(a, a, 'Spirit stance kill'), t, a)
    log(a, 'Prosperous Path · Spirit kill restored health')
  }
  if (h === 'valmont') {
    const mana = [3, 3, 4, 4, 5, 5, 6, 7, 8, 10, 12, 15, 18, 21, 24, 27, 30, 33][a.p.level - 1]
    a.mana = Math.min(a.stats.mana, a.mana + mana + a.stats.mana * 0.35)
  }
  if (h === 'zarus' && a.rival === b && a.arenaUntil > t) {
    add(a, 'coliseum', 2 + 3 * a.p.ranks.ultimate)
    log(a, 'Coliseum granted permanent power')
  }
  if (h === 'scarlett') a.mana = Math.min(a.stats.mana ?? 100, a.mana + 100)
  if (h === 'serath') {
    a.visages ??= []
    a.visages.push({ x: b.x, y: b.y, until: t + 10 })
    collectVisages(a, t, heal)
  }
}
