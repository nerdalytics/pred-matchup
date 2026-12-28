import { canProtectAlly } from './item-impact.js'
import { canWard } from './item-stats-combat.js'

// The rotation estimate includes hero-specific refunds. Hold all stats
// constant and turn off only the four gear effects it models, so a hero's
// own resets never get credited to an item. A short trade can end before
// even the accelerated cooldown comes back.
const refunds = new Set(['ashbringer', 'timewarp', 'volcanica', 'alternata'])

function refundValue(hero, seconds, intervalFor) {
  const { p, spells } = hero
  if (!intervalFor || !p.items.some((id) => refunds.has(id))) return 0
  const items = p.items.filter((id) => !refunds.has(id))
  const before = intervalFor({ ...hero, p: { ...p, items } }, seconds)
  const after = intervalFor(hero, seconds)
  let gain = 0,
    count = 0
  for (const spell of spells) {
    if (spell.slot === 'ultimate' || spell.cooldown < 1) continue
    const ordinary = Math.max(1, seconds / before(spell))
    const accelerated = Math.max(1, seconds / after(spell))
    gain += Math.max(0, accelerated / ordinary - 1)
    count++
  }
  return count ? Math.min(25, (100 * gain) / count) : 0
}

function signals(db, hero) {
  const { p, stats, spells } = hero
  const tags = new Set(db.heroes.get(p.hero)?.tags)
  for (const tag of db.eternals.get(p.eternal)?.tags ?? []) tags.add(tag)
  for (const id of [p.crest, ...p.items]) {
    for (const tag of db.items.get(id)?.tags ?? []) tags.add(tag)
  }
  if (stats.critChance > 0) tags.add('crit')
  if (p.minors.includes('cursed-corrupted')) tags.delete('crit')
  if (stats.lifesteal || stats.magicalLifesteal || stats.omnivamp) tags.add('heal')
  for (const spell of spells) {
    if (spell.stun || (spell.control && spell.control.kind !== 'cleanse')) tags.add('cc')
    for (const row of spell.rows) if (row.kind === 'heal' || row.kind === 'shield') tags.add(row.kind)
  }
  return tags
}

// Blight is a single debuff. For reactive sources the hero who actually
// needs healing reduction must also be able to trigger the item.
function canBlight(hero, enemy) {
  const { p, spells } = hero
  const has = (id) => p.items.includes(id)
  const deals = (kind) => hero.formulas.some((row) => row.kind === kind && row.value > 0)
  // Count trained immobilizations here. The timed fight resolves optional
  // follow-ups and burn ticks that can also trigger Festering Wounds.
  const immobilizes = ({ stun, control }) => {
    if (control?.kind === 'augment') return p.augment === 'crushing-descent'
    return stun || (control && !['silence', 'cleanse', 'center'].includes(control.kind))
  }
  return (
    (p.augment === 'tainted-oath' && spells.some((spell) => spell.slot === 'secondary')) ||
    (p.minors.includes('festering-wounds') && spells.some(immobilizes)) ||
    has('tainted-totem') ||
    has('tainted-rounds') ||
    (has('tainted-charm') && (hero.melee || enemy.has('dive'))) ||
    (has('tainted-scepter') && deals('magical')) ||
    ((has('tainted-blade') || has('tainted-trident')) && deals('physical')) ||
    (has('tainted-guard') && enemy.has('attacks')) ||
    (has('tainted-bastion') && enemy.has('magical'))
  )
}

// Utility points are ranking weights. One broadly usable haste item is
// worth about 20 points. Each kind of answer earns its bonus only once.
export function utilityValue(db, hero, targets, seconds, intervalFor) {
  if (!(seconds > 0)) return 0
  const { p, stats, spells } = hero
  const tags = db.heroes.get(p.hero).tags
  const sources = [...p.items, p.crest].map((id) => db.items.get(id)).filter(Boolean)
  const answers = new Set(sources.flatMap((entry) => entry.tags))
  // The hero's primary damage tags keep an incidental magic ratio on a
  // physical carry from turning all six purchases into mage items.
  const physical = tags.includes('physical') || tags.includes('attacks')
  const magical = tags.includes('magical')
  const has = (id) => p.items.includes(id)
  const enemies = targets.map((enemy) => signals(db, enemy))
  const facing = (tag) => enemies.some((enemy) => enemy.has(tag))
  const control = facing('cc')
  let haste = stats.abilityHaste ?? 0
  const ultimate = spells.some((spell) => spell.slot === 'ultimate')
  if (ultimate) haste += (stats.ultimateHaste ?? 0) / 4
  // Discount haste bundled with a secondary or unused power stat.
  for (const source of sources) {
    const s = db.itemStats[source.id]
    if ((!physical && s?.physicalPower) || (!magical && s?.magicalPower)) haste -= (s.abilityHaste ?? 0) / 2
  }
  let score = Math.max(0, haste) + refundValue(hero, seconds, intervalFor)
  if (canWard(hero)) {
    const fits = (physical && has('mesmer')) || (magical && has('spellbreaker'))
    score += (28 + (control || facing('burst') ? 8 : 0)) * (fits ? 1 : 0.4)
  }
  if (has('crystal-tear') && canProtectAlly(db, p)) score += 15
  if (ultimate && has('tyranny')) score += 20 * Math.min(1, 8 / seconds)
  if (ultimate && has('elysia')) score += 25 * Math.min(1, 6 / seconds)
  if (control) {
    const rating = Math.max(0, stats.tenacity ?? 0)
    score += (50 * rating) / (100 + rating)
    if (answers.has('cleanse')) score += 20
    if (has('enras-blessing') || (ultimate && has('truesilver-bracelet'))) score += 12
  }
  const sharedHealing = facing('allyHeal')
  if (enemies.some((enemy) => (enemy.has('heal') || sharedHealing) && canBlight(hero, enemy))) score += 24
  if (answers.has('antiShield') && facing('shield')) score += 22
  if (answers.has('antiCrit') && facing('crit')) score += 26
  if (answers.has('antiAttack') && facing('attacks')) score += 18
  if (answers.has('peel') && (facing('dive') || facing('engage'))) score += 14
  else if (answers.has('cc') && facing('mobile')) score += 12
  return score
}
