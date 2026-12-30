import { applyControl } from './cc.js'
import { area, blessingPower } from './fight-blessings.js'
import { canDisplace, gap, travel } from './position.js'
export const living = (a, t) => a.hp > 0 && !a.buff.stasis && !(a.hidden > t)
export const pinned = (a, t) => a.rootUntil > t || a.debuff.ground
export function grant(a, values, until, crest) {
  const active = a.buffs.find((buff) => buff.crest === crest)
  if (active) active.until = Math.max(active.until, until)
  else a.buffs.push({ values, until, crest })
  Object.assign(a.buff, values)
}
export function slow(a, t, amount, duration, decay = false) {
  if (a.immuneUntil > t || a.buff.slowImmune) return
  if (a.slowUntil > t && a.slow > amount) return
  a.slow = amount
  a.slowUntil = t + duration
  a.slowDuration = decay ? duration : 0
}

export function impair(a, values, until) {
  Object.assign(a.debuff, values)
  a.crestExpiry ??= {}
  for (const key of Object.keys(values)) a.crestExpiry[key] = until
  a.debuffUntil = Math.max(a.debuffUntil ?? 0, until)
}

export function crestArea(a, b, t, enemies, action, { hit, heal, immobilize }) {
  const id = a.p.crest
  const origin = id === 'exodus' ? { x: b.x, y: b.y } : a
  const reach = id === 'exodus' ? 350 : id === 'rift-walkers' ? 625 : 550
  let dealt = 0
  let hits = 0
  if (id === 'nex') a.sow = []
  for (const other of enemies) {
    if (!living(other, t) || gap(origin, other) > reach) continue
    if (id === 'rift-walkers') {
      if (canDisplace(other, t)) travel(other, a, 625)
      continue
    }
    const damage = hit(a, other, action.damage, action.kind, t)
    dealt += damage
    if (id === 'judgement' && damage) heal(a, action.heal * (hits++ ? 0.5 : 1), t)
    if (id === 'nex') slow(other, t, 0.2, 1)
    if (id === 'exodus' && other.hp && !(other.immuneUntil > t)) {
      if (applyControl(a, other, { stun: action.stun }, t)) immobilize(a, other, t)
      if (canDisplace(other, t)) travel(other, a, -350)
      impair(other, action.enemyBuff, t + action.enemyDuration)
    }
  }
  if (id === 'saphirs-mantle') {
    const bonus = a.max * 0.1
    a.max += bonus
    a.hp += bonus
    a.mantle = { until: t + 6, bonus, growth: dealt * 0.2 }
  }
}
export function crestFields(a, t, allies, enemies, action, { hit, heal }) {
  const origin = { x: a.x, y: a.y }
  const id = a.p.crest
  if (id === 'tempest') {
    let next = t
    a.field = (time) => {
      if (time >= t + 7) return false
      if (time < next) return true
      next = time + 1
      const targets = enemies
        .filter((x) => living(x, time) && gap(a, x) <= 900)
        .sort((l, r) => gap(a, l) - gap(a, r))
      for (let i = 0; i < 3 && targets.length; i++) {
        const target = targets[i % targets.length]
        const amount = action.buff.pulse * (i >= targets.length ? 0.2 : 1)
        heal(a, 0.35 * hit(a, target, amount, 'magical', time), time)
      }
      return true
    }
  } else if (id === 'iceskorn-talons') {
    a.field = (time) => {
      if (time >= t + 8) return false
      for (const ally of allies)
        if (ally.hp && gap(origin, ally) <= 700) grant(ally, action.buff, time + 3, id)
      for (const other of enemies)
        if (living(other, time) && gap(origin, other) <= 700) slow(other, time, 0.1, 0.125)
      return true
    }
  } else if (id === 'winters-fury') {
    const struck = new Set()
    a.field = (time) => {
      for (const other of enemies) {
        if (
          !living(other, time) ||
          struck.has(other) ||
          gap(origin, other) > 800 * Math.min(1, (time - t) / 3)
        )
          continue
        struck.add(other)
        hit(a, other, action.damage, 'magical', time)
        slow(other, time, 0.5, 2.5, true)
        impair(other, action.enemyBuff, time + action.enemyDuration)
      }
      return time < t + 3
    }
  } else if (id === 'gamma-gloop') {
    let start
    a.field = (time) => {
      if (start === undefined) {
        if (a.airborne > time || a.hoverUntil > time) return true
        start = time
        Object.assign(origin, { x: a.x, y: a.y })
      }
      if (time >= start + 5) return false
      for (const other of enemies) {
        if (!living(other, time) || gap(origin, other) > 550) continue
        if (start === time) {
          hit(a, other, action.damage, 'magical', time)
          if (!(other.immuneUntil > time)) impair(other, action.enemyBuff, time + action.enemyDuration)
        }
        slow(other, time, 0.3, 0.125)
      }
      return true
    }
  } else {
    let expires = t + 150
    const bounce = (actors, opponents, time) => {
      // Patch 1.12.6 specifies placement only. Later jumps use estimated contact.
      const radius = time === t ? 110 : 300
      for (const actor of actors) {
        if (
          actor.hp > 0.4 * actor.max ||
          !living(actor, time) ||
          gap(origin, actor) > radius ||
          pinned(actor, time) ||
          actor.ccUntil > time ||
          actor.sporeReady > time
        )
          continue
        const enemy = opponents.find((x) => living(x, time))
        if (!enemy) continue
        expires = Math.min(expires, time + 12)
        actor.sporeReady = time + 5
        actor.airborne = time + 1
        travel(actor, enemy, -600)
        a.interactions?.add('Starshroom bounce')
      }
    }
    a.field = (time) => {
      if (time >= expires) return false
      bounce(allies, enemies, time)
      bounce(enemies, allies, time)
      return true
    }
  }
  a.field(t)
}
const abilitySlots = new Set(['primary', 'alternative', 'secondary', 'ultimate'])
const allyNearby = (a) => a.allies?.some((other) => other !== a && other.hp > 0 && gap(a, other) <= 1000)

function supportCharge(a, t) {
  if (!allyNearby(a)) return false
  if (a.chargeAt == null) {
    a.chargeAt = t + 30
    a.crestCharges = 3
  }
  while (a.chargeAt <= t) {
    a.chargeAt += 30
    a.crestCharges = Math.min(3, a.crestCharges + 1)
  }
  if (!a.crestCharges) return false
  if (a.crestCharges === 3) a.chargeAt = t + 30
  a.crestCharges--
  a.interactions?.add('Support crest charge spent')
  return true
}

function quest(a, b, t, slot, lost, hit, heal) {
  const basic = slot === 'basic'
  const spell = abilitySlots.has(slot)
  switch (a.p.crest) {
    case 'marksman-crest':
    case 'sharpshooter-crest':
      if (basic) heal(a, 1, t)
      break
    case 'rogue-crest':
    case 'assassin-crest':
    case 'occult-crest':
    case 'warlock-crest':
      if (spell) heal(a, 3, t)
      break
    case 'magician-crest':
    case 'wizard-crest':
      if (spell) a.mana = Math.min(a.stats.mana ?? 0, a.mana + 4)
      break
    case 'warrior-crest':
    case 'champion-crest':
      if (lost) a.recoveryUntil = t + 10
      break
    case 'guardian-crest':
    case 'warden-crest':
      if (lost && supportCharge(a, t)) heal(a, a.p.crest === 'guardian-crest' ? 20 : 30, t)
      break
    case 'consort-crest':
    case 'keeper-crest':
      if (lost && b.hp && supportCharge(a, t)) {
        a.crestProc = true
        hit(a, b, a.p.crest === 'consort-crest' ? 10 : 15, 'magical', t)
        a.crestProc = false
      }
      break
  }
}

function collect(a, b, t) {
  if (b.hp || b.crestClaimed || b.revivalAt || b.reviveAt) return
  b.crestClaimed = true
  if (a.killWindow > t && a.hp) {
    a.recastUntil = t + 6
    a.crestReady = t
    a.killWindow = 0
    a.interactions?.add('Pacifier recast unlocked')
  }
  if (b.condemned)
    for (const [actor, end] of b.condemned) {
      if (end <= t || !actor.hp) continue
      actor.souls = (actor.souls ?? 0) + 1
      actor.obeliskPower = actor.souls * (actor.build?.magicalPowerFactor ?? 1)
      actor.interactions?.add('Obelisk collected a soul')
    }
  if (b.ortus)
    for (const [actor, last] of b.ortus) {
      const active = actor.buffs.find((buff) => buff.crest === 'ortus' && buff.until > t)
      if (!active || !actor.hp || t - last > 5) continue
      active.until = t + 7
      actor.ortusPower = (actor.ortusPower ?? 0) + 3
      actor.interactions?.add('Ortus refreshed on takedown')
    }
}

function empowered(a, b, t, kind, slot, lost, hit, heal) {
  if (a.pacifier?.until > t && kind === 'physical') {
    const raw = a.pacifier.raw * (b.hp + lost < b.max * 0.2 ? 2.5 : 1)
    a.pacifier = null
    if (b.hp) hit(a, b, raw, 'physical', t)
    a.interactions?.add('Pacifier empowered a hit')
  }
  if (a.witch?.until > t && lost) {
    const amount = b.max * a.witch.rate
    a.witch = null
    heal(a, hit(a, b, amount, 'true', t), t)
    a.interactions?.add('Witchstalker empowered a hit')
  }
  if (a.obelisk && slot === 'basic') {
    const damage = a.obelisk
    a.obelisk = 0
    b.condemned ??= new Map()
    b.condemned.set(a, t + 3)
    if (b.hp) hit(a, b, damage, 'magical', t)
  }
}

// Credit each successful basic once. The empowered hit may cause a second
// damage event, but cannot spend a second charge or generate another swing.
export function crestHit(a, b, t, kind, slot, lost, hit, heal) {
  if (lost && (b.p.crest === 'titan-crest' || b.p.crest === 'goliath-crest')) b.recoveryUntil = t + 10
  const crest = a.p.crest
  if (crest && !a.crestProc) {
    if (crest.endsWith('-crest')) quest(a, b, t, slot, lost, hit, heal)
    else if (crest === 'pacifier' || crest === 'witchstalker' || crest === 'obelisk')
      empowered(a, b, t, kind, slot, lost, hit, heal)
    else if (crest === 'typhoon' && slot === 'basic') {
      a.cyclone = a.cycloneUntil > t ? Math.min(4, a.cyclone + 1) : 1
      a.cycloneUntil = t + 3
      a.cycloneSpeed =
        a.cyclone *
        (3 + 0.03 * ((a.stats.magicalPower ?? 0) + blessingPower(a, 'magical') + (a.itemMagic ?? 0)))
    } else if (crest === 'brutallax' && slot === 'basic') {
      const active = a.buffs.find((buff) => buff.crest === 'brutallax' && buff.until > t)
      if (active) {
        active.until += 0.5
        a.interactions?.add('Brutallax tenacity extended')
      }
    } else if (crest === 'nex' && lost && !(a.crestReady > t)) {
      a.sow = (a.sow ?? []).filter((s) => s.until > t)
      a.sow.push({ amount: lost * (area(a, slot) ? 0.08 : 0.18), until: t + 4 })
    } else if (crest === 'ortus' && lost) {
      b.ortus ??= new Map()
      b.ortus.set(a, t)
    }
  }
  if (!b.hp) collect(a, b, t)
}

function dart(a, t, hit) {
  const dart = a.dart
  if (t < dart.impact) return
  const { target, action } = dart
  if (!target.hp || target.buff.stasis || t >= dart.impact + 2.5) {
    a.dart = null
    return
  }
  if (!dart.marked) {
    dart.marked = true
    hit(a, target, action.extraTrue, 'true', t)
  }
  if (!target.hp || pinned(a, t) || a.ccUntil > t || a.silenceUntil > t || a.buff.stasis || !a.hp) return
  a.dart = null
  a.x = target.x
  a.y = target.y
  hit(a, target, action.damage, 'physical', t)
  slow(target, t, 0.7, 1)
  a.interactions?.add('Abyssal Dart teleport')
}

export function crestTick(a, t, dt, _enemies, hit, heal) {
  if (a.crestExpiry)
    for (const key of Object.keys(a.crestExpiry)) {
      if (a.crestExpiry[key] > t) continue
      delete a.crestExpiry[key]
      delete a.debuff[key]
    }
  if (a.hp && a.field && !a.field(t)) a.field = null
  if (a.dart) dart(a, t, hit)
  if (a.cycloneUntil <= t) {
    a.cyclone = 0
    a.cycloneSpeed = 0
    a.cycloneUntil = undefined
  }
  if (a.rewind?.at <= t) {
    a.x = a.rewind.x
    a.y = a.rewind.y
    a.rewind = null
    a.interactions?.add('Time-Flux Band returned to mark')
  }
  if (a.hp && a.mantle?.until <= t) {
    const { growth, bonus } = a.mantle
    a.max += growth - bonus
    a.hp = Math.max(1, Math.min(a.max, a.hp + growth - bonus))
    a.mantle = null
    if (growth) a.interactions?.add('Saphir’s Mantle gained max health')
  }
  if (a.recoveryUntil >= t && t > 0) {
    const tank = a.p.crest === 'titan-crest' || a.p.crest === 'goliath-crest'
    heal(a, dt * (tank ? 0.001 * a.max : 0.008 * (a.stats.physicalPower ?? 0)), t)
  }
}
