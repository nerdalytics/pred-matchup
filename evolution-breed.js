import { sequence } from './fight.js'
import { growthFirst, isGrowthItem } from './item-growth.js'
import { conflicts } from './match-rules.js'
import { loadouts } from './tournament-loadouts.js'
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

// Remove all outgoing purchases before testing replacements. This permits,
// for example, replacing Cursed Ring with its mutually exclusive alternative.
function replace(db, p, outgoing, choices, rng) {
  const child = { ...p, items: p.items.slice() }
  for (const i of outgoing) child.items[i] = ''
  let placed = 0
  for (const id of shuffle(choices, rng)) {
    if (p.items.includes(id) || conflicts(db, child, db.items.get(id))) continue
    child.items[outgoing[placed++]] = id
    if (placed === outgoing.length) return child
  }
}

// Evolve one hero in a fixed role. Score order, never the numerical margin,
// determines parent selection. Preserve the elites' actual purchase slots.
export function breed(db, ranked, generation, seed, stackingFirst = true) {
  const leader = ranked[0]?.player
  if (!leader || !ranked.every(({ player: p }) => p.hero === leader.hero && p.role === leader.role))
    throw new Error('Breeding needs ranked builds for one hero and role.')
  const rng = sequence(seed ^ Math.imul(generation, 2654435761))
  const pick = (list) => list[Math.floor(rng() * list.length)]
  const purchases = [...db.items.values()]
    .filter((item) => item.tier === 'complete' && !item.evolvesFrom)
    .map((item) => item.id)
  // Draw mutations from the same catalogue positions regardless of how
  // expensive it is to buy each item. Only growth positions define a variant.
  // add() restores purchase order before any child enters a fight.
  function mutationOrder(p) {
    const ordinary = purchases.filter((id) => p.items.includes(id) && !isGrowthItem(id))
    let next = 0
    return { ...p, items: p.items.map((id) => (isGrowthItem(id) ? id : ordinary[next++])) }
  }
  const best = mutationOrder(leader)
  const gear = inventories(db, best.hero)
  const drafts = loadouts(db, best.hero)
  const seen = new Set()
  const next = []
  function add(name, p, previous) {
    if (!p) return false
    const inventory = gear.indexOf(p.items)
    const draft = drafts.indexOf(p)
    const key = `${inventory}/${draft}`
    if (inventory < 0n || draft < 0 || seen.has(key) || previous?.has(key)) return false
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
    add(`G${generation} · ${label}`, stackingFirst && p ? { ...p, items: growthFirst(p.items) } : p)
  const slots = best.items.map((_, i) => i)
  for (const count of [1, 2]) {
    const removed = shuffle(slots, rng).slice(0, count)
    offer(count === 1 ? 'One item' : 'Two items', replace(db, best, removed, purchases, rng))
  }

  const crests = db.crestPaths.flatMap((path) => path.finals)
  shuffle(crests, rng).some((crest) => offer('Crest', { ...best, crest }))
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

  // Prefer testing timing on the highest-ranked existing growth purchase.
  // Retry a slot already tried by a lower-ranked parent before leaving the
  // experiment out of the field. Older checkpoints retain their original draw.
  const previous = stackingFirst
    ? new Set(ranked.map(({ player: p }) => `${gear.indexOf(p.items)}/${drafts.indexOf(p)}`))
    : undefined
  const timed = ranked.some(({ player: p }) => {
    const from = pick(slots.filter((i) => isGrowthItem(p.items[i])))
    if (from === undefined) return false
    return shuffle(slots, rng).some((to) => {
      const items = p.items.with(from, p.items[to]).with(to, p.items[from])
      return add(`G${generation} · Purchase timing`, { ...p, items }, previous)
    })
  })
  if (!timed) offer('Stacking item', replace(db, best, [pick(slots)], purchases.filter(isGrowthItem), rng))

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
    explorer.role = best.role
    offer('Exploration', replace(db, explorer, slots, purchases, rng))
  }
  if (next.length !== populationSize) throw new Error('Could not generate twelve distinct legal builds.')
  return next
}
