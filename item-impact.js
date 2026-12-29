import { basicSequence, expectedCrit } from './critical.js'
import { attackReach, castWeight, combinedCast } from './fight-profile.js'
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
// the current ranks and conversions once. Weight the usable contacts of a
// cast together, but retain only the strongest of competing variants.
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
function affinities(db, p, build, basic, melee) {
  const rates = {}
  const types = { physical: {}, magical: {} }
  const formulas = calculate(db, p, build)
  const actor = { p, stats: build.total, formulas, melee }
  for (const row of formulas) {
    const assault = p.hero === 'grim-exe' && row.slot === 'secondary'
    if (assault && !row.rank) continue
    const weight = row.slot === 'basic' || assault ? basic : castWeight(actor, row)
    if (!weight) continue
    const combined = combinedCast(p, row.slot) && (row.damage || row.kind === 'true')
    const include = (slots, value) => {
      const current = slots[row.slot] ?? 0
      slots[row.slot] = combined ? current + value : Math.max(current, value)
    }
    // Penetration follows the damage dealt, irrespective of its power stat.
    if (Object.hasOwn(types, row.kind)) include(types[row.kind], weight * row.value)
    for (const term of row.terms ?? []) {
      const key = inputs[term.field]
      if (!key) continue
      rates[key] ??= {}
      include(rates[key], weight * term.rate * row.factor)
    }
  }
  const sum = (slots) => Object.values(slots ?? {}).reduce((a, b) => a + b, 0)
  const physical = sum(types.physical)
  const magical = sum(types.magical)
  const total = physical + magical || 1
  return { scale: (key) => sum(rates[key]), physical: physical / total, magical: magical / total }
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
  const { melee } = attackReach(p, db.heroStats[p.hero].base)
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
  const { scale, physical, magical } = affinities(db, p, before, hits, melee)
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
    // Grant the hybrid bonus once for useful power and health. An item's
    // class tags need not match the stats gained by this particular hero.
    const usefulPower = (weapon > 0 && phys >= 0.25 * magic) || (spell > 0 && magic >= 0.25 * phys)
    if (melee && hp && gain('health') > 0 && usefulPower) score += 0.7 * hp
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
    if (!usefulPower && (gain('physicalPower') > 0 || gain('magicalPower') > 0)) score *= 0.45
    return { score, fit }
  }
  return { physical, magical, impact }
}
