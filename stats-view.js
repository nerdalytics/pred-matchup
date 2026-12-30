import { buildStats, replaced } from './stats.js'
import { calculate } from './scaling.js'

// Stat keys use the units in data/hero-stats.md and data/item-stats.md.
export const stats = {
  health: 'Health',
  mana: 'Mana',
  physicalPower: 'Physical power',
  magicalPower: 'Magical power',
  attackSpeed: 'Attack speed',
  basicAttackTime: 'BAT · Basic attack timer',
  attackRate: 'Attacks per second',
  critChance: 'Crit chance',
  critDamage: 'Crit damage',
  abilityHaste: 'Ability haste',
  ultimateHaste: 'Ultimate haste',
  physicalArmor: 'Physical armor',
  magicalArmor: 'Magical armor',
  tenacity: 'Tenacity',
  physicalPenetration: 'Physical pen.',
  magicalPenetration: 'Magical pen.',
  hybridPenetration: 'Hybrid pen.',
  lifesteal: 'Lifesteal',
  magicalLifesteal: 'Magic lifesteal',
  omnivamp: 'Omnivamp',
  healShieldPower: 'Heal & shield power',
  healthRegen: 'Health regen/s',
  manaRegen: 'Mana regen/s',
  movementSpeed: 'Move speed',
  attackRange: 'Attack range',
  cleave: 'Cleave',
  goldPerSecond: 'Bonus gold/s',
  healthRegenPercent: 'Health regen bonus',
  manaRegenPercent: 'Mana regen bonus',
  movementSpeedPercent: 'Move speed bonus',
}

export const abilities = {
  primary: 'Primary',
  secondary: 'Secondary',
  alternative: 'Alternate',
  ultimate: 'Ultimate',
  basic: 'Basic attack',
  passive: 'Passive',
}

export const attributes = {
  power: 'total physical power',
  bonusPower: 'bonus physical power',
  magicalPower: 'magical power',
  health: 'max health',
  bonusHealth: 'bonus health',
  missingHealth: 'missing health',
  healthRegen: 'health regen',
  targetHealth: 'target max health',
  targetMissingHealth: 'target missing health',
  targetCurrentHealth: 'target current health',
  bonusPhysicalArmor: 'bonus physical armor',
  bonusMagicalArmor: 'bonus magical armor',
  physicalArmor: 'physical armor',
  magicalArmor: 'magical armor',
  physicalPenetration: 'physical penetration',
  magicalPenetration: 'magical penetration',
  mana: 'max mana',
  bonusMana: 'bonus mana',
  abilityHaste: 'ability haste',
  attackSpeed: 'attack speed',
  bonusAttackSpeed: 'bonus attack speed',
  critChance: 'crit chance',
}
export const outputs = {
  physical: 'Physical damage',
  magical: 'Magical damage',
  true: 'True damage',
  damage: 'Damage',
  heal: 'Healing',
  shield: 'Shield',
  buff: 'Effect',
}

const percent = new Set([
  'attackSpeed',
  'critChance',
  'critDamage',
  'lifesteal',
  'magicalLifesteal',
  'omnivamp',
  'healShieldPower',
  'cleave',
])

export function format(key, number, signed = false) {
  const value = Number(number.toFixed(key === 'basicAttackTime' || key === 'attackRate' ? 3 : 2))
  const unit = key.endsWith('Percent') || percent.has(key) ? '%' : key === 'basicAttackTime' ? 's' : ''
  return (value < 0 ? '−' : signed && value ? '+' : '') + Math.abs(value) + unit
}

// Leave all equipped items intact until the player commits to a choice.
export function preview(db, player, slot, id, before = buildStats(db, player).total, consumed) {
  const after = buildStats(db, replaced(player, slot, id, consumed)).total
  const changes = []
  for (const key of Object.keys(stats)) {
    const from = before[key] ?? 0
    const to = after[key] ?? 0
    if (format(key, from) !== format(key, to)) changes.push({ key, from, to })
  }
  return changes
}

export const exportSource =
  'https://github.com/kingoofoooo/predecessor-patch-data_1.19.1_/blob/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json'

export function cooldownSource(row) {
  return row.source === 'combat' ? exportSource : row.source
}

export function compareSkills(db, player, slot, id, current = calculate(db, player), consumed) {
  if (!current.length) return []
  const after = calculate(db, replaced(player, slot, id, consumed))
  return current.flatMap((row, i) => {
    const next = after[i]
    const label = row.kind === 'cooldown' ? 'Cooldown' : row.label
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
      return [
        {
          slot: row.slot,
          label,
          kind: row.kind,
          partial: row.partial,
          fromRange: row.range ?? [row.value],
          toRange: next.range ?? [next.value],
        },
      ]
    }
    return [{ slot: row.slot, label, kind: row.kind, partial, estimated, from: row.value, to: next.value }]
  })
}
