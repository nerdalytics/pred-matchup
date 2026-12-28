import { isCandidate } from './advice.js'
import { mercyRefund } from './cooldowns.js'
import { profileFor } from './fight-profile.js'
import { thresholdShield } from './item-events.js'
import { alternateFit, itemFit } from './item-fit.js'
import { stats } from './stats.js'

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
  physicalPenetration: ['physicalPenetration', 12, 'physical penetration'],
}

// A short cooldown lets a hero alternate casts and basic hits more often.
// Look up the actual trained spell, including rank, haste and augment changes.
// The simulation handles misses, charge consumption and internal cooldowns.
function castPairs(db, profile, attack, add) {
  const alternate = alternateFit(db, profile.p, 'alternator')
  if (alternate?.magical && !profile.melee) {
    add(
      'alternator',
      'soulbinder',
      2.2 * alternate.priority,
      `${alternate.reason} Soulbinder adds magical power and increases ability damage at 1,450 range or more.`,
    )
  }
  if (alternate?.kind === 'physical') {
    add(
      'alternator',
      'the-perforator',
      1.65 * alternate.priority,
      `${alternate.reason} The Perforator lets the hit ignore 30% of physical armor.`,
    )
  }
  const wait = (s) => s.cooldown - mercyRefund(profile.p, s.slot)
  const fast = profile.spells.filter((s) => s.slot !== 'ultimate').sort((a, b) => wait(a) - wait(b))[0]
  if (!fast) return
  const spell = db.abilities[profile.p.hero][fast.slot].name
  const cadence = Math.min(1, 4 / wait(fast))
  if (!profile.p.minors?.includes('cursed-corrupted'))
    add(
      'imperator',
      'ashbringer',
      1.9 * attack,
      'Both items raise crit chance. A critical hit deals more damage with Imperator and refunds 12% of the remaining basic cooldowns with Ashbringer instead of 8%.',
    )
  for (const id of ['solaris', 'augmentation', 'oathkeeper', 'crescelia', 'elafrost']) {
    const name = db.items.get(id)?.name
    const crit = db.itemStats[id]?.critChance ? 1.25 : 1
    add(
      'ashbringer',
      id,
      2.1 * cadence * attack * crit,
      `Ashbringer shortens non-ultimate cooldowns on basic hits. Casting ${spell} can prime ${name} for the next eligible hit.`,
    )
    if (profile.spells.some((s) => s.slot !== fast.slot && s.slot !== 'ultimate'))
      add(
        'volcanica',
        id,
        1.35 * cadence,
        `Casting ${spell} primes ${name} when ready. Volcanica also shortens the other basic cooldowns.`,
      )
    add(
      'timewarp',
      id,
      1.3 * cadence,
      `Timewarp periodically shortens non-ultimate cooldowns. Casting ${spell} can prime ${name} for the next eligible hit.`,
    )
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
  function add(left, right, priority, reason) {
    const a = items.get(left)
    const b = items.get(right)
    if (!a || !b || left === right || (a.group && a.group === b.group)) return
    const score = Math.sqrt(a.weight * b.weight) * priority
    const key = left < right ? `${left}|${right}` : `${right}|${left}`
    if (score > (pairs.get(key)?.score ?? 0)) pairs.set(key, { items: [left, right], score, reason })
  }
  if (hero.id === 'grim-exe' && !player.minors.includes('cursed-corrupted')) {
    add(
      'plasma-blade',
      'imperator',
      2.2 * attack,
      'Plasma Blade powers both parts of Assault’s bonus. Imperator amplifies critical hits on the basic attack and the bonus.',
    )
  }
  castPairs(db, profile, attack, add)
  triggerPairs(db, profile, attack, front, add)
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

function triggerPairs(db, profile, attack, front, add) {
  // Melee heroes need sustained contact to land the attacking sequence.
  const spread = profile.melee ? 0.75 : 1
  for (const id of copied) {
    const name = db.items.get(id)?.name
    const reach = id === 'rapture' ? front : 1
    add(
      'scattershot',
      id,
      1.55 * attack * reach * spread,
      `Scattershot copies half of ${name}’s on-hit damage to up to two nearby enemies.`,
    )
    add(
      'storm-breaker',
      id,
      1.35 * attack * reach * spread,
      `Storm Breaker’s charged lightning can carry ${name}’s on-hit damage to nearby enemies.`,
    )
  }
  // A burn keeps adding magical hits after a cast. The engine resolves
  // armor reductions, per-second stack limits and refreshes on the target.
  const spells = Math.max(1, profile.spells.filter((s) => s.rows.some((r) => r.kind === 'magical')).length)
  for (const id of ['voidbinder', 'megacosm']) {
    const name = db.items.get(id)?.name
    add(
      'magnify',
      id,
      0.5 * spells,
      `Magnify lowers magic armor on ability hits, so ${name}’s burn can deal more damage.`,
    )
    add('world-breaker', id, 0.45 * spells, `${name}’s burn can stack World Breaker’s magic damage bonus.`)
  }
  add(
    'flux-matrix',
    'fire-blossom',
    1.7 * front,
    'Flux Matrix amplifies Fire Blossom’s magic damage against nearby enemies.',
  )
  add(
    'tainted-bastion',
    'tainted-guard',
    1.4 * front,
    'Tainted Guard blights basic attackers. Tainted Bastion blocks more of their damage.',
  )
  // Shielded armor, stored healing and support triggers in item-events.js
  // and item-stats-combat.js. The aid items require a compatible kit.
  for (const id of Object.keys(thresholdShield)) {
    add(
      'transference',
      id,
      1.6 * front,
      `${db.items.get(id)?.name} can trigger Transference’s armor bonus while its shield holds.`,
    )
  }
  for (const id of ['lifecore', 'enras-blessing', 'xenia']) {
    const aid = id === 'lifecore' ? 'heals' : 'shields'
    const name = db.items.get(id)?.name
    add('lunaria', id, 1.8, `When ${name} ${aid} an ally, Lunaria can spend stored damage as extra healing.`)
    add(
      'crystal-tear',
      id,
      1.6,
      `When ${name} ${aid} an ally, Crystal Tear grants you both magical power and haste.`,
    )
    add('devotion', id, 1.4, `Devotion boosts ${name}’s ${aid} on allies below 40% health.`)
  }
  for (const id of [
    'raiment-of-renewal',
    'fist-of-razuul',
    'solstice',
    'solaris',
    'mutilator',
    'sky-splitter',
  ]) {
    add(
      'void-helm',
      id,
      1.65 * front,
      `Void Helm increases the healing you receive from ${db.items.get(id)?.name} by 20%.`,
    )
  }
}

function statPairs(db, profile, attack, front, items, add) {
  const conversions = []
  for (const id of items.keys()) {
    for (const rule of db.modifiers[id] ?? []) {
      if (rule.stat && sources[rule.from]) conversions.push({ id, rule })
    }
  }
  for (const { id, name } of items.values()) {
    const grants = db.itemStats[id] ?? {}
    for (const { id: target, rule } of conversions) {
      const [field, unit, label] = sources[rule.from]
      if (!grants[field] || (field === 'mana' && !profile.base.mana)) continue
      add(
        target,
        id,
        1.25 * Math.min(1, grants[field] / unit) * (rule.stat === 'attackSpeed' ? attack : 1),
        `${db.items.get(target).name} converts ${name}’s ${label ?? stats[field].toLowerCase()} into extra ${stats[rule.stat].toLowerCase()}.`,
      )
    }
    if (grants.lifesteal)
      add(
        'terminus',
        id,
        1.25 * attack,
        `${name} adds lifesteal. Terminus turns excess lifesteal into a shield.`,
      )
    if (grants.critChance && !profile.p.minors?.includes('cursed-corrupted')) {
      const extra = ['scattershot', 'solaris'].includes(id)
      add(
        'imperator',
        id,
        attack * (extra ? 1.5 : 1.05),
        extra
          ? `Imperator boosts the damage of ${name}’s critical hits.`
          : `${name} raises crit chance. Imperator makes critical attacks hit harder.`,
      )
    }
    if (grants.health) {
      const budget = Math.min(1, grants.health / 550)
      add(
        'fire-blossom',
        id,
        1.6 * budget * front,
        `${name}’s health increases Fire Blossom’s burn damage at close range.`,
      )
      add(
        'salvation',
        id,
        1.45 * budget * front,
        `${name}’s health makes Salvation’s low-health shield larger.`,
      )
      add(
        'fist-of-razuul',
        id,
        1.5 * budget * front,
        `${name} raises max health, increasing Fist of Razuul’s charged hit and healing.`,
      )
    }
    if (grants.magicalPower) {
      const budget = Math.min(1, grants.magicalPower / 100)
      add(
        'oblivion-crown',
        id,
        1.3 * budget,
        `Oblivion Crown multiplies the magical power from ${name} by 1.25.`,
      )
      add('prophecy', id, 1.35 * budget * attack, `${name}’s magical power adds damage to each Prophecy hit.`)
    }
  }
}
