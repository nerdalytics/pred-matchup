import { ccBuffered } from './cc-buffering.js'
import { abilityCritEffect, critDamage, critMultiplier } from './critical.js'
import { area } from './fight-blessings.js'
import { hitsPerCast } from './fight-profile.js'
import { killBonuses, xyrisFactor } from './kills.js'
import { cooldownTiming } from './scaling.js'
import { armorModifiers } from './targets.js'

const slots = ['primary', 'alternative', 'secondary', 'ultimate']
export const terms = [
  '',
  'power',
  'magicalPower',
  'health',
  'bonusHealth',
  'missingHealth',
  'targetHealth',
  'targetCurrentHealth',
  'targetMissingHealth',
  'bonusAttackSpeed',
]
const kinds = ['', 'physical', 'magical', 'true', 'heal', 'shield', 'buff', 'damage']

// The numeric port only accepts projected, full-health solo builds. If an
// assumption fails the caller scores both participants with the JS engine.
function check(valid, field = 'loadout') {
  if (!valid) throw new RangeError(`Unsupported duel profile: ${field}`)
}
export function packProfile({ offsets: A, length: profileSize, ids, flags, labels }, r, pr) {
  const code = (id) => ids[id] ?? 0
  r.fill(0)
  const { p, stats: s, base, build, spells, melee, range, attackMovement, edenOther } = pr
  // These guards document the zero-valued fields in the fixed 1v1 kernel.
  check(code(p.hero) > 0, `Unmapped hero ${p.hero}`)
  check(!p.crest || code(p.crest) > 0, `crest ${p.crest}`)
  check(p.level === 18, 'p.level')
  check(p.hp === 100, 'p.hp')
  check(p.potion === 'refillable', 'p.potion')
  check(p.items.length === 6, 'p.items.length')
  check(!pr.primal)
  check(pr.basics.length <= 3 && (edenOther?.basics.length ?? 0) <= 3 && spells.length <= 4)
  const fields = {
    hero: code(p.hero),
    aug: code(p.augment),
    crest: code(p.crest),
    eternal: code(p.eternal),
    support: +(p.role === 'Support'),
    melee: +melee,
    range,
    speed: s.movementSpeed,
    penalty: attackMovement.penalty,
    penaltyTime: attackMovement.duration,
    max: s.health,
    maxMana: s.mana ?? 0,
    regen: s.healthRegen ?? 0,
    manaRegen: s.manaRegen ?? 0,
    ad: s.physicalPower,
    ap: s.magicalPower ?? 0,
    attackSpeed: s.attackSpeed,
    fixedSpeed: pr.fixedSpeed ?? 1,
    fixedDuel: +!!pr.fixedDuel,
    attackTime: s.basicAttackTime,
    physical: s.physicalArmor,
    magical: s.magicalArmor,
    basePhysical: base.physicalArmor,
    baseMagical: base.magicalArmor,
    baseHealth: base.health,
    basePower: base.physicalPower,
    baseRegen: base.healthRegen ?? 0,
    baseSpeed: base.movementSpeed,
    baseMana: base.mana ?? 0,
    hasMana: +!!s.mana,
    penetration: s.physicalPenetration ?? 0,
    baseAttackSpeed: base.attackSpeed,
    magicFactor: build.magicalPowerFactor ?? 1,
    attackRange: s.attackRange ?? 0,
    ultimateHaste: s.ultimateHaste ?? 0,
    abilityHaste: s.abilityHaste ?? 0,
    hybrid: s.hybridPenetration ?? 0,
    crit: s.critChance ?? 0,
    critMultiplier: critMultiplier(p),
    critDamage: critDamage(p),
    life: s.lifesteal ?? 0,
    magicLife: s.magicalLifesteal ?? 0,
    vamp: s.omnivamp ?? 0,
    tenacity: s.tenacity ?? 0,
    flatP: (build.total.physicalPenetration ?? 0) + (build.total.hybridPenetration ?? 0),
    flatM: (build.total.magicalPenetration ?? 0) + (build.total.hybridPenetration ?? 0),
    takedowns: p.conditions.takedowns ?? 0,
    itemFactor: p.eternal === 'demiurge' ? 1.1 : 1,
    hp: (s.health * p.hp) / 100,
    mana: s.mana ?? 0,
    bark: 100,
    potion: p.role === 'Jungle' ? 0 : 2,
    maliceSince: pr.malice ? -pr.malice : 0,
    pendulumSince: pr.pendulum ? -pr.pendulum / 25 : 0,
    momentum: pr.momentum ?? -1,
    tremor: pr.tremor ?? -1,
    zeroG: pr.zeroG ?? -1,
    aid: s.healShieldPower ?? 0,
    heroPower: pr.heroPower ?? 0,
    extra: pr.extra,
    finished: pr.finishedItems,
    attackRate: s.attackRate ?? 1,
    rateOther: edenOther?.stats.attackRate ?? 1,
    itemHaste: build.itemAbilityHaste ?? 0,
    malice: pr.malice ?? 0,
    pendulum: pr.pendulum ?? 0,
    initialLumos: killBonuses(p).lumos,
    devourer: killBonuses(p).stacks,
    xyris: xyrisFactor(p),
    spellCount: spells.length,
  }
  if (edenOther) {
    Object.assign(fields, {
      adOther: edenOther.stats.physicalPower,
      speedOther: edenOther.stats.movementSpeed,
      rangeOther: edenOther.range,
      penaltyOther: edenOther.attackMovement.penalty,
      penaltyTimeOther: edenOther.attackMovement.duration,
    })
    for (const k of Object.keys(s))
      if (!['physicalPower', 'movementSpeed', 'attackRate', 'health'].includes(k))
        check(s[k] === edenOther.stats[k], k)
    check(pr.extra === edenOther.extra, 'pr.extra')
  }
  for (const id of p.items) if (flags.has[id]) fields[flags.has[id]] = 1
  for (const id of p.minors) if (flags.minor[id]) fields[flags.minor[id]] = 1
  for (const [key, value] of Object.entries(p.conditions))
    if (flags.cond[key]) fields[flags.cond[key]] = +value
  for (const [k, v] of Object.entries(fields)) {
    check(k in A && A[k] < profileSize && Number.isFinite(v), `${p.hero} ${k} ${v}`)
    r[A[k]] = v
  }
  const pen = armorModifiers(p, build)
  for (const [k, v] of [
    ['penP', pen.physical],
    ['penM', pen.magical],
  ]) {
    check(v.length <= 5)
    for (let j = 0; j < 5; j++) r[A[k] + j] = v[j] ?? 1
  }
  let n = 0
  const rows = new Map()
  function add(row) {
    if (!row) return 0
    if (rows.has(row)) return rows.get(row)
    const j = ++n
    check(j < 40)
    rows.set(row, j)
    r[A.raw + j] = row.raw ?? 0
    r[A.factor + j] = row.factor ?? 1
    r[A.value + j] = row.value ?? 0
    const kind = kinds.indexOf(row.kind)
    check(kind >= 0, row.kind)
    r[A.kind + j] = kind
    let m = 0
    for (const term of row.terms || []) {
      const idx = terms.indexOf(term.field === 'bonusPower' ? 'power' : term.field)
      if (idx <= 0) continue
      check(m < 4)
      r[A.termField + j * 4 + m] = idx
      r[A.termIn + j * 4 + m] = term.input
      r[A.termRate + j * 4 + m] = term.rate
      m++
    }
    r[A.termCount + j] = m
    return j
  }
  for (const row of pr.formulas)
    if (row.kind !== 'cooldown') {
      const j = add(row)
      if (labels[row.label] && !r[A[labels[row.label]]]) r[A[labels[row.label]]] = j
    }
  r[A.passive] = add(pr.passive)
  r[A.song] = add(pr.song)
  r[A.rumblePower] = add(pr.rumblePower)
  for (let i = 0; i < pr.basics.length; i++) r[A.basicRow + i] = add(pr.basics[i])
  if (edenOther)
    for (let i = 0; i < edenOther.basics.length; i++) r[A.basicRow + 3 + i] = add(edenOther.basics[i])
  for (const [j, key] of slots.entries()) {
    r[A.rank + j] = p.ranks[key] ?? 0
    r[A.area + j] = +!!area(pr, key)
  }
  for (const form of [0, 4]) {
    const subs = form ? edenOther?.spells || pr.wukongOther : spells
    if (!subs) continue
    for (const [i, s] of subs.entries()) {
      const k = slots.indexOf(s.slot),
        j = form + k
      if (!form) r[A.order + i] = k
      else check(r[A.order + i] === k, 'r[A.order + i]')
      check(k >= 0 && s.rows.length <= 4)
      r[A.enabled + j] = 1
      r[A.cost + j] = s.cost
      r[A.cooldown + j] = s.cooldown
      r[A.type + j] = code(s.type)
      r[A.sustain + j] = +!!s.sustain
      r[A.healOnly + j] = +!!s.healOnly
      r[A.stun + j] = s.stun || 0
      r[A.control + j] = code(s.control?.kind)
      r[A.duration + j] = s.control?.duration[Math.min(s.control.duration.length, s.rank) - 1] ?? s.stun ?? 0
      r[A.delay + j] = s.control?.delay ?? 0
      r[A.projSpeed + j] = s.control?.speed ?? 0
      r[A.offensive + j] = +!!(
        s.stun ||
        (s.control && s.control.kind !== 'cleanse') ||
        s.rows.some((x) => ['physical', 'magical', 'true'].includes(x.kind))
      )
      r[A.maxRange + j] = s.control?.maxRange ?? 0
      r[A.windup + j] = s.windup ?? 0
      r[A.buffered + j] = +ccBuffered(form && edenOther ? edenOther : pr, s.slot)
      const effect = abilityCritEffect(p, s.slot)
      r[A.critSpell + j] = effect ? critMultiplier(p, effect) : 0
      for (const [z, row] of s.rows.entries()) {
        const v = add(row)
        r[A.row + j * 4 + z] = v
        r[A.rowHits + v] = hitsPerCast(form && edenOther ? edenOther : pr, s, row)
        r[A.isHaste + v] = +row.label.toLowerCase().includes('attack speed')
        r[A.meleeSpin + v] = +(row.label === 'Melee spin')
        r[A.perVengeance + v] = +!!row.perVengeanceStack
      }
      if (p.hero === 'khaimera' && k === 3)
        r[A.cullBonus] =
          (s.rows[0].terms.find((t) => t.field === 'bonusPower')?.amount ?? 0) * s.rows[0].factor
      if (p.hero === 'lt-belica' && k === 1)
        r[A.bombFactor] = +!!s.rows[0].factors?.some(
          (f) => f.sourceId === 'augment-lt-belica-devastating-bombs',
        )
    }
    if (edenOther) {
      r[A.cooldown + form + 2] = cooldownTiming(s, 'secondary', 0.3).value
      r[A.type + form + 2] = code('UTILITY')
    }
    if (pr.wukongOther) r[A.type + form + 3] = code('UTILITY')
  }
  for (let i = 0; i < r.length; i++) check(Number.isFinite(r[i]), i)
}
