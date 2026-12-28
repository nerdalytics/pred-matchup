import { profileFor } from './fight-profile.js'
import { player } from './match.js'

// Search priority, not a damage estimate. A rough full item's worth of each
// stat lets us compare e.g. a health ratio with a power ratio in different units.
const amounts = {
  physicalPower: 45,
  magicalPower: 80,
  health: 350,
  mana: 300,
  physicalArmor: 45,
  magicalArmor: 45,
  attackSpeed: 30,
  critChance: 20,
  healShieldPower: 12,
  abilityHaste: 20,
  physicalPenetration: 10,
}
const aliases = {
  power: 'physicalPower',
  bonusPower: 'physicalPower',
  bonusHealth: 'health',
  missingHealth: 'health',
  bonusPhysicalArmor: 'physicalArmor',
  bonusMagicalArmor: 'magicalArmor',
  bonusMana: 'mana',
  bonusAttackSpeed: 'attackSpeed',
}

// Count each input at most once per slot, even on a spell with many hits or
// alternative stances. A single high ratio cannot outweigh an entire kit.
function affinities(kit, tags) {
  const weights = {}
  for (const [slot, rows] of Object.entries(kit)) {
    const best = {}
    for (const row of rows) {
      for (const [key, ratio] of Object.entries(row.terms)) {
        const stat = aliases[key] ?? key
        if (!Object.hasOwn(amounts, stat)) continue
        const rate = Array.isArray(ratio) ? ratio.at(-1) : ratio
        const gain = (rate * amounts[stat]) / 100
        best[stat] = Math.max(best[stat] ?? 0, Math.min(1, gain / 40))
      }
      if (row.rateScaling?.points > 0) {
        const stat = aliases[row.rateScaling.field] ?? row.rateScaling.field
        best[stat] = Math.max(best[stat] ?? 0, 0.5)
      }
      if (row.kind === 'heal' || row.kind === 'shield') best.healShieldPower = 1
    }
    const weight = slot === 'basic' && !tags.has('attacks') ? 0.2 : 1
    for (const [stat, value] of Object.entries(best)) {
      weights[stat] = (weights[stat] ?? 0) + weight * value
    }
  }
  return weights
}

// Use a single-item reference at full training so the shop stays stable.
// The ordinary stat weights already credit the power on the item. Only the
// multiplier's extra damage counts here, once for the strongest damage row.
export function alternateFit(db, p, id) {
  const rule = db.modifiers?.[id]?.find((r) => r.scope === 'alternative' && r.multiplier > 1)
  const name = db.abilities?.[p.hero]?.alternative?.name
  if (!rule || !name || !db.combat?.[p.hero] || !db.heroStats?.[p.hero] || p.ranks?.alternative === 0) return
  // Keep the selected form and any damage conversion (e.g. Mystic Marksman).
  const reference = {
    ...player(p.hero),
    level: 18,
    items: [id],
    augment: p.augment,
    conditions: { melee: p.conditions?.melee },
  }
  const spell = profileFor(db, reference).spells.find((s) => s.slot === 'alternative')
  if (!spell?.cooldown) return
  let best
  for (const row of spell.rows) {
    if (!['physical', 'magical'].includes(row.kind) || row.partial) continue
    const bonus = row.value - row.raw
    if (!(bonus > (best?.bonus ?? 0))) continue
    const scales = (...fields) => row.terms.some((t) => fields.includes(t.field) && t.rate > 0)
    const physical = scales('power', 'bonusPower')
    const magical = scales('magicalPower')
    // Roughly 40 extra damage every six seconds earns full priority. Pure
    // magic spells can still benefit but won't use the item's physical stats.
    const priority = Math.min(1, (bonus * 6) / (40 * spell.cooldown)) * (physical ? 1 : 0.4)
    const percent = Math.round((rule.multiplier - 1) * 100)
    const reason = `${db.items.get(id).name} adds ${percent}% damage to ${name}${name.endsWith('!') ? '' : '.'}`
    best = { bonus, priority, reason, magical, kind: row.kind }
  }
  return best
}

// Build once for the edited player. Leave every item selectable and keep its
// position stable across purchases, levels, enemy picks and target changes.
export function itemFit(db, player) {
  const hero = db.heroes.get(player.hero)
  const role = db.strategy?.roleBuild?.[player.role]
  const build = hero?.build ?? role
  if (!build) return () => 0
  const core = db.strategy?.core?.[build] ?? []
  const tags = new Set(hero?.tags)
  const weights = affinities(db.scaling?.[player.hero] ?? {}, tags)
  const add = (stat, value) => {
    weights[stat] = (weights[stat] ?? 0) + value
  }
  const attacks = tags.has('attacks')
  // Jungle and Offlane both default to fighter, even for native mages and tanks.
  const offRole = role && role !== build && role !== 'fighter'
  const tank = build === 'tank'
  const frontline = tank && role === 'fighter'
  const soloCarry = build === 'marksman' && player.role === 'Offlane'
  const caster = build === 'mage' || build === 'enchanter'
  const support = player.role === 'Support'
  const spellBuild = (support || role === 'mage') && weights.magicalPower > 0 && !tank
  if (attacks) add('attackSpeed', role === 'marksman' ? 3 : 2)
  // Assault Mode's bonus shares the basic attack's critical roll.
  if (tags.has('crit') || player.hero === 'grim-exe') add('critChance', 1.5)
  if (tags.has('allyHeal')) add('healShieldPower', 1.5)
  if (tank || build === 'fighter') add('health', tank ? 2 : 1)
  if (tank) {
    add('physicalArmor', 1)
    add('magicalArmor', 1)
  }
  if (build === 'assassin') add('physicalPenetration', 2)
  if (caster || spellBuild) add('magicalPower', 1)
  if (tags.has('poke') || tags.has('cc') || support) add('abilityHaste', 1)
  const cache = new Map()
  return (entry) => {
    if (cache.has(entry.id)) return cache.get(entry.id)
    const index = core.indexOf(entry.id)
    let score = entry.builds.includes(build) ? 3 : 0
    if (index >= 0) score += (core.length - index) * (offRole ? 0.15 : 0.35)
    if (role && role !== build && entry.builds.includes(role)) score += offRole || frontline ? 2 : 1
    // A lone marksman can sustain through trades. Frontline tanks also buy
    // control and bruiser items, including health with power their kit uses.
    if (soloCarry && entry.tags.includes('heal')) score += 1.5
    if (frontline && tags.has('cc') && entry.tags.includes('cc')) score += 1.5
    if (frontline && weights.magicalPower && entry.tags.includes('magical') && entry.tags.includes('health'))
      score += 1.5
    if (spellBuild && !caster && entry.builds.includes('mage')) score += 3
    if (support && entry.tags.includes('peel')) score += 1
    if (attacks && entry.tags.includes('onHit')) score += 1
    const alternate = alternateFit(db, player, entry.id)
    if (alternate) score += (tags.has('poke') ? 4.5 : 2) * alternate.priority
    for (const [stat, value] of Object.entries(db.itemStats?.[entry.id] ?? {})) {
      if (weights[stat]) score += weights[stat] * Math.min(1.25, value / amounts[stat])
    }
    // Keep conditional items in search without promoting inaccessible triggers.
    if (
      hero &&
      db.strategy?.requirements?.some((g) => g.items.includes(entry.id) && !g.heroes.includes(hero.id))
    )
      score = -1
    cache.set(entry.id, score)
    return score
  }
}
