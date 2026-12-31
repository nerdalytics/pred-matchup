import { isCandidate } from './item-priority.js'
import { synergyPairs } from './synergy-rules.js'
import { breed, shuffle } from './evolution-breed.js'
import { sequence } from './fight.js'
import { itemFit } from './item-fit.js'
import { deferManta, earlyPurchases, growthFirst } from './item-growth.js'
import { loadouts } from './tournament-loadouts.js'
import { heroSeed, inventories } from './tournament-space.js'

// Try magical sustain on the mage's own Hero fit draft. The shop already
// ranks usable purchases by fit, so keep its strongest existing items first.
function lifestealSeeds(db, player, shop) {
  if (db.heroes.get(player.hero)?.build !== 'mage') return []
  const steal = (id) => db.itemStats[id]?.magicalLifesteal ?? 0
  const sources = shop
    .filter((id) => steal(id) > 0)
    .sort((a, b) => steal(b) - steal(a))
    .slice(0, 2)
  const keep = shop.filter((id) => player.items.includes(id))
  return sources.map((_, i) => [...sources.slice(0, i + 1), ...keep])
}

// Combine the strongest interactions for this kit with different supporting
// purchases. Retain the drafts of the opening profiles. Only the six items
// vary here, so try a different set before spending a round on timing alone.
export function explore(db, groups, stackingFirst = true) {
  return groups.map((group) => {
    const next = group.slice()
    const base = { ...group[0].player, items: [] }
    const rng = sequence(heroSeed(base.hero))
    const gear = inventories(db, base.hero)
    const fit = itemFit(db, base)
    const early = earlyPurchases(db, base)
    const shop = [...db.items.values()]
      .filter((entry) => isCandidate(db, base, entry))
      .sort((a, b) => fit(b) - fit(a))
      .map((item) => item.id)
    const allowed = (id) => id !== 'manta-scythe' || !deferManta(db, base)
    const pairs = synergyPairs(db, group[0].player).filter((pair) => pair.items.every(allowed))
    const key = (items) => items.toSorted().join(',')
    const seen = new Set(group.map(({ player }) => key(player.items)))
    // Preserve the original exploration order when reconstructing old runs.
    const seeds = stackingFirst ? lifestealSeeds(db, group[0].player, shop) : []
    for (let i = 0; next.length < 20 && i < 64; i++) {
      const seed = next.length >= 18 ? seeds.shift() : undefined
      const parent = seed ? group[0].player : group[i % group.length].player
      const pair = !seed && i < 8 && pairs[i]
      const items = []
      const p = { ...parent, items }
      // Mix profile purchases with the top three inventories' worth of
      // candidates. The interaction itself always claims its slots first.
      const options = seed ?? shuffle(new Set([...parent.items, ...shop.slice(0, 18)]), rng)
      for (const id of [...(pair?.items ?? []), ...options, ...shop]) {
        if (allowed(id) && isCandidate(db, p, db.items.get(id))) items.push(id)
        if (items.length === 6) break
      }
      const combination = key(items)
      if (items.length !== 6 || seen.has(combination)) continue
      seen.add(combination)
      items.sort((a, b) => early(db.items.get(b)) - early(db.items.get(a)))
      p.items = gear.at(gear.indexOf(stackingFirst ? growthFirst(items) : items))
      const label = seed ? 'Magical lifesteal' : pair ? 'Synergy' : 'Hero fit'
      next.push({ name: `Round ${next.length + 1} · ${label}`, player: p })
    }
    if (next.length !== 20) throw new Error('Insufficient distinct hero builds for exploration.')
    return next
  })
}

// Mutations can change the augment that enables a support item. Apply the
// same trigger requirements as the shop, with the new draft in place.
function usable(db, player) {
  const empty = { ...player, items: [] }
  if (player.items.includes('manta-scythe') && deferManta(db, empty)) return false
  return player.items.every((id) => isCandidate(db, empty, db.items.get(id)))
}

// At a completed round every entrant has faced the same number of builds
// per rival. Integer half-points therefore give the exact ranking, including
// ties. A stable sort gives earlier builds priority when scores are equal.
export function evolve(db, groups, rows, stackingFirst = true, generation = groups[0].length / 10 - 1) {
  if (
    !Number.isSafeInteger(generation) ||
    generation < 1 ||
    groups.some((group) => group.length * groups.length !== rows.length)
  )
    throw new Error('Evolution needs a complete round and a positive generation number.')
  return groups.map((group, heroIndex) => {
    // Older runs can include off-role and untriggerable builds after the
    // original generations. Score by the original slot, then filter parents.
    // Every tested build still occupies its slot and counts as a duplicate.
    const { hero, role } = group[0].player
    const ranked = group
      .map((entry, round) => {
        const [wins, draws] = rows[round * groups.length + heroIndex]
        return { ...entry, points: 2 * wins + draws }
      })
      .filter(({ player }) => player.role === role && (!stackingFirst || usable(db, player)))
      .sort((a, b) => b.points - a.points)
    const gear = inventories(db, hero)
    const draft = loadouts(db, hero)
    const key = ({ player }) => `${gear.indexOf(player.items)}/${draft.indexOf(player)}`
    const seen = new Set(group.map(key))
    const children = []
    // breed retains two elites. They and any previously tested mutations
    // are already in the field. Draw again for missing challengers only.
    for (let attempt = 0; children.length < 10 && attempt < 8; attempt++) {
      const candidates = breed(db, ranked, generation, heroSeed(hero) + attempt, stackingFirst)
      for (const child of candidates) {
        const id = key(child)
        if (seen.has(id) || !usable(db, child.player)) continue
        seen.add(id)
        children.push({ ...child, name: `Round ${group.length + children.length + 1} · ${child.name}` })
        if (children.length === 10) break
      }
    }
    if (children.length !== 10) throw new Error('Insufficient distinct evolutionary challengers.')
    return group.concat(children)
  })
}
