import { isCandidate } from './item-priority.js'
import { mercyRefund } from './cooldowns.js'
import { profileFor } from './fight-profile.js'
import { thresholdShield } from './item-events.js'
import { alternateFit, itemFit } from './item-fit.js'

// Only these on-hit effects are copied by secondaryHits in fight-items.js.
// Charged strikes and cooldown refunds must never be treated as copies.
const copied = [
  'prophecy',
  'marshal',
  'heretics-blade',
  'tainted-rounds',
  'rapture',
  'mutilator',
  'sky-splitter',
  'resolution',
]

// Match suppliers to the permanent conversions in stats.js. A contribution
// around one item's worth receives full search priority.
const sources = {
  bonusHealth: ['health', 550],
  maxMana: ['mana', 350],
  itemAbilityHaste: ['abilityHaste', 25],
  physicalPenetration: ['physicalPenetration', 12],
}

// A short cooldown lets a hero alternate casts and basic hits more often.
// Look up the actual trained spell, including rank, haste and augment changes.
// The simulation handles misses, charge consumption and internal cooldowns.
function castPairs(db, profile, attack, add) {
  const alternate = alternateFit(db, profile.p, 'alternator')
  if (alternate?.magical && !profile.melee) {
    add('alternator', 'soulbinder', 2.2 * alternate.priority, { alternate })
  }
  if (alternate?.kind === 'physical') {
    add('alternator', 'the-perforator', 1.65 * alternate.priority, { alternate })
  }
  const wait = (s) => s.cooldown - mercyRefund(profile.p, s.slot)
  const fast = profile.spells.filter((s) => s.slot !== 'ultimate').sort((a, b) => wait(a) - wait(b))[0]
  if (!fast) return
  const cadence = Math.min(1, 4 / wait(fast))
  if (!profile.p.minors?.includes('cursed-corrupted')) add('imperator', 'ashbringer', 1.9 * attack)
  for (const id of ['solaris', 'augmentation', 'oathkeeper', 'crescelia', 'elafrost']) {
    const crit = db.itemStats[id]?.critChance ? 1.25 : 1
    add('ashbringer', id, 2.1 * cadence * attack * crit, { slot: fast.slot })
    if (profile.spells.some((s) => s.slot !== fast.slot && s.slot !== 'ultimate'))
      add('volcanica', id, 1.35 * cadence, { slot: fast.slot })
    add('timewarp', id, 1.3 * cadence, { slot: fast.slot })
  }
}

// Both the search and the displayed explanations use the same pairs. Keep
// owned items eligible so that a single remaining slot can complete a pair.
// The score orders hypotheses only. Skirmishes decide which set to recommend.
export function synergyPairs(db, player) {
  const hero = db.heroes.get(player.hero)
  if (!hero || !db.combat?.[hero.id]) return []
  const profile = profileFor(db, { ...player, level: 18 })
  const attack =
    (hero.tags.includes('attacks') || hero.build === 'marksman' ? 1 : profile.melee ? 0.7 : 0.4) *
    Math.min(1.25, profile.stats.attackRate ?? 1)
  const front = profile.melee ? 1 : 0.45
  const empty = { ...player, items: [] }
  const fit = itemFit(db, player)
  const items = new Map()
  for (const entry of db.items.values()) {
    if (isCandidate(db, empty, entry)) items.set(entry.id, { ...entry, weight: 1 + Math.max(0, fit(entry)) })
  }
  const pairs = new Map()
  function add(left, right, priority, detail) {
    const a = items.get(left)
    const b = items.get(right)
    if (!a || !b || left === right || (a.group && a.group === b.group)) return
    const score = Math.sqrt(a.weight * b.weight) * priority
    const key = left < right ? `${left}|${right}` : `${right}|${left}`
    if (score > (pairs.get(key)?.score ?? 0)) pairs.set(key, { items: [left, right], score, detail })
  }
  if (hero.id === 'grim-exe' && !player.minors.includes('cursed-corrupted')) {
    add('plasma-blade', 'imperator', 2.2 * attack)
  }
  castPairs(db, profile, attack, add)
  triggerPairs(profile, attack, front, add)
  statPairs(db, profile, attack, front, items, add)

  // Give distinct mechanics a chance in the limited set of simulated builds.
  // Sort again after discounting repeated enablers like Scattershot.
  const ranked = [...pairs.values()].sort((a, b) => b.score - a.score)
  const repeats = new Map()
  for (const pair of ranked) {
    const id = pair.items[0]
    const count = repeats.get(id) ?? 0
    pair.score /= 1 + count * 0.65
    repeats.set(id, count + 1)
  }
  return ranked.sort((a, b) => b.score - a.score)
}

function triggerPairs(profile, attack, front, add) {
  // Melee heroes need sustained contact to land the attacking sequence.
  const spread = profile.melee ? 0.75 : 1
  for (const id of copied) {
    const reach = id === 'rapture' ? front : 1
    add('scattershot', id, 1.55 * attack * reach * spread)
    add('storm-breaker', id, 1.35 * attack * reach * spread)
  }
  // A burn keeps adding magical hits after a cast. The engine resolves
  // armor reductions, per-second stack limits and refreshes on the target.
  const spells = Math.max(1, profile.spells.filter((s) => s.rows.some((r) => r.kind === 'magical')).length)
  for (const id of ['voidbinder', 'megacosm']) {
    add('magnify', id, 0.5 * spells)
    add('world-breaker', id, 0.45 * spells)
  }
  add('flux-matrix', 'fire-blossom', 1.7 * front)
  add('tainted-bastion', 'tainted-guard', 1.4 * front)
  // Shielded armor, stored healing and support triggers in item-events.js
  // and item-stats-combat.js. The aid items require a compatible kit.
  for (const id of Object.keys(thresholdShield)) {
    add('transference', id, 1.6 * front)
  }
  for (const id of ['lifecore', 'enras-blessing', 'xenia']) {
    add('lunaria', id, 1.8)
    add('crystal-tear', id, 1.6)
    add('devotion', id, 1.4)
  }
  for (const id of [
    'raiment-of-renewal',
    'fist-of-razuul',
    'solstice',
    'solaris',
    'mutilator',
    'sky-splitter',
  ]) {
    add('void-helm', id, 1.65 * front)
  }
}

function statPairs(db, profile, attack, front, items, add) {
  const conversions = []
  for (const id of items.keys()) {
    for (const rule of db.modifiers[id] ?? []) {
      if (rule.stat && sources[rule.from]) conversions.push({ id, rule })
    }
  }
  for (const id of items.keys()) {
    const grants = db.itemStats[id] ?? {}
    for (const { id: target, rule } of conversions) {
      const [field, unit] = sources[rule.from]
      if (!grants[field] || (field === 'mana' && !profile.base.mana)) continue
      add(target, id, 1.25 * Math.min(1, grants[field] / unit) * (rule.stat === 'attackSpeed' ? attack : 1), {
        field,
        stat: rule.stat,
      })
    }
    if (grants.lifesteal) add('terminus', id, 1.25 * attack)
    if (grants.critChance && !profile.p.minors?.includes('cursed-corrupted')) {
      const extra = ['scattershot', 'solaris'].includes(id)
      add('imperator', id, attack * (extra ? 1.5 : 1.05), { extra })
    }
    if (grants.health) {
      const budget = Math.min(1, grants.health / 550)
      add('fire-blossom', id, 1.6 * budget * front)
      add('salvation', id, 1.45 * budget * front)
      add('fist-of-razuul', id, 1.5 * budget * front)
    }
    if (grants.magicalPower) {
      const budget = Math.min(1, grants.magicalPower / 100)
      add('oblivion-crown', id, 1.3 * budget)
      add('prophecy', id, 1.35 * budget * attack)
    }
  }
}
