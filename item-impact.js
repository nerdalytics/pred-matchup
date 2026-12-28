import { basicSequence, expectedCrit } from './critical.js'
import { calculate } from './scaling.js'
import { buildStats, format, replaced, stats } from './stats.js'

// These augments explicitly add an ally shield or heal to the base kit.
const aidAugments = {
  dekker: 'polarity-strike',
  drongo: 'smog-therapy',
  renna: 'communion',
  scarlett: 'coup-de-grace',
  'the-fey': 'verdant-embrace',
}
export function canProtectAlly(db, player) {
  if (player.augment && aidAugments[player.hero] === player.augment) return true
  const support = db.strategy.requirements.find((group) => group.items.includes('windcaller'))
  return support?.heroes.includes(player.hero) ?? false
}

// Relative priorities for the instant shortlist, not damage or win odds. Read
// the current ranks and conversions once. One strong term per skill and stat
// keeps alternate stances, conditional ticks and multi-hit rows from stacking.
const inputs = {
  power: 'physicalPower',
  bonusPower: 'physicalPower',
  magicalPower: 'magicalPower',
  health: 'health',
  bonusHealth: 'health',
  missingHealth: 'health',
  physicalPenetration: 'physicalPenetration',
  bonusMana: 'mana',
  mana: 'mana',
  bonusPhysicalArmor: 'physicalArmor',
  bonusMagicalArmor: 'magicalArmor',
  physicalArmor: 'physicalArmor',
  magicalArmor: 'magicalArmor',
}
function affinities(db, p, build, basic) {
  const rates = {}
  const types = { physical: 0, magical: 0 }
  const seen = new Set()
  for (const row of calculate(db, p, build)) {
    const assault = p.hero === 'grim-exe' && row.slot === 'secondary'
    if (assault && !row.rank) continue
    const weight = row.slot === 'basic' || assault ? basic : 1
    if (Object.hasOwn(types, row.kind) && !seen.has(row.kind + row.slot)) {
      types[row.kind] += weight
      seen.add(row.kind + row.slot)
    }
    for (const term of row.terms ?? []) {
      const key = inputs[term.field]
      if (!key) continue
      rates[key] ??= {}
      const slots = rates[key]
      slots[row.slot] = Math.max(slots[row.slot] ?? 0, weight * term.rate * row.factor)
    }
  }
  const scale = (key) => Object.values(rates[key] ?? {}).reduce((a, b) => a + b, 0)
  const total = types.physical + types.magical || 1
  return { scale, physical: types.physical / total, magical: types.magical / total }
}

// Compare a purchase to the same retained gear. buildStats applies passives,
// current stacks, blessings and conversions, including Legion’s fixed attack
// interval and the ability haste he gains from bonus attack speed.
export function itemImpact(db, p, enemy) {
  const hero = db.heroes.get(p.hero)
  const slot = p.items.indexOf('')
  if (!hero || !db.scaling?.[p.hero] || !db.heroStats?.[p.hero] || slot < 0) return null
  const support = p.role === 'Support'
  const caster =
    (p.role === 'Midlane' || support) && (hero.tags.includes('magical') || hero.tags.includes('poke'))
  const tank = hero.build === 'tank'
  const melee = p.hero === 'eden' ? !!p.conditions?.melee : db.heroStats[p.hero].base.attackRange < 1300
  // Midlane Grim still converts repeated attacks and crits into magic damage.
  const spellsFirst = caster && p.hero !== 'grim-exe'
  const attacks = hero.tags.includes('attacks') || hero.build === 'marksman'
  // Melee fighters need time on target. Khaimera already attacks at maximum
  // speed during Unleash, but still benefits from on-hit effects.
  const basic = spellsFirst ? 0.35 : attacks ? (melee ? 0.72 : 1) : 0.2
  const before = buildStats(db, p)
  // Compare one rotation to several seconds of attacks. Legion fires five
  // small shots per second, so valuing one shot as a rotation is misleading.
  const attackWindow = !spellsFirst && attacks ? 4 : 1
  const hits = basic * attackWindow * (before.total.attackRate ?? 1)
  const { scale, physical, magical } = affinities(db, p, before, hits)
  // Rates in percentage points. A typical full item's power times the
  // combined ratios measures which stat contributes more to this kit.
  const phys = scale('physicalPower') * 45
  const magic = scale('magicalPower') * 80 * (caster ? 1.35 : 1)
  const peak = Math.max(phys, magic, 1)
  const hp = Math.min(1, scale('health') / 8)
  const durability = tank ? 1.45 : melee ? 1.15 : support ? 0.75 : 0.38
  const heals = canProtectAlly(db, p)
  const pressure = enemy('physical').count
  const spellPressure = enemy('magical').count
  const mix = (pressure + 1) / (pressure + spellPressure + 2)
  const old = before.total
  // A fighter who already has a front line's worth of defenses benefits
  // less from another purely defensive purchase. Preserve hybrid options.
  const defense = ['health', 'physicalArmor', 'magicalArmor'].reduce(
    (sum, key) => sum + ((old[key] ?? 0) - (before.base[key] ?? 0)) / (key === 'health' ? 350 : 50),
    0,
  )
  const haste = hero.tags.includes('poke') || hero.tags.includes('cc') || support ? 1.4 : 0.9
  const defensive = (kind) => (kind === 'physicalArmor' ? mix : 1 - mix)

  const currentRate = basicSequence({ p, stats: old }, hits, attackWindow).rate
  const currentCrit = expectedCrit(p, currentRate)
  // Twenty points of ordinary crit chance yield 10% more base damage.
  const critWeight = (basic * (hero.tags.includes('crit') || p.hero === 'grim-exe' ? 1.6 : 0.9)) / 0.1
  function impact(entry) {
    const candidate = replaced(p, slot, entry.id)
    const after = buildStats(db, candidate).total
    const gain = (key) => (after[key] ?? 0) - (old[key] ?? 0)
    let score = 0,
      best = 0,
      fit = ''
    function add(key, value) {
      score += value
      if (value <= best) return
      best = value
      fit = `${stats[key]} ${format(key, gain(key), true)}`
    }
    // Normalize by representative item grants so that e.g. health and
    // armor can compete with damage. Concentrate on marginal improvements.
    const offense = tank ? 1.2 : heals ? 1.85 : 2.7
    const weapon = ((phys / peak) * gain('physicalPower')) / 45
    const spell = ((magic / peak) * gain('magicalPower')) / 80
    add('physicalPower', offense * weapon)
    add('magicalPower', offense * spell)
    add('abilityHaste', (haste * gain('abilityHaste')) / (20 + 0.2 * (old.abilityHaste ?? 0)))
    add('attackRate', basic * (p.hero === 'khaimera' ? 3.5 : 7) * gain('attackRate'))
    const shots = basic * attackWindow * (after.attackRate ?? 1)
    const rate = basicSequence({ p: candidate, stats: after }, shots, attackWindow).rate
    const withChance = expectedCrit(p, rate)
    const withDamage = expectedCrit(candidate, rate)
    add(gain('critChance') ? 'critChance' : 'attackRate', critWeight * (withChance - currentCrit))
    add('critDamage', critWeight * (withDamage - withChance))
    add(
      'physicalPenetration',
      ((physical + Math.min(1, scale('physicalPenetration') / 100)) * gain('physicalPenetration')) / 10,
    )
    add('magicalPenetration', (magical * gain('magicalPenetration')) / 10)
    add('health', ((durability + hp) * gain('health')) / 300)
    for (const key of ['physicalArmor', 'magicalArmor']) {
      const protection = gain(key) / (100 + (old[key] ?? 0))
      add(key, (durability * 8 * defensive(key) + Math.min(4, scale(key) / 10)) * protection)
    }
    add('mana', (Math.min(1, scale('mana') / 10) * gain('mana')) / 300)
    add('healShieldPower', ((heals ? 2 : hp * 0.5) * gain('healShieldPower')) / 12)
    add('lifesteal', (basic * gain('lifesteal')) / 10)
    add('magicalLifesteal', (magical * gain('magicalLifesteal')) / 10)
    add('omnivamp', gain('omnivamp') / 10)
    // An aura or a short-range proc will be hard to use at range.
    if (!melee && ['citadel', 'tainted-charm', 'fire-blossom', 'frosted-lure', 'rapture'].includes(entry.id))
      score *= 0.45
    if (support && entry.tags.includes('peel')) score += 1.3
    if (entry.tags.includes('onHit')) score += basic
    if (heals && entry.id === 'tainted-totem') score += 2
    if (melee && hero.tags.includes('heal') && entry.id === 'void-helm') score += 2
    if (melee && hp && entry.tags.includes('health') && entry.tags.includes('physical')) score += 0.7 * hp
    if (melee && entry.id === 'rapture') score += 1.3
    if (entry.id === 'tainted-charm' && melee && hero.tags.includes('cc')) score += 1
    if (entry.group === 'cursed') score *= 0.65
    if (!support && (hero.build === 'fighter' || hero.build === 'marksman')) {
      const attack = basic * (gain('attackRate') * 3 + (withDamage - currentCrit) / 0.1)
      const shortfall = Math.max(0, 1 - weapon - spell - attack)
      score /= 1 + Math.max(0, defense - 1) * shortfall * 0.25
    }
    if (entry.tags.includes('allyHeal') && !support && !heals) score *= 0.65
    // Strong utility does not pay for a power stat the kit cannot exploit.
    if (gain('physicalPower') > 0 && phys < 0.25 * magic) score *= 0.45
    if (gain('magicalPower') > 0 && magic < 0.25 * phys) score *= 0.45
    return { score, fit }
  }
  return { physical, magical, impact }
}
