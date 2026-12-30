import { explore, evolve } from './tournament-candidates.js'
import { roundImprovements } from './tournament-improvements.js'
import { fullSpace } from './tournament-space.js'
import { streamTournament } from './tournament-stream.js'

const boundaries = [20, 30]

// The schedule depends only on how many builds each hero can field. Only
// the identity of the next ten builds depends on the scores at a boundary.
// Save those votes once. Later fights change the totals in the live rows.
export function adaptiveRun(db, opening, fight, lookup, stackingFirst = true) {
  const count = opening.length
  if (count < 2) throw new Error('Missing hero loadouts')
  let groups = opening
  let parents = []
  let restored
  function spacesFor(pool) {
    return pool.map((group) => {
      const space = fullSpace(db, group[0].player.hero, group, stackingFirst)
      if (!space.length || (group.length >= 20 && space.prefix !== group.length))
        throw new Error('Invalid or duplicate tournament build.')
      return space
    })
  }
  let spaces = spacesFor(groups)
  // Loaded checkpoints and worker jobs already carry frozen candidates.
  // Leave the raw pools lazy for previews and the short local runs.
  function explored() {
    if (groups[0].length < 20) {
      groups = explore(db, opening, stackingFirst)
      spaces = spacesFor(groups)
    }
    return groups
  }
  const slots = spaces.map(({ length }, hero) => ({
    length,
    at(rank) {
      if (rank >= groups[hero].length) explored()
      return spaces[hero].at(rank)
    },
  }))
  function select(votes) {
    const depth = boundaries[parents.length]
    if (explored()[0].length === depth) {
      groups = evolve(db, groups, votes, stackingFirst)
      spaces = spacesFor(groups)
    }
    parents.push(votes)
  }
  function restore(state) {
    if (
      !Array.isArray(state.parents) ||
      !Array.isArray(state.improvements) ||
      state.improvements.length !== Number(state.depth) ||
      state.parents.length !== boundaries.filter((depth) => state.depth >= depth).length
    )
      throw new Error('Invalid tournament checkpoint')
    if (state === restored) return
    for (const [i, entry] of state.improvements.entries()) {
      if (entry?.round !== i + 1 || !Array.isArray(entry.gains) || entry.gains.length > count)
        throw new Error('Invalid tournament checkpoint')
      const seen = new Set()
      for (const gain of entry.gains) {
        if (
          !Array.isArray(gain) ||
          gain.length !== 3 ||
          !gain.every(Number.isSafeInteger) ||
          gain[0] < 0 ||
          gain[0] >= count ||
          seen.has(gain[0]) ||
          gain[1] < 1 ||
          gain[1] > i ||
          gain[2] <= 0 ||
          gain[2] > 2 * engine.fightsPerPair * (i + 1) * (count - 1)
        )
          throw new Error('Invalid tournament checkpoint')
        seen.add(gain[0])
      }
    }
    if (parents.length && JSON.stringify(state.parents) !== JSON.stringify(parents)) {
      groups = opening
      spaces = spacesFor(groups)
      parents = []
    }
    for (const votes of state.parents.slice(parents.length)) {
      const depth = boundaries[parents.length]
      const games = depth * (count - 1) * engine.fightsPerPair
      if (
        !Array.isArray(votes) ||
        votes.length !== depth * count ||
        votes.some(
          (row) =>
            !Array.isArray(row) ||
            row.length !== 2 ||
            !row.every((n) => Number.isSafeInteger(n) && n >= 0) ||
            row[0] + row[1] > games,
        )
      )
        throw new Error('Invalid tournament checkpoint')
      select(votes)
    }
    restored = state
  }
  function complete(state) {
    state.improvements.push(roundImprovements(state.rows, count))
    if (boundaries.includes(Number(state.depth))) {
      const votes = state.rows.map(([wins, draws]) => [wins, draws])
      state.parents.push(votes)
      select(votes)
    }
  }
  const engine = streamTournament(db, slots, fight, lookup, complete)
  // Workers receive only frozen builds. Never dispatch scores for children
  // before all matches used to choose their parents have been committed.
  function batchSize(state, limit) {
    const depth = boundaries.find((n) => state.depth < n)
    return depth ? Math.min(limit, Number(engine.through(BigInt(depth)) - state.done)) : limit
  }
  return {
    ...engine,
    builds: slots.reduce((sum, s) => sum + s.length, 0n),
    start: () => ({ ...engine.start(), parents: [], improvements: [] }),
    frozen: explored,
    batchSize,
    standings(state) {
      restore(state)
      return engine.standings(state)
    },
    validate(state) {
      restore(state)
      return engine.validate(state)
    },
    tasks(state, size) {
      restore(state)
      if (batchSize(state, size) < size)
        throw new Error('Finish this generation before requesting more duels.')
      return engine.tasks(state, size)
    },
    batch(state, size, onPair, scores) {
      restore(state)
      if (!lookup && scores && scores.length !== Number(size)) throw new Error('Wrong number of duel scores.')
      return engine.batch(state, size, onPair, scores, !lookup || batchSize(state, size) < size)
    },
  }
}
