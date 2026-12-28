import {baseCritDamage, critDamage} from './critical.js'
import {activeRules} from './loadout.js'
import {killBonuses} from './kills.js'
// Stat keys use the units in data/hero-stats.md and data/item-stats.md.
export const stats = {
  health: 'Health', mana: 'Mana',
  physicalPower: 'Physical power', magicalPower: 'Magical power',
  attackSpeed: 'Attack speed', basicAttackTime: 'BAT · Basic attack timer', attackRate: 'Attacks per second',
  critChance: 'Crit chance', critDamage: 'Crit damage', abilityHaste: 'Ability haste',
  ultimateHaste: 'Ultimate haste', physicalArmor: 'Physical armor', magicalArmor: 'Magical armor',
  tenacity: 'Tenacity', physicalPenetration: 'Physical pen.', magicalPenetration: 'Magical pen.',
  hybridPenetration: 'Hybrid pen.', lifesteal: 'Lifesteal', magicalLifesteal: 'Magic lifesteal',
  omnivamp: 'Omnivamp', healShieldPower: 'Heal & shield power',
  healthRegen: 'Health regen/s', manaRegen: 'Mana regen/s',
  movementSpeed: 'Move speed', attackRange: 'Attack range',
  cleave: 'Cleave', goldPerSecond: 'Bonus gold/s',
  healthRegenPercent: 'Health regen bonus', manaRegenPercent: 'Mana regen bonus',
  movementSpeedPercent: 'Move speed bonus'
}

export const abilities = {
  primary: 'Primary', secondary: 'Secondary', alternative: 'Alternate',
  ultimate: 'Ultimate', basic: 'Basic attack', passive: 'Passive'
}

export const maxLevel = 18
const percent = new Set(['attackSpeed', 'critChance', 'critDamage', 'lifesteal', 'magicalLifesteal',
  'omnivamp', 'healShieldPower', 'cleave'])

export function format(key, number, signed = false) {
  const value = Number(number.toFixed(key==='basicAttackTime' || key==='attackRate' ? 3 : 2))
  const unit = key.endsWith('Percent') || percent.has(key) ? '%' : key === 'basicAttackTime' ? 's' : ''
  return (value < 0 ? '−' : signed && value ? '+' : '') + Math.abs(value) + unit
}

export function baseStats(row, level) {
  if (!row) return {}
  const n = level - 1
  // Each successive level grants 70% to 130% of nominal growth, inclusive.
  const scale = n * (0.7 + 0.3 * (n - 1) / (maxLevel - 2))
  const result = {...row.base}
  for (const [key, growth] of Object.entries(row.growth)) result[key] += scale * growth
  return result
}

function conditionalStats(p, base, total, add) {
  const c = p.conditions ?? {}
  const armor = n => {add('physicalArmor', n); add('magicalArmor', n)}
  const rank = Math.min(3,p.ranks.ultimate ?? 1)-1
  if (p.hero === 'sevarog' && c.souls) {
    // Tier grants accumulate. Keep soul stacks separate from temporary HP.
    const tier = Math.min(4,Math.floor(c.souls / 40))
    add('health',2*c.souls + [0,40,120,300,650][tier])
    if (tier) add('omnivamp',5)
  }
  if (p.hero === 'terra' && (c.terraLearned || c.unyielding)) {
    armor([6,9,12][rank])
    if (c.unyielding) {
      armor([16,30,44][rank])
      add('tenacity',[50,100,150][rank])
    }
  }
  if (p.hero === 'greystone') add('physicalArmor',(4+.5*(p.level-1))*(2-p.hp/100))
  if (p.hero === 'gadget' && c.fda) add('magicalPower',Math.floor(c.fda/6))
  if (p.hero === 'akeron' && p.augment !== 'roar-of-torment') add('health',c.consumeHealth)
  if (p.hero === 'zarus') add('physicalPower',c.coliseumPower)
  if (p.hero === 'narbash' && c.nearby) {
    const gain = c.nearby * (2 + 0.5*(p.level-1))
    add('physicalPower',gain)
    armor(gain)
  }
  if (p.hero === 'wraith' && c.drone) {add('magicalPower',20); add('abilityHaste',10)}
  if (p.hero === 'lt-belica') {
    for (const [slot,level] of Object.entries(p.ranks)) if (level === (slot==='ultimate'?3:5)) add('abilityHaste',8)
  }
  if (p.eternal==='nihil' && c.doom) {
    const grant=c.doom*(1+.175*(p.level-1+(c.takedowns??0)))
    add('physicalPower',grant)
    add('magicalPower',2*grant)
    armor(grant)
  }
  if (p.items.includes('forticus') && c.forticus) add('health',.005*base.health*c.forticus)
  if (p.items.includes('soulbinder')) add('magicalPower',c.farseer)
  if (p.items.includes('citadel')) add('physicalArmor',5*Math.max(c.citadel??0,c.intimidation??0))
  if (p.items.includes('golems-gift') && c.golem) {
    add('magicalPower',4*c.golem)
    add('physicalArmor',4*c.golem)
  }
  if (p.items.includes('mistmeadow-buckler') && c.mistwood) add('magicalArmor',15)
  if (p.items.includes('transference') && c.ionizing) add('movementSpeedPercent',8)
  if (p.items.includes('crystalline-cuirass')) {
    add('magicalArmor',5*(c.cuirass??0))
    if (c.cuirass===5) add('movementSpeedPercent',12)
  }
  if (p.crest==='saphirs-mantle') add('health',c.saphirHealth)
  if (p.crest==='ortus') add('physicalPower',3*(c.ortusTakedowns ?? 0))
  if (p.crest==='obelisk') add('magicalPower',c.obeliskSouls)
  add('health',c.extraHealth)
  const beforeUltimate=total.health
  if (p.hero==='rampage' && c.behemoth) add('health',[200,450,700][rank])
  return beforeUltimate
}

// Estimated attacks per second during uninterrupted fire. A chain, reload or
// ability can change actual timing. See data/bat.md for sources and exceptions.
export function attackRate(player,values,ring=false) {
  const timer = values.basicAttackTime
  if (!(timer > 0) || !Number.isFinite(values.attackSpeed)) return
  if (player.hero==='eden') return player.conditions?.melee ? undefined : 8
  if (player.hero==='legion' || player.hero==='revenant') return 1/timer
  return Math.min(ring ? 4 : 3, values.attackSpeed/100/timer)
}

export function buildStats(db, player) {
  const base = baseStats(db.heroStats[player.hero], player.level)
  if (player.hero==='revenant' && base.basicAttackTime) base.basicAttackTime -= .006*(player.level-1)
  const total = {...base}
  if (player.hero || player.items.includes('imperator')) {
    base.critDamage = baseCritDamage(player)
    total.critDamage = critDamage(player)
  }
  const rules = activeRules(db,player)
  const c = player.conditions ?? {}
  const itemBonus = rules.find(r=>r.itemMultiplier)?.itemMultiplier ?? 1
  const ids = [player.crest, ...player.items].filter(Boolean)
  const effects = [...ids.flatMap(id=>db.modifiers?.[id] ?? []), ...rules]
  const statRules = effects.filter(r=>r.stat && r.scope!=='target')
  const add = (key,n) => {
    if (!n || (player.hero && !base.mana && ['mana','manaRegen','manaRegenPercent'].includes(key))) return
    const source = key.endsWith('Percent') ? key.slice(0,-7) : ''
    if (source && source in base) total[source] += base[source] * n / 100
    else total[key] = (total[key] ?? 0) + n
  }
  let manaFromItems=0
  for (const id of ids) {
    const scale = id === player.crest ? 1 : itemBonus
    for (const [key,amount] of Object.entries(db.itemStats[id] ?? {})) {
      add(key,amount*scale)
      if (key==='mana') manaFromItems += amount*scale
    }
  }
  // Orion and Shadebinder use the equipped items and crest before other haste sources.
  const itemAbilityHaste=(total.abilityHaste??0)-(base.abilityHaste??0)
  const earned = killBonuses(player)
  add('health',earned.health)
  add('physicalPower',earned.harvest + earned.lumos)
  add('mana',earned.magic + earned.physical)
  manaFromItems += earned.magic + earned.physical
  for (const rule of statRules) {
    if (rule.set!=null) total[rule.stat] = rule.set
    add(rule.stat,rule.flat)
    if (rule.from === 'level' && player.hero) add(rule.stat, player.level * rule.ratio)
  }
  const beforeUltimate=conditionalStats(player,base,total,add)
  if (player.crest==='saphirs-mantle' && c.saphir) total.health *= 1.1
  for (const r of statRules) if (r.stat==='health' && r.multiplier && total.health) total.health*=r.multiplier

  // Conversions share a single snapshot. Changing inventory order cannot
  // produce additional health, armor or power through a conversion loop.
  const bonus = key => (total[key] ?? 0) - (base[key] ?? 0)
  const inputs = {...total, bonusHealth:bonus('health'), maxMana:total.mana,
    bonusMana:bonus('mana'), bonusManaRegen:bonus('manaRegen'), itemAbilityHaste}
  // Executioner's Path scales once with the penetration from other sources.
  // Leave the passive preview on the same basis as the granted stat.
  const penetrationBasis=total.physicalPenetration ?? 0
  if (player.hero==='feng-mao' && c.uniqueTakedowns) {
    const tier = c.uniqueTakedowns>=5 ? 2 : c.uniqueTakedowns>=3 ? 1 : 0
    const row = db.scaling?.['feng-mao']?.passive?.[tier]
    if (row) add('physicalPenetration',row.base + penetrationBasis*row.terms.physicalPenetration/100)
  }
  if (earned.magic===400) add('magicalPower',.03*inputs.bonusMana)
  if (earned.physical===400) add('physicalPower',.025*inputs.bonusMana)
  for (const rule of statRules) {
    if (!rule.from || rule.from==='level') continue
    const grant=(inputs[rule.from]??0)*rule.ratio
    add(rule.stat,rule.roundDown ? Math.floor(grant) : grant)
    if (rule.consume) total[rule.from]=0
  }
  // Farseer and Obelisk gains in a fight use the same multipliers as saved stacks.
  let magicalPowerFactor = 1
  for (const rule of statRules) {
    if (rule.stat==='health' || !rule.multiplier || !total[rule.stat]) continue
    const factor = rule.name === 'Agawar’s Protection' && player.hp < 40 ? 1.2 : rule.multiplier
    total[rule.stat] *= factor
    if (rule.stat==='magicalPower') magicalPowerFactor *= factor
  }
  const armorBuffs = []
  if (player.crest==='razorback' && c.razorback) armorBuffs.push(1.2)
  if (player.hero==='terra' && c.tower) armorBuffs.push(1.1)
  if (player.items.includes('transference') && c.ionizing) armorBuffs.push(1.1)
  if (player.items.includes('unbroken-will') && c.undying) armorBuffs.push(1.25)
  if (player.items.includes('vainglory') && c.pride) armorBuffs.push(1+.005*c.pride+(c.pride===10 ? .12 : 0))
  for (const factor of armorBuffs) {
    for (const key of ['physicalArmor','magicalArmor']) total[key]=(total[key]??0)*factor
  }
  const armorBasis={bonusPhysicalArmor:bonus('physicalArmor'),bonusMagicalArmor:bonus('magicalArmor')}
  if (player.hero==='steel') {
    add('physicalArmor',.1*armorBasis.bonusMagicalArmor)
    add('magicalArmor',.1*armorBasis.bonusPhysicalArmor)
  }
  if (player.hero==='rampage') add('healthRegen',total.health*(.001+.00015*(player.level-1))*(c.jungle?2:1))
  if (player.hero==='scarlett') add('physicalPower',Math.floor(manaFromItems / 40))
  const speed = bonus('attackSpeed')
  if (player.hero==='legion') add('abilityHaste', 0.7 * speed)
  if (player.hero==='eden') add('physicalPower', 0.6 * speed)
  if (player.hero==='revenant') total.physicalPower *= 1+(3+.5*(player.level-1)+.1*(total.critChance??0)+.2*speed)/100
  if (player.hero==='gideon' && total.magicalPower) total.mana *= 1 + Math.floor(total.magicalPower / 20) / 100
  if (player.minors?.includes('broken-wings') && base.movementSpeed) total.movementSpeed=base.movementSpeed
  const rate = attackRate(player,total,player.items.includes('cursed-ring'))
  if (rate!=null) {
    base.attackRate=attackRate(player,base)
    total.attackRate=rate
  }
  return {base,total,effects,manaFromItems,itemAbilityHaste,armorBasis,beforeUltimate,magicalPowerFactor,penetrationBasis}
}

export function replaced(player, slot, id, consumed = []) {
  const next = {...player, items: player.items.slice()}
  for (const index of consumed) next.items[index]=''
  if (slot === 'crest') next.crest = id
  else next.items[slot] = id
  return next
}

// Leave all equipped items intact until the player commits to a choice.
export function preview(db, player, slot, id, before = buildStats(db, player).total, consumed) {
  const after = buildStats(db, replaced(player, slot, id, consumed)).total
  const changes = []
  for (const key of Object.keys(stats)) {
    const from = before[key] ?? 0
    const to = after[key] ?? 0
    if (format(key, from) !== format(key, to)) changes.push({key, from, to})
  }
  return changes
}
