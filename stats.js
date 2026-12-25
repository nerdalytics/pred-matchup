// Stat keys use the units in data/hero-stats.md and data/item-stats.md.
export const stats = {
  health: 'Health', mana: 'Mana',
  physicalPower: 'Physical power', magicalPower: 'Magical power',
  attackSpeed: 'Attack speed', critChance: 'Crit chance', abilityHaste: 'Ability haste',
  ultimateHaste: 'Ultimate haste', physicalArmor: 'Physical armor', magicalArmor: 'Magical armor',
  tenacity: 'Tenacity', physicalPenetration: 'Physical pen.', magicalPenetration: 'Magical pen.',
  hybridPenetration: 'Hybrid pen.', lifesteal: 'Lifesteal', magicalLifesteal: 'Magic lifesteal',
  omnivamp: 'Omnivamp', healShieldPower: 'Heal & shield power',
  healthRegen: 'Health regen/s', manaRegen: 'Mana regen/s',
  movementSpeed: 'Move speed', attackRange: 'Attack range',
  basicAttackTime: 'Base attack time', cleave: 'Cleave', goldPerSecond: 'Bonus gold/s',
  healthRegenPercent: 'Health regen bonus', manaRegenPercent: 'Mana regen bonus',
  movementSpeedPercent: 'Move speed bonus'
}

export const abilities = {
  primary: 'Primary', secondary: 'Secondary', alternative: 'Alternative',
  ultimate: 'Ultimate', basic: 'Basic attack', passive: 'Passive'
}

export const maxLevel = 18
const percent = new Set(['attackSpeed', 'critChance', 'lifesteal', 'magicalLifesteal',
  'omnivamp', 'healShieldPower', 'cleave'])

export function format(key, number, signed = false) {
  const value = Number(number.toFixed(2))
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

export function buildStats(db, player) {
  const base = baseStats(db.heroStats[player.hero], player.level)
  const total = {...base}
  for (const id of [player.crest, ...player.items]) {
    if (!id) continue
    for (const [key, amount] of Object.entries(db.itemStats[id] ?? {})) {
      if (player.hero && !base.mana && (key === 'mana' || key === 'manaRegenPercent')) continue
      // A bonus to base regeneration or move speed is a percentage of the
      // unmodified stat. Keep percentages visible when the hero isn't known.
      const source = key.endsWith('Percent') ? key.slice(0, -7) : ''
      if (source && source in base) total[source] += base[source] * amount / 100
      else total[key] = (total[key] ?? 0) + amount
    }
  }
  const ids = [player.crest, ...player.items].filter(Boolean)
  const effects = ids.flatMap(id => db.modifiers?.[id] ?? [])
  const statRules = effects.filter(effect => effect.stat)
  const add = (key, n) => { if (n) total[key] = (total[key] ?? 0) + n }
  const manaFromItems = ids.reduce((n,id) => n + (db.itemStats[id]?.mana ?? 0), 0)

  // Apply fixed and level grants first. Every conversion reads one shared snapshot so
  // changing inventory order never changes cross-stat effects.
  for (const rule of statRules) {
    if (rule.flat != null) add(rule.stat, rule.flat)
    if (rule.from === 'level' && player.hero) add(rule.stat, player.level * rule.ratio)
  }
  const inputs = {
    bonusHealth: (total.health ?? 0) - (base.health ?? 0),
    maxMana:total.mana, itemAbilityHaste:total.abilityHaste, physicalPenetration:total.physicalPenetration
  }
  for (const rule of statRules) {
    if (rule.from && rule.from !== 'level') add(rule.stat, (inputs[rule.from] ?? 0) * rule.ratio)
  }
  for (const rule of statRules) {
    if (!rule.multiplier || !total[rule.stat]) continue
    const factor = ids.includes('aegis-of-agawar') && rule.name === 'Agawar’s Protection' && player.hp < 40
      ? 1.2 : rule.multiplier
    total[rule.stat] *= factor
  }
  if (player.hero === 'scarlett') add('physicalPower', Math.floor(manaFromItems / 40))
  const speed = (total.attackSpeed ?? 0) - (base.attackSpeed ?? 0)
  if (player.hero === 'legion') add('abilityHaste', 0.7 * speed)
  if (player.hero === 'eden') add('physicalPower', 0.6 * speed)
  if (player.hero === 'gideon' && total.magicalPower) {
    total.mana *= 1 + Math.floor(total.magicalPower / 20) / 100
  }
  return {base, total, effects, manaFromItems}
}

export function replaced(player, slot, id) {
  const next = {...player, items: player.items.slice()}
  if (slot === 'crest') next.crest = id
  else next.items[slot] = id
  return next
}

// Leave all equipped items intact until the player commits to a choice.
export function preview(db, player, slot, id, before = buildStats(db, player).total) {
  const after = buildStats(db, replaced(player, slot, id)).total
  const changes = []
  for (const key of Object.keys(stats)) {
    const from = before[key] ?? 0
    const to = after[key] ?? 0
    if (format(key, from) !== format(key, to)) changes.push({key, from, to})
  }
  return changes
}
