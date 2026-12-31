import { sequence } from './fight.js'
import { deferManta, growthFirst, isGrowthItem } from './item-growth.js'
import { isCandidate } from './item-priority.js'
import { crestChoices, loadouts } from './tournament-loadouts.js'
import { inventories } from './tournament-space.js'

export const populationSize = 12

// Fisher-Yates with the simulation's seeded stream. Never shuffle the parents
// or catalogue in place because a checkpoint must produce the same children.
export function shuffle(values, rng) {
  const copy = [...values]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

// Changing an augment can disable an item even when all six purchases
// are retained. Apply the same trigger and support rules to every mutation.
export function usable(db, p) {
  const empty = { ...p, items: [] }
  if (p.items.includes('manta-scythe') && deferManta(db, empty)) return false
  return p.items.every((id) => isCandidate(db, empty, db.items.get(id)))
}

// Remove all outgoing purchases before testing replacements. This permits,
// for example, replacing Cursed Ring with its mutually exclusive alternative.
function replace(db, p, outgoing, choices, rng) {
  const child = { ...p, items: p.items.slice() }
  for (const i of outgoing) child.items[i] = ''
  let placed = 0
  for (const id of shuffle(choices, rng)) {
    if (p.items.includes(id) || !isCandidate(db, child, db.items.get(id))) continue
    child.items[outgoing[placed++]] = id
    if (placed === outgoing.length) return child
  }
}

// Evolve one hero in a fixed role. Score order, never the numerical margin,
// determines parent selection. Preserve the elites' actual purchase slots.
export function breed(db, ranked, generation, seed) {
  const leader = ranked[0]?.player
  if (!leader || !ranked.every(({ player: p }) => p.hero === leader.hero && p.role === leader.role))
    throw new Error('Breeding needs ranked builds for one hero and role.')
  const rng = sequence(seed ^ Math.imul(generation, 2654435761))
  const pick = (list) => list[Math.floor(rng() * list.length)]
  const purchases = [...db.items.values()]
    .filter((item) => item.tier === 'complete' && !item.evolvesFrom)
    .map((item) => item.id)
  // Draw mutations from the same catalogue positions regardless of how
  // expensive it is to buy each item.
  // add() restores purchase order before any child enters a fight.
  function mutationOrder(p) {
    const ordinary = purchases.filter((id) => p.items.includes(id) && !isGrowthItem(id))
    let next = 0
    return { ...p, items: p.items.map((id) => (isGrowthItem(id) ? id : ordinary[next++])) }
  }
  const best = mutationOrder(leader)
  const gear = inventories(db, best.hero)
  const drafts = loadouts(db, best.hero, best.role)
  const seen = new Set()
  const next = []
  function add(name, p) {
    if (!p) return false
    const inventory = gear.indexOf(p.items)
    const draft = drafts.indexOf(p)
    const key = `${p.items.toSorted().join(',')}/${draft}`
    if (inventory < 0n || draft < 0 || seen.has(key)) return false
    seen.add(key)
    // Use the same representative order as tournament exports. Draft decoding
    // also removes temporary scores, observed counters and combat state.
    const child = drafts.at(draft)
    child.items = gear.at(inventory)
    next.push({ name, player: child })
    return true
  }
  for (const { name, player } of ranked) {
    add(name, player)
    if (next.length === 2) break
  }
  const offer = (label, p) =>
    p && usable(db, p) && add(`G${generation} · ${label}`, { ...p, items: growthFirst(p.items) })
  const slots = best.items.map((_, i) => i)
  for (const count of [1, 2]) {
    const removed = shuffle(slots, rng).slice(0, count)
    offer(count === 1 ? 'One item' : 'Two items', replace(db, best, removed, purchases, rng))
  }

  shuffle(crestChoices(db, best.role), rng).some((crest) => offer('Crest', { ...best, crest }))
  const blessings = (eternal) => db.blessings.eternals[eternal].minor
  shuffle(db.eternals.keys(), rng).some((eternal) => {
    if (eternal === best.eternal) return false
    const minors = blessings(eternal).map((group) => pick(group).id)
    return offer('Eternal', { ...best, eternal, minors })
  })
  for (const [i, group] of blessings(best.eternal).entries()) {
    shuffle(group, rng).some(({ id }) =>
      offer(`Blessing ${i + 1}`, { ...best, minors: best.minors.with(i, id) }),
    )
  }
  shuffle(db.augments[best.hero], rng).some(({ id }) => offer('Augment', { ...best, augment: id }))

  offer('Stacking item', replace(db, best, [pick(slots)], purchases.filter(isGrowthItem), rng))

  // Keep the common purchases. Cross half the differing items with the
  // strongest suitable mate, and inherit its Eternal and both blessings together.
  for (const { player: mate } of ranked.slice(1)) {
    const differences = slots.filter((i) => !mate.items.includes(best.items[i]))
    if (differences.length < 2) continue
    const removed = shuffle(differences, rng).slice(0, Math.floor(differences.length / 2))
    const parent = { ...best, eternal: mate.eternal, minors: mate.minors }
    if (offer('Crossover', replace(db, parent, removed, mutationOrder(mate).items, rng))) break
  }

  // At least one entrant comes from the entire shop, independent of the
  // parents. Fill duplicate or unavailable mutation slots the same way.
  for (let i = 0; next.length < populationSize && i < 64; i++) {
    const explorer = drafts.at(Math.floor(rng() * drafts.length))
    offer('Exploration', replace(db, explorer, slots, purchases, rng))
  }
  if (next.length !== populationSize) throw new Error('Could not generate twelve distinct legal builds.')
  return next
}
