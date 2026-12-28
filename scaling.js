import {fightRanks} from './skill-order.js'
import {armorEstimate} from './targets.js'
import {abilities, buildStats, replaced} from './stats.js'

export const attributes = {
  power:'total physical power', bonusPower:'bonus physical power', magicalPower:'magical power',
  health:'max health', bonusHealth:'bonus health', missingHealth:'missing health', healthRegen:'health regen',
  targetHealth:'target max health', targetMissingHealth:'target missing health', targetCurrentHealth:'target current health',
  bonusPhysicalArmor:'bonus physical armor', bonusMagicalArmor:'bonus magical armor',
  physicalArmor:'physical armor', magicalArmor:'magical armor',
  physicalPenetration:'physical penetration', magicalPenetration:'magical penetration',
  mana:'max mana', bonusMana:'bonus mana', abilityHaste:'ability haste',
  attackSpeed:'attack speed', bonusAttackSpeed:'bonus attack speed', critChance:'crit chance'
}
export const outputs = {
  physical:'Physical damage', magical:'Magical damage', true:'True damage', damage:'Damage',
  heal:'Healing', shield:'Shield', buff:'Effect'
}

export function remainingArmor(shreds) {
  return shreds.reduce((remaining, rate) => remaining * (1 - rate / 100), 1)
}

export function ratingPercent(rating) {
  return 100 * rating / (100 + rating)
}

// Omeda v1.3, "New Stat: Ultimate Haste". Apply both ratings together
// for the ultimate, after any changes to the underlying cooldown.
export function cooldownHaste(total, slot) {
  return (total.abilityHaste ?? 0) + (slot === 'ultimate' ? total.ultimateHaste ?? 0 : 0)
}

export function cooldownTiming(total, slot, start) {
  const haste = cooldownHaste(total, slot)
  return {haste, value:start * 100 / (100 + haste)}
}

export function abilityCost(build, slot, base) {
  const rule = build.effects.find(r=>r.scope === slot && r.costFlat)
  return {value:Math.max(0,base + (rule?.costFlat ?? 0)), rule}
}

export function maxRank(db, hero, slot) {
  if (slot === 'basic' || slot === 'passive') return 1
  const rows = db.scaling[hero]?.[slot] ?? []
  const timing = db.timings.heroes?.[hero]?.[slot]
  const series = rows.flatMap(r => [r.base,...Object.values(r.terms)])
  return Math.max(1, timing?.cooldown?.values.length ?? 1, timing?.cost?.values.length ?? 1,
    ...series.map(value => Array.isArray(value) ? value.length : 1))
}

function inputs(p, {base, total, manaFromItems}) {
  const bonus = key => (total[key] ?? 0) - (base[key] ?? 0)
  return {...total, power:total.physicalPower, bonusPower:bonus('physicalPower'),
    bonusHealth:bonus('health'), missingHealth:total.health * (100 - p.hp) / 100,
    bonusPhysicalArmor:bonus('physicalArmor'), bonusMagicalArmor:bonus('magicalArmor'),
    bonusMana:p.hero === 'scarlett' ? manaFromItems : bonus('mana'), bonusAttackSpeed:bonus('attackSpeed'),
    targetHealth:p.targetMax, targetCurrentHealth:p.targetMax * p.targetHp / 100,
    targetMissingHealth:p.targetMax * (100 - p.targetHp) / 100}
}

const at = (value, rank) => Array.isArray(value) ? value[Math.min(rank, value.length) - 1] : value
const active = ['primary','secondary','alternative','ultimate']

// Only resolve reviewed conflicts between the combat export and these specific
// patch records. A later patch must be checked again. See data/scaling.md.
const reviewed = {73199:'1.14', 73282:'1.13', 73329:'1.14'}
export const exportSource = 'https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json'

function baseCooldown(db, hero, slot, rank, time, change) {
  if (change?.cooldownBase) return {seconds:at(change.cooldownBase,rank), source:change.url}
  const listed = at(time.values,rank)
  const combat = db.combat?.[hero]?.[slot]
  const seconds = combat?.cooldown?.[rank-1]
  if (Number.isFinite(seconds) && reviewed[combat.id] === time.version && seconds !== listed) {
    return {seconds, source:exportSource, conflict:{listed, version:time.version}}
  }
  return {seconds:listed, source:time.version}
}

// A formula describes one event. Separate hits, damage types, buffs and heals
// must not inherit each other's multipliers. Uncertain bases stay unknown.
export function calculate(db, p, build = buildStats(db,p), ranks = fightRanks(p)) {
  const hero = db.scaling[p.hero]
  if (!hero) return []
  const {base, total, effects} = build
  const values = inputs(p, build)
  const rows = []
  for (const slot of Object.keys(abilities)) {
    const rank = Math.min(ranks[slot] ?? 1, maxRank(db,p.hero,slot))
    const changes = effects.filter(r=>r.scope===slot)
    const extras = changes.filter(r=>r.extra).map(r=>({...r.extra,augment:r.name}))
    const conversion = changes.find(r=>r.kind)
    for (const original of [...(hero[slot] ?? []),...extras]) {
      const row = conversion && ['physical','magical'].includes(original.kind) ?
        {...original,kind:conversion.kind,also:[...(original.also??[]),conversion.url]} : original
      const index = row.levels ? row.levels.filter(level => level <= p.level).length :
        row.rankSlot ? ranks[row.rankSlot] ?? 1 : rank
      const start = row.base === 'basePower' ? base.physicalPower :
        row.estimateBaseGrowth ? row.base * (base.physicalPower / db.heroStats[p.hero].base.physicalPower) :
        row.base == null ? null : at(row.base, index) + (p.level - 1) * (row.perLevel ?? 0)
      const partial = row.estimateBaseGrowth ? p.level > 1 : start===null || !!row.partial
      const terms = Object.entries(row.terms).map(([field, ratios]) => {
        const scaling = row.rateScaling
        const baseRate = at(ratios,index)
        const rate = scaling ? baseRate + scaling.points * (values[scaling.field] ?? 0) / scaling.per : baseRate
        let input = values[field] ?? 0
        if (p.hero==='feng-mao' && slot==='passive' && field==='physicalPenetration') input = build.penetrationBasis ?? input
        if (p.hero==='steel' && slot==='passive') input = build.armorBasis[field] ?? input
        if (p.hero==='rampage' && slot==='ultimate' && field==='health' && p.conditions?.behemoth) input=build.beforeUltimate
        return {field, baseRate, rate, input, amount:row.step ? Math.floor(input / row.step) : input * rate / 100}
      })
      const raw = terms.reduce((sum,t) => sum + t.amount, start ?? 0)
      const damage = ['physical','magical','damage'].includes(row.kind)
      const factors = damage ? effects.filter(r => (r.scope === slot && r.multiplier) ||
        (active.includes(slot) && r.scope === 'ability' && r.minMultiplier)) : []
      // Omeda documents the individual boosts but not their combined order.
      const single = factors.length === 1 ? factors[0] : null
      let factor = at(single?.multiplier,rank) ?? 1
      if (p.hero==='legion' && slot==='basic') factor *= 1 + .0135 * (total.physicalPenetration ?? 0)
      if (p.hero==='khaimera' && slot==='passive' && p.augment==='lane-lurker')
        factor *= [0.75,0.85,0.95,1][Math.floor((p.level-1)/5)]
      const range = single?.minMultiplier ? [raw * single.minMultiplier, raw * single.maxMultiplier] : null
      let healing = ['heal','shield'].includes(row.kind) ? 1 + (total.healShieldPower ?? 0) / 100 : 1
      if (row.kind==='heal') healing *= changes.find(r=>r.healMultiplier)?.healMultiplier ?? 1
      if (p.hero==='greystone' && slot==='passive' && row.kind==='heal') healing *= (2-p.hp/100)*(p.hp<50?2:1)
      const result = {...row,start,slot,rank:index,terms,raw,factors,range,factor:factor*healing,
        value:raw*factor*healing,partial,damage}
      rows.push({...result,vs:armorEstimate(p,build,result)})
    }
    const time = db.timings.heroes?.[p.hero]?.[slot]?.cooldown
    const cd = changes.find(r=>r.cooldownBase || r.cooldownFlat || r.cooldownMultiplier)
    if ((time || cd?.cooldownBase) && active.includes(slot)) {
      const {seconds, source, conflict} = baseCooldown(db,p.hero,slot,rank,time,cd)
      const thrust = slot==='alternative' && p.augment==='master-of-spears' && !p.conditions?.['augment-zarus-master-of-spears-active']
      const start = Math.max(0,(seconds + (cd?.cooldownFlat ?? 0)) * (thrust ? 0.4 : cd?.cooldownMultiplier ?? 1))
      rows.push({slot, rank, kind:'cooldown', label:'Cooldown', start,
        ...cooldownTiming(total,slot,start), source:cd?.url ?? source, conflict})
    }
  }
  return rows
}

// Keep extra hits and unknown interpolation ranges outside the ability's
// damage total. One spell can have many ticks but only one eligible trigger.
export function specialEffects(build) {
  const scale = build.effects.find(r=>r.itemDamageMultiplier)?.itemDamageMultiplier ?? 1
  return build.effects.filter(r => r.scope === 'ability' && (r.flat != null || r.minMultiplier)).map(r => ({
    ...r, amount:r.flat == null ? null : (r.flat + r.ratio * (build.total[r.from] ?? 0)) * scale
  }))
}

export function compareSkills(db, player, slot, id, current = calculate(db,player), consumed) {
  if (!current.length) return []
  const after = calculate(db,replaced(player,slot,id,consumed))
  return current.flatMap((row,i) => {
    const next = after[i]
    if (row.factors?.length > 1 || next.factors?.length > 1) return []
    // Estimated base damage cancels in a swap unless the multiplier changes.
    const partial = row.partial && !row.estimateBaseGrowth
    const estimated = row.partial && row.estimateBaseGrowth && row.factor !== next.factor
    if (partial && row.factor !== next.factor) return []
    const equal = row.value.toFixed(2) === next.value.toFixed(2)
    if (equal && !!row.range === !!next.range) return []
    if (row.range || next.range) {
      // The unreported crit curve may differ between builds. Compare bounds
      // directly. Subtracting them would suggest a precise, unsupported gain.
      return [{slot:row.slot,label:row.label,kind:row.kind,partial:row.partial,
        fromRange:row.range ?? [row.value], toRange:next.range ?? [next.value]}]
    }
    return [{slot:row.slot, label:row.label, kind:row.kind, partial, estimated,
      from:row.value, to:next.value}]
  })
}
