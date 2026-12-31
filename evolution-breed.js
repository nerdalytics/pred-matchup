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

// Share the legal moves, leaving the choice of parents and the budget for
// each move to the search. add() reports whether the build was new.
export function variants(db, parent, generation, rng, add) {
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
  const base = mutationOrder(parent)
  const slots = base.items.map((_, i) => i)
  const offer = (label, p) =>
    p && usable(db, p) && add(`G${generation} · ${label}`, { ...p, items: growthFirst(p.items) })

  function swap(count) {
    const removed = shuffle(slots, rng).slice(0, count)
    offer(count === 1 ? 'One item' : 'Two items', replace(db, base, removed, purchases, rng))
  }
  function stacking() {
    offer('Stacking item', replace(db, base, [pick(slots)], purchases.filter(isGrowthItem), rng))
  }

  const blessings = (eternal) => db.blessings.eternals[eternal].minor
  const draft = [
    () => shuffle(crestChoices(db, base.role), rng).some((crest) => offer('Crest', { ...base, crest })),
    () =>
      shuffle(db.eternals.keys(), rng).some((eternal) => {
        if (eternal === base.eternal) return false
        const minors = blessings(eternal).map((group) => pick(group).id)
        return offer('Eternal', { ...base, eternal, minors })
      }),
    ...blessings(base.eternal).map(
      (group, i) => () =>
        shuffle(group, rng).some(({ id }) =>
          offer(`Blessing ${i + 1}`, { ...base, minors: base.minors.with(i, id) }),
        ),
    ),
    () => shuffle(db.augments[base.hero], rng).some(({ id }) => offer('Augment', { ...base, augment: id })),
  ]

  // Keep the common purchases. Cross half the differing items with the
  // first suitable mate, and inherit its Eternal and both blessings together.
  function crossover(mates) {
    for (const { player: mate } of mates) {
      const differences = slots.filter((i) => !mate.items.includes(base.items[i]))
      if (differences.length < 2) continue
      const removed = shuffle(differences, rng).slice(0, Math.floor(differences.length / 2))
      const child = { ...base, eternal: mate.eternal, minors: mate.minors }
      if (offer('Crossover', replace(db, child, removed, mutationOrder(mate).items, rng))) break
    }
  }

  function explore(explorer) {
    offer('Exploration', replace(db, explorer, slots, purchases, rng))
  }
  return { swap, stacking, draft, crossover, explore }
}

// Evolve one hero in a fixed role. Score order, never the numerical margin,
// determines parent selection. Preserve the elites' actual purchase slots.
export function breed(db, ranked, generation, seed) {
  const leader = ranked[0]?.player
  if (!leader || !ranked.every(({ player: p }) => p.hero === leader.hero && p.role === leader.role))
    throw new Error('Breeding needs ranked builds for one hero and role.')
  const rng = sequence(seed ^ Math.imul(generation, 2654435761))
  const gear = inventories(db, leader.hero)
  const drafts = loadouts(db, leader.hero, leader.role)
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
  const moves = variants(db, leader, generation, rng, add)
  moves.swap(1)
  moves.swap(2)
  for (const change of moves.draft) change()
  moves.stacking()
  moves.crossover(ranked.slice(1))

  // At least one entrant comes from the entire shop, independent of the
  // parents. Fill duplicate or unavailable mutation slots the same way.
  for (let i = 0; next.length < populationSize && i < 64; i++) {
    moves.explore(drafts.at(Math.floor(rng() * drafts.length)))
  }
  if (next.length !== populationSize) throw new Error('Could not generate twelve distinct legal builds.')
  return next
}
