import { effectiveArmor } from './targets.js'
import { crestAction } from './crest-combat.js'
import { basicHit, hitValue } from './fight-profile.js'

// Labels reference only extra fight logic. Stats and scaling always come from
// the normal build calculator. See data/combat.md for the model's boundaries.
const timed = new Set([
  'vermis',
  'krix',
  'marrow',
  'thraex',
  'xyris',
  'knell',
  'vesh',
  'weald',
  'aion',
  'mechadrive',
  'melting-point',
  'breach',
  'iron-will',
  'eviscerate',
  'thick-hide',
  'dominance',
  'furor',
  'brace',
  'the-tenth-seal',
  'crush',
  'festering-wounds',
  'limit-break-echo',
  'focal-lens',
  'kinetic-waltz',
])

export const timedChoice = (id) => timed.has(id)
export const combatItems = new Set([
  'sky-splitter',
  'imperator',
  'dust-devil',
  'fire-blossom',
  'tainted-rounds',
  'tainted-guard',
  'megacosm',
  'plasma-blade',
  'vanquisher',
  'basilisk',
  'viper',
  'ruthless-broadsword',
  'magnify',
  'entropy',
  'demolisher',
  'the-perforator',
  'zealous-tomahawk',
  'caustica',
  'scalding-sceptre',
])
const fraction = (a) => a.hp / a.max
const minor = (a, id) => a.p.minors.includes(id)
const item = (a, id) => a.p.items.includes(id)
const eternal = (a, id) => a.p.eternal === id
const low = (a, b) => (fraction(a) < fraction(b) ? a : b)
const resist = (a, time) =>
  100 /
  (100 +
    (a.stats.tenacity ?? 0) +
    (a.buff.tenacity ?? 0) +
    (minor(a, 'brace') && time < 2.5 && !a.p.conditions['minor-vermis-0-brace-active'] ? 100 : 0))

export function heal(a, n, t) {
  if (a.hp <= 0 || !n) return
  const restored = Math.min(a.max - a.hp, n * (a.blight > t ? 0.55 : 1))
  a.hp += restored
  a.healing += restored
}
function protect(a, n, t) {
  if (n > 0) a.shields.push({ amount: n, until: t })
}
function healthLoss(a, n) {
  let left = n
  for (const shield of a.shields) {
    const blocked = Math.min(shield.amount, left)
    shield.amount -= blocked
    left -= blocked
  }
  const loss = Math.min(a.hp, left)
  a.hp -= loss
  return loss
}

function multiplier(a, b, t, kind, slot) {
  if (kind === 'true') return 1
  let factor = (1 - (a.debuff.weaken ?? 0)) * (1 - (b.buff.reduction ?? 0))
  if (b.debuff.owner === a) factor *= 1 + (b.debuff.expose ?? 0)
  if (kind === 'magical') factor *= 1 + (b.debuff.magicExpose ?? 0)
  if (minor(b, 'brace') && t < 2.5) factor *= 0.9
  if (minor(a, 'eviscerate') && fraction(b) > 0.8) factor *= 1.15
  if (minor(a, 'melting-point') && b.stats.physicalArmor > 125) factor *= 1.1
  if (minor(a, 'the-tenth-seal') && a.p.level >= 10 && slot === 'ultimate') factor *= 1.05
  if (eternal(a, 'xyris')) factor *= 1.03
  if (a.mark === b && a.markUntil > t) factor *= 1.03 + 0.004 * a.p.level
  if (b.mark === a && b.markUntil > t) factor *= 1 - (0.015 + 0.0035 * b.p.level)
  return factor
}

function mitigation(a, b, kind, slot, t) {
  if (kind === 'true' || (a.p.hero === 'murdock' && slot === 'ultimate')) return 1
  let armor = b.stats[`${kind}Armor`] * (1 + (b.buff.armor ?? 0))
  if (b.rustUntil > t && !a.p.conditions.rust) armor *= 1 - b.rust
  if (kind === 'physical') {
    if (b.breach > t && !a.p.conditions.breach) armor *= 0.65
    if (b.lens > t && !a.p.conditions['augment-eden-focal-lens-active']) armor *= 0.75
    if (b.corrodeUntil > t && !a.p.conditions.corrode) armor *= 1 - 0.045 * b.corrode
  } else if (b.magnifyUntil > t && !a.p.conditions.magnify) armor *= 1 - 0.06 * b.magnify
  const net = effectiveArmor(a.p, a.build, kind, slot, { [`${kind}Armor`]: armor })
  return 100 / (100 + Math.max(0, net))
}

function hit(a, b, raw, kind, t, slot = 'effect') {
  if (!raw || b.hp <= 0 || b.buff.stasis) return 0
  let power = raw * multiplier(a, b, t, kind, slot)
  if (slot !== 'effect' && minor(b, 'thick-hide')) power = Math.max(0, power - 5 - b.p.level)
  const lost = healthLoss(b, power * mitigation(a, b, kind, slot, t))
  a.damage += lost
  if (b.buff.reflect && a.hp > 0)
    healthLoss(a, power * b.buff.reflect * mitigation(b, a, 'magical', 'effect', t))
  if (b.hp > 0 && item(a, 'vanquisher') && fraction(b) < 0.05) {
    a.damage += b.hp
    b.hp = 0
  }
  const marrow = eternal(a, 'marrow')
    ? (0.06 + 0.01 * Math.floor((a.p.level - 1) / 5)) * (1 + 1.5 * (1 - fraction(a)))
    : 0
  const vamp =
    (a.stats.omnivamp ?? 0) +
    (a.buff.omnivamp ?? 0) +
    (slot === 'basic' ? (a.stats.lifesteal ?? 0) : 0) +
    (kind === 'magical' ? (a.stats.magicalLifesteal ?? 0) + (a.buff.magicalLifesteal ?? 0) : 0)
  heal(
    a,
    lost *
      (vamp / 100 +
        marrow +
        (a.p.hero === 'eden' && a.melee && a.p.ranks.secondary ? 0.02 + 0.04 * a.p.ranks.secondary : 0)),
    t,
  )
  if (!b.hp && minor(a, 'dominance')) heal(a, 100 + 0.15 * (a.max - a.hp), t)
  if (a.p.hero === 'eden' && slot !== 'ultimate' && slot !== 'effect' && lost) {
    const bonus = [0, 0.125, 0.3, 0.475, 0.65][Math.min(4, a.p.ranks.ultimate ?? 0)]
    a.heat = Math.min(300, a.heat + lost * (1 + bonus))
    a.decayAt = t + 3.5
  }
  return lost
}

function proc(a, b, t) {
  if (eternal(a, 'knell')) {
    b.rustStacks = b.rustUntil > t ? Math.min(4, b.rustStacks + 1) : 1
    b.rust = b.rustStacks * (0.02 + 0.002 * a.p.level)
    b.rustUntil = t + 4
  }
  if (a.corrodes) {
    b.corrode = b.corrodeUntil > t ? Math.min(6, b.corrode + 1) : 1
    b.corrodeUntil = t + 3
  }
  if (eternal(a, 'weald') && fraction(b) < 0.3 && (a.ready.get(b) ?? 0) <= t) {
    hit(
      a,
      b,
      (4 + Math.floor(Math.max(0, a.stats.attackSpeed - a.base.attackSpeed) / 30)) * (7 + a.p.level),
      'true',
      t,
    )
    a.ready.set(b, t + 10)
  }
}

function onBasic(a, b, t, damage, crit) {
  if (eternal(a, 'vermis')) {
    a.combo = a.combo.filter((r) => r.time >= t - 2.5 && r.target === b)
    a.combo.push({ time: t, target: b })
    if (a.combo.length >= 3) {
      hit(a, b, 25 + 7 * a.p.level, 'physical', t)
      a.procs++
      a.combo = []
    }
  }
  if (eternal(a, 'thraex')) {
    a.mark = b
    a.markUntil = t + 3
  }
  if (eternal(a, 'krix') && (a.ready.get(b) ?? 0) <= t) {
    const scale = a.melee ? 1 : 0.4
    a.max += 5 * scale
    const amount = Math.max(0.02 * a.max, 10 + (50 * (a.p.level - 1)) / 17) * scale
    heal(a, hit(a, b, amount, 'true', t), t)
    a.ready.set(b, t + 8 - (4 * (a.p.level - 1)) / 17)
  }
  if (minor(a, 'iron-will')) heal(a, damage * (crit ? 0.06 : 0.03), t)
  if (minor(a, 'mechadrive') && a.cd.secondary > t) {
    a.cd.secondary -= 0.1 * (a.cd.secondary - t)
    a.refunds++
  }
  if (item(a, 'tainted-rounds')) b.blight = t + 3
  if (item(b, 'tainted-guard')) {
    a.blight = t + 3
    burn(a, b, 'thorns', 30 + 0.3 * b.stats.physicalArmor, t, 3, 'physical')
  }
  if (item(a, 'dust-devil')) {
    a.dust = Math.min(5, (a.stackUntil > t ? a.dust : 0) + (crit ? 2 : 1))
  }
  if (item(a, 'plasma-blade')) a.plasma = Math.min(5, (a.stackUntil > t ? a.plasma : 0) + 1)
  a.stackUntil = t + 3
  if (a.p.hero === 'grux') burn(b, a, 'bleed', hitValue(a.passive, a, b), t, 5, 'physical', 6)
  if (a.p.hero === 'sparrow') {
    a.pierce = a.last === b ? Math.min(a.pierce + 1, 8) : 1
    hit(a, b, a.pierce * hitValue(a.passive, a, b), 'physical', t)
  }
  a.last = b
  proc(a, b, t)
}

function burn(target, owner, key, total, t, duration, kind, limit = 1) {
  const existing = target.burns.filter((x) => x.key === key && x.owner === owner)
  if (existing.length >= limit) target.burns.splice(target.burns.indexOf(existing[0]), 1)
  target.burns.push({ owner, key, kind, dps: total / duration, until: t + duration })
}

export function basic(a, b, t, random) {
  a.shots++
  const crit =
    random() * 100 < Math.min(100, (a.stats.critChance ?? 0) + (a.stackUntil > t ? a.plasma * 4 : 0))
  let raw = basicHit(a, b) * (crit ? (item(a, 'imperator') ? 1.8 : 1.5) : 1)
  if (a.p.hero === 'murdock' && a.shots % 6 === 0) raw += hitValue(a.passive, a, b)
  if (a.buff.onHit) raw += a.buff.onHit
  if (item(a, 'sky-splitter')) raw += Math.max(12, b.hp * (a.melee ? 0.05 : 0.035)) * a.itemFactor
  const damage = hit(a, b, raw, 'physical', t, 'basic')
  onBasic(a, b, t, damage, crit)
}

function clearCC(a) {
  a.ccUntil = 0
  a.silenceUntil = 0
  a.debuff = {}
  a.blight = 0
  a.breach = 0
  a.rustUntil = a.corrodeUntil = a.magnifyUntil = a.lens = 0
}

export function crest(a, b, t, allies) {
  const action = crestAction(a, b, t)
  if (!action || ((a.ccUntil > t || a.silenceUntil > t) && !action.cleanse)) return
  a.crestReady = t + action.cooldown
  a.activations++
  const recipients = action.team ? allies : [a]
  for (const ally of recipients) {
    if (!ally.hp) continue
    if (action.cleanse) clearCC(ally)
    if (action.heal) heal(ally, action.heal, t)
    if (action.shield) protect(ally, action.shield, t + action.shieldSeconds)
    if (action.buff) {
      ally.buffs.push({ values: action.buff, until: t + action.duration })
      Object.assign(ally.buff, action.buff)
      if (action.buff.pulse) ally.nextPulse = t
    }
  }
  if (action.damage) hit(a, b, action.damage, action.kind, t)
  if (action.extraTrue) hit(a, b, action.extraTrue, 'true', t)
  if (action.enemyBuff) {
    b.debuff = action.enemyBuff
    b.debuffUntil = t + action.enemyDuration
  }
  if (action.stun) b.ccUntil = Math.max(b.ccUntil, t + action.stun * resist(b, t))
  if (action.silence) b.silenceUntil = Math.max(b.silenceUntil, t + action.silence * resist(b, t))
}

function resetSkills(a, t) {
  for (const key of ['primary', 'secondary', 'alternative']) a.cd[key] = t
  a.resets++
}

export function upkeep(a, t, dt) {
  if (a.heat && a.decayAt <= t) a.heat = Math.max(0, a.heat - dt * 30)
  if (a.buffs.length) {
    a.buff = {}
    a.buffs = a.buffs.filter((buff) => {
      if (buff.until > t) {
        Object.assign(a.buff, buff.values)
        return true
      }
      if (buff.values.reset) {
        resetSkills(a, t)
        a.mana += 0.2 * ((a.stats.mana ?? 0) - a.mana)
      }
      return false
    })
  }
  if (a.debuffUntil <= t) a.debuff = {}
  if (a.shields.length) a.shields = a.shields.filter((s) => s.until > t && s.amount > 0)
  if (a.burns.length) {
    for (const burn of a.burns) if (t <= burn.until) hit(burn.owner, a, burn.dps * dt, burn.kind, t)
    a.burns = a.burns.filter((s) => s.until > t)
  }
  if (t > 0) heal(a, ((a.stats.healthRegen ?? 0) + (a.buff.regen ?? 0)) * dt, t)
  if (eternal(a, 'aion')) a.aion = a.aion.filter((until) => until > t)
  a.mana = Math.min(a.stats.mana ?? 0, a.mana + ((a.stats.manaRegen ?? 0) + a.aion.length) * dt)
}

export function pulses(a, b, t, distance) {
  if (a.buff.pulse && t >= a.nextPulse) {
    heal(a, 0.35 * hit(a, b, a.buff.pulse, 'magical', t), t)
    a.nextPulse = t + 1
  }
  if (item(a, 'fire-blossom') && distance < 550 && t >= a.flame) {
    const damage = 15 + 0.01 * (a.max - a.base.health)
    hit(a, b, damage * (1 + 0.05 * Math.min(8, a.flames++)) * a.itemFactor, 'magical', t)
    a.flame = t + 1
  }
}

function hitsPerCast(a, spell, row) {
  if (spell.slot === 'ultimate') {
    if (a.p.hero === 'eden' && !a.melee) return 4
    if (a.p.hero === 'argus') return 2 + spell.rank
    if (a.p.hero === 'twinblast') return 30 + Math.floor(0.1 * a.stats.attackSpeed)
    if (row.label === 'Each of eight hits') return 8
  }
  if (a.p.hero === 'eden' && row.label === 'Melee spin') return 4
  if (a.p.hero === 'argus' && spell.slot === 'secondary') return 4
  return 1
}

export function cast(a, b, spell, t, rng, accuracy, allies, minute) {
  const { slot, cost, cooldown, rows } = spell
  const waltz = a.p.augment === 'kinetic-waltz' && a.melee && slot === 'primary'
  a.cd[slot] = t + cooldown * (waltz ? 0.7 : 1)
  a.casts++
  if (a.p.hero === 'eden' && slot === 'ultimate') {
    a.heat = 0
    if (a.p.augment === 'limit-break-echo') resetSkills(a, t)
  } else a.mana = Math.max(0, a.mana - cost)
  if (eternal(a, 'aion') && a.aion.length < 5) a.aion.push(t + 8)
  const landed = rng() < accuracy
  const recipient = a.support ? allies.filter((x) => x.hp > 0).reduce(low, a) : a
  const stun = spell.stun
  if (stun && landed) {
    b.ccUntil = Math.max(b.ccUntil, t + stun * resist(b, t))
    if (minor(a, 'crush') && (a.ready.get(b) ?? 0) <= t) {
      hit(a, b, 0.08 * b.max, 'physical', t)
      a.ready.set(b, t + 8)
    }
    if (minor(a, 'festering-wounds')) b.blight = t + 3
  }
  let dealt = 0
  for (const row of rows) {
    const value = hitValue(row, a, b)
    if (row.kind === 'heal') heal(recipient, value, t)
    if (row.kind === 'shield') protect(recipient, value, t + 3)
    if (row.label.toLowerCase().includes('attack speed')) {
      a.haste = value
      a.hasteUntil = t + (a.p.hero === 'grux' ? 6 + 2 * spell.rank : a.p.hero === 'zarus' ? 3.5 : 4)
    }
    if (landed && ['magical', 'physical', 'true'].includes(row.kind)) {
      dealt += hit(a, b, value * hitsPerCast(a, spell, row) * (waltz ? 0.9 : 1), row.kind, t, slot)
    }
  }
  if (!dealt) return
  if (a.p.hero === 'wraith') {
    if (slot === 'primary') {
      a.marked = b
      a.markedUntil = t + 3
    }
    if (slot === 'alternative' && a.marked === b && t < a.markedUntil && a.detonation) {
      hit(a, b, hitValue(a.detonation, a, b), a.detonation.kind, t, slot)
      a.marked = null
    }
  }
  if (a.p.augment === 'focal-lens' && !a.melee && slot === 'primary') {
    b.lens = t + 4
    a.cd.primary -= 0.1 * cooldown
  }
  if (waltz && !a.p.conditions['augment-eden-kinetic-waltz-active']) a.waltzUntil = t + 1.5
  if (slot === 'ultimate' && minor(a, 'breach')) b.breach = t + 4
  if (a.extra) hit(a, b, a.extra, 'magical', t)
  if (item(a, 'megacosm'))
    burn(b, a, 'star', (0.025 * b.max + 0.06 * (b.max - b.base.health)) * a.itemFactor, t, 3, 'magical')
  if (item(a, 'magnify')) {
    b.magnify = b.magnifyUntil > t ? Math.min(5, b.magnify + 1) : 1
    b.magnifyUntil = t + 3
  }
  if (eternal(a, 'vesh')) burn(b, a, 'vesh', dealt * (0.07 + 0.0035 * minute), t, 3, 'true', 12)
  proc(a, b, t)
}

export function attackInterval(a, t) {
  let speed = (a.buff.speed ?? 0) + (a.hasteUntil > t ? a.haste : 0) + (a.stackUntil > t ? 3 * a.dust : 0)
  if (minor(a, 'furor') && t < 4 && !a.p.conditions['minor-xyris-0-furor-active'])
    speed += 0.175 * a.stats.attackSpeed
  if (['eden', 'revenant', 'legion'].includes(a.p.hero)) return 1 / (a.stats.attackRate ?? 1)
  return (
    1 /
    Math.min(item(a, 'cursed-ring') ? 4 : 3, (a.stats.attackSpeed + speed) / 100 / a.stats.basicAttackTime)
  )
}
