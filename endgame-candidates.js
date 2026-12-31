import { shuffle, usable, variants } from './evolution-breed.js'
import { sequence } from './fight.js'
import { deferManta } from './item-growth.js'
import { isCandidate } from './item-priority.js'
import { loadouts } from './tournament-loadouts.js'
import { heroSeed, inventories } from './tournament-space.js'

export const seedCount = 20
export const survivorCount = 10

// One inventory rank per set, even if a different mutation found the same
// purchases in another order. Each hero keeps its own history of ranks.
const catalogues = new WeakMap()
function catalogue(db, hero) {
  if (!catalogues.has(db)) catalogues.set(db, new Map())
  const cached = catalogues.get(db)
  if (!cached.has(hero)) {
    const role = db.heroes.get(hero)?.roles[0]
    if (!role) throw new Error('Unknown endgame hero.')
    const gear = inventories(db, hero, true, role)
    const drafts = loadouts(db, hero, role)
    const shop = [...db.items.values()].filter((item) => item.tier === 'complete' && !item.evolvesFrom)
    cached.set(hero, { gear, drafts, shop })
  }
  return cached.get(hero)
}

function candidate(db, player) {
  const { gear, drafts } = catalogue(db, player.hero)
  const inventory = gear.indexOf(player.items)
  const draft = drafts.indexOf(player)
  if (player.level !== 18 || inventory < 0n || draft < 0 || !usable(db, player))
    throw new Error('Invalid endgame build.')
  const key = `${inventory.toString(36)}/${draft.toString(36)}`
  const clean = drafts.at(draft)
  clean.items = gear.at(inventory)
  return { key, clean }
}

// Use strict validation for a checkpoint. Only the canonical order and
// default combat state of a generated player can enter the next generation.
export function endgameKey(db, entry, strict = false) {
  const { key, clean } = candidate(db, entry.player)
  if (strict && JSON.stringify(clean) !== JSON.stringify(entry.player))
    throw new Error('Unexpected endgame player or purchase order.')
  return key
}

// Rotate the three leaders through a one-item swap, a two-item swap and a
// stacking purchase. Each also tries a different change to its draft.
function challenge(db, hero, generation, survivors, offer) {
  const rng = sequence(heroSeed(`${hero}/parents/${generation}`))
  const moves = survivors.slice(0, 3).map(({ player }) => variants(db, player, generation, rng, offer))
  const parent = (i) => moves[(generation - 1 + i) % moves.length]
  parent(0).swap(1)
  parent(1).swap(2)
  parent(2).stacking()
  for (const [i, { draft }] of moves.entries()) draft[(generation - 1 + i) % draft.length]()

  // Two different parents cross with suitable mates drawn first from the
  // top five. Six mutations and two crosses leave at least two shop draws.
  for (const move of [parent(0), parent(1)]) {
    move.crossover([...shuffle(survivors.slice(0, 5), rng), ...survivors.slice(5)])
  }
}

function field(db, hero, generation, survivors, history) {
  const seen = new Set(history)
  const group = survivors.slice()
  const kept = new Set()
  for (const entry of group) {
    const key = endgameKey(db, entry, true)
    if (entry.player.hero !== hero || kept.has(key) || !seen.has(key))
      throw new Error('Invalid endgame survivors.')
    kept.add(key)
  }
  function offer(name, player) {
    const { key, clean } = candidate(db, player)
    if (seen.has(key)) return false
    seen.add(key)
    group.push({ name, player: clean })
    return true
  }
  if (generation) challenge(db, hero, generation, survivors, offer)

  // Draw from the full shop without a predefined build or goal. The same
  // draw fills slots left by mutations that were tested in earlier rounds.
  const { drafts, shop } = catalogue(db, hero)
  const rng = sequence(heroSeed(`${hero}/${generation}`))
  for (let attempt = 0; group.length < seedCount && attempt < 64; attempt++) {
    const player = drafts.at(Math.floor(rng() * drafts.length))
    player.items = []
    const support = deferManta(db, player)
    for (const item of shuffle(shop, rng)) {
      if (support && item.id === 'manta-scythe') continue
      if (isCandidate(db, player, item)) player.items.push(item.id)
      if (player.items.length === 6) break
    }
    if (player.items.length === 6)
      offer(generation ? `G${generation} · Exploration` : `Seed ${group.length + 1}`, player)
  }
  if (group.length !== seedCount) throw new Error('Insufficient distinct legal endgame builds.')
  return { group, history: [...seen] }
}

export function endgameCandidates(db, prior = null) {
  const generation = prior === null ? 0 : prior.generation + 1
  if (
    prior !== null &&
    (!Number.isSafeInteger(generation) ||
      generation < 1 ||
      prior.groups?.length !== db.heroes.size ||
      prior.tested?.length !== db.heroes.size)
  )
    throw new Error('Invalid endgame generation.')
  const groups = []
  const tested = []
  for (const hero of db.heroes.keys()) {
    const i = groups.length
    const survivors = prior?.groups[i] ?? []
    const history = prior?.tested[i] ?? []
    if (
      prior &&
      (!Array.isArray(survivors) ||
        survivors.length !== survivorCount ||
        !Array.isArray(history) ||
        history.length !== seedCount + prior.generation * survivorCount ||
        new Set(history).size !== history.length)
    )
      throw new Error('Invalid endgame field or build history.')
    const result = field(db, hero, generation, survivors, history)
    groups.push(result.group)
    tested.push(result.history)
  }
  return { groups, tested }
}
