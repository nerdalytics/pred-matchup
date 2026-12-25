// Stat keys use the units in data/hero-stats.md and data/item-stats.md.
export const stats = {
  health: 'Health', mana: 'Mana',
  physicalPower: 'Physical power', magicalPower: 'Magical power',
  attackSpeed: 'Attack speed', critChance: 'Crit chance', abilityHaste: 'Ability haste',
  physicalArmor: 'Physical armor', magicalArmor: 'Magical armor',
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
  return {base, total}
}

// Leave all equipped items intact until the player commits to a choice.
export function preview(db, player, slot, id, before = buildStats(db, player).total) {
  const next = {...player, items: player.items.slice()}
  if (slot === 'crest') next.crest = id
  else next.items[slot] = id
  const after = buildStats(db, next).total
  const changes = []
  for (const key of Object.keys(stats)) {
    const from = before[key] ?? 0
    const to = after[key] ?? 0
    if (format(key, from) !== format(key, to)) changes.push({key, from, to})
  }
  return changes
}
