import { importImprovements } from './tournament-improvements.js'
import { player } from './match-rules.js'
import { inventories } from './tournament-space.js'
import { loadouts } from './tournament-loadouts.js'
import { fightsPerPair } from './tournament-engine.js'

// A portable file contains build identities and integer matchup counts.
// Never include user saves, notes, match state or a trusted ranking.
export const maxPairs = 3_000_000
export const maxBytes = 64 * 1024 * 1024

// Shared rounds alone can hold millions of duels. Iterate their implicit
// schedule on demand instead of keeping a second, expanded table on a phone.
export class PackedPairs {
  constructor(engine, chunks) {
    this.engine = engine
    this.chunks = chunks
    this.length = chunks[0].length + chunks.length - 1
  }

  *[Symbol.iterator]() {
    const packed = this.chunks[0]
    let k = 0
    for (const { i, j } of this.engine.schedule(this.engine.start(), packed.length)) {
      const score = packed[k++]
      yield [i, j, score >> 3, score & 7]
    }
    for (let n = 1; n < this.chunks.length; n++) yield this.chunks[n]
  }
}

export function resultsBlob(file) {
  const type = 'application/json'
  if (!(file.pairs instanceof PackedPairs)) return new Blob([JSON.stringify(file)], { type })
  const { pairs, ...header } = file
  const parts = [JSON.stringify(header).slice(0, -1), ',"pairs":[']
  let rows = []
  for (const pair of pairs) {
    rows.push(JSON.stringify(pair))
    if (rows.length === 8192) {
      parts.push(new Blob([rows.join(',')]))
      rows = []
    }
  }
  if (rows.length) parts.push(new Blob([rows.join(',')]))
  const chunks = parts.slice(2).flatMap((chunk, index) => (index ? [',', chunk] : [chunk]))
  return new Blob([parts[0], parts[1], ...chunks, ']}'], { type })
}

function describe(p) {
  return [p.hero, p.role, p.items, p.crest, p.eternal, p.minors, p.augment]
}

export function makeResults(manifest, engine, state, pairs) {
  engine.validate(state)
  if (!pairs.length || pairs.length > maxPairs || BigInt(pairs.length) !== BigInt(state.done))
    throw new Error('The saved matchups do not cover this checkpoint.')
  const builds = state.rows.map((_, i) => {
    const { player: p, name } = engine.entrant(i)
    return [...describe(p), name]
  })
  return {
    version: 1,
    balance: manifest.balance,
    mode: manifest.mode,
    seconds: manifest.fight.seconds,
    complete: state.done === engine.total,
    builds,
    pairs,
  }
}

function invalid() {
  throw new Error('Invalid tournament results. Choose a results JSON exported by Pred Matchup.')
}

export function readResults(db, file, balance) {
  if (file?.version !== 1) invalid()
  if (!balance || file.balance !== balance)
    throw new Error('Balance or simulation changed. These results are out of date.')
  const { mode, seconds, complete, builds, pairs } = file
  if (
    !['all', 'profiles', 'fit'].includes(mode) ||
    !Number.isInteger(seconds) ||
    seconds < 5 ||
    seconds > 60 ||
    typeof complete !== 'boolean' ||
    !Array.isArray(builds) ||
    builds.length < 2 ||
    builds.length > 4096 ||
    (!Array.isArray(pairs) && !(pairs instanceof PackedPairs)) ||
    !pairs.length ||
    pairs.length > maxPairs
  )
    invalid()
  const byHero = new Map()
  const entries = new Map()
  const rows = builds.map((parts, index) => {
    if (!Array.isArray(parts) || parts.length !== 8) invalid()
    const [hero, role, items, crest, eternal, minors, augment, name] = parts
    if (
      !db.heroes.has(hero) ||
      typeof name !== 'string' ||
      name.length > 240 ||
      !Array.isArray(minors) ||
      minors.length !== 2
    )
      invalid()
    if (!byHero.has(hero))
      byHero.set(hero, { gear: inventories(db, hero), draft: loadouts(db, hero), count: 0 })
    const group = byHero.get(hero)
    const p = { ...player(hero), level: 18, role, items, crest, eternal, minors, augment }
    const rank = group.gear.indexOf(items)
    if (rank < 0n || group.draft.indexOf(p) < 0) invalid()
    p.items = group.gear.at(rank)
    const key = JSON.stringify(describe(p))
    if (entries.has(key)) invalid()
    entries.set(key, index)
    group.count++
    if ((mode === 'fit' && group.count > 1) || (mode === 'profiles' && group.count > 9)) invalid()
    return { index, name, player: p, played: 0, wins: 0, draws: 0, scores: new Map() }
  })
  const n = rows.length
  const grid = new Uint8Array(n * n)
  function add(i, j, wins, draws) {
    const row = rows[i]
    const hero = rows[j].player.hero
    const score = row.scores.get(hero) ?? { earned: 0, games: 0 }
    score.earned += 2 * wins + draws
    score.games += fightsPerPair
    row.scores.set(hero, score)
    row.played += fightsPerPair
    row.wins += wins
    row.draws += draws
    grid[i * n + j] = 1 + wins * 8 + draws
  }
  for (const pair of pairs) {
    if (!Array.isArray(pair) || pair.length !== 4 || !pair.every(Number.isSafeInteger)) invalid()
    const [i, j, wins, draws] = pair
    if (
      i < 0 ||
      j < 0 ||
      i >= n ||
      j >= n ||
      wins < 0 ||
      draws < 0 ||
      wins + draws > fightsPerPair ||
      rows[i].player.hero === rows[j].player.hero ||
      grid[i * n + j]
    )
      invalid()
    add(i, j, wins, draws)
    add(j, i, fightsPerPair - wins - draws, draws)
  }
  if (complete && (mode === 'all' || byHero.size !== db.heroes.size)) invalid()
  for (const row of rows) {
    if (complete && row.played !== (n - byHero.get(row.player.hero).count) * fightsPerPair) invalid()
    row.opponents = row.scores.size
    let points = 0
    for (const { earned, games } of row.scores.values()) points += earned / (2 * games)
    row.points = row.opponents ? (100 * points) / row.opponents : 0
    row.scores = undefined
  }
  function lookup(i, j) {
    if (!Number.isInteger(i) || !Number.isInteger(j) || i < 0 || j < 0 || i >= n || j >= n) return null
    const code = grid[i * n + j] - 1
    return code < 0 ? null : { wins: Math.floor(code / 8), draws: code % 8 }
  }
  return {
    mode,
    seconds,
    complete,
    balance,
    rows: rows.filter((r) => r.played),
    pairs: pairs.length,
    improvements: mode === 'all' ? importImprovements(builds, pairs, db.heroes.size) : [],
    lookup,
    indexOf(p) {
      // Ignore ordinary-item permutations only. Growth slots, role and
      // every draft choice on each side still participate in the lookup.
      const gear = byHero.get(p.hero)?.gear
      if (!gear) return -1
      const rank = gear.indexOf(p.items)
      if (rank < 0n) return -1
      return entries.get(JSON.stringify(describe({ ...p, items: gear.at(rank) }))) ?? -1
    },
  }
}

export async function publishedResults() {
  const response = await fetch('./data/tournament-results.json', { cache: 'no-cache' })
  if (!response.ok) throw new Error('Could not load published results.')
  if (+response.headers.get('content-length') > maxBytes) invalid()
  const file = await response.blob()
  if (file.size > maxBytes) invalid()
  return JSON.parse(await file.text())
}
