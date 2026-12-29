import { duels, fightsPerPair, pairingBatches } from './tournament-engine.js'

const natural = (n) => typeof n === 'bigint' && n >= 0n
const count = (n) => Number.isSafeInteger(n) && n >= 0
function invalid() {
  throw new Error('Invalid tournament checkpoint')
}

// Math.min cannot operate on BigInt ranks.
function minimum(a, b) {
  if (a < b) return a
  return b
}

function pairs(lengths) {
  let prior = 0n,
    total = 0n
  for (const size of lengths) {
    total += size * prior
    prior += size
  }
  return total
}

// A rank is one build from each hero that still has builds. Each time a
// hero drops out, the stride of the flat index changes. The small list of
// strides gives direct access to either coordinate, including very late ranks.
function positions(lengths) {
  const sections = []
  let rank = 0n,
    start = 0n
  const ends = [...new Set(lengths)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  for (const end of ends) {
    if (end === 0n) continue
    const heroes = lengths.flatMap((n, i) => (n >= end ? [i] : []))
    const stride = BigInt(heroes.length)
    const stop = start + (end - rank) * stride
    sections.push({ rank, end, start, stop, heroes, stride })
    rank = end
    start = stop
  }
  function decode(index) {
    if (!natural(index) && !count(index)) throw new RangeError('Invalid build index')
    const pos = BigInt(index)
    const s = sections.find((row) => pos < row.stop)
    if (!s) throw new RangeError('Invalid build index')
    const delta = pos - s.start
    return { hero: s.heroes[Number(delta % s.stride)], rank: s.rank + delta / s.stride }
  }
  function encode(hero, rank) {
    const s = sections.find((row) => rank < row.end)
    return Number(s.start + (rank - s.rank) * s.stride) + s.heroes.indexOf(hero)
  }
  return { decode, encode, depth: rank }
}

// Each new build faces every earlier build of each other hero. For two
// builds from the same round, only the later hero issues the challenge.
function* round(lengths, rank) {
  for (const [a, n] of lengths.entries()) {
    if (n <= rank) continue
    for (const [b, m] of lengths.entries()) {
      if (a === b || !m) continue
      const end = m <= rank ? m : rank + BigInt(b < a)
      if (end) yield { a, b, end, offset: 0n }
    }
  }
}

export function streamTournament(db, spaces, fight, lookup, onRound) {
  const lengths = spaces.map((s) => s.length)
  if (!lengths.every(natural)) throw new RangeError('Invalid tournament space')
  const total = pairs(lengths)
  const { decode, encode, depth } = positions(lengths)
  function entrant(index) {
    const { hero, rank } = decode(index)
    return spaces[hero].at(rank)
  }
  const duel = duels(db, fight, entrant, 128)
  const start = () => ({ done: 0n, depth: 0n, rows: [] })

  // Restore directly at the active round. The matrix contains only counts
  // for that round, one per hero pairing, never a list of simulated games.
  function inspect(state, report) {
    if (
      !natural(state?.done) ||
      !natural(state.depth) ||
      state.done > total ||
      state.depth > depth ||
      (state.done === total && state.depth !== (total ? depth : 0n)) ||
      !Array.isArray(state.rows)
    )
      invalid()
    const n = state.depth
    const previous = lengths.map((m) => minimum(m, n))
    let offset = state.done - pairs(previous)
    if (offset < 0n) invalid()
    const seen = lengths.map(() => lengths.map(() => 0))
    const added = new Set()
    const schedule = round(lengths, n)
    let block = schedule.next().value
    while (block) {
      const { a, b, end } = block
      const size = minimum(offset, end)
      if (size) added.add(a)
      if (size > n) added.add(b)
      seen[a][b] = Number(size)
      if (offset < end) {
        block.offset = offset
        break
      }
      offset -= end
      block = schedule.next().value
    }
    if (!block && (offset !== 0n || state.done !== total)) invalid()
    if (previous.reduce((a, b) => a + b, BigInt(added.size)) !== BigInt(state.rows.length)) invalid()
    const prior = previous.map(Number)
    const current = Number(n)
    // A row covers only the builds already in memory. Its counters fit
    // in Number, but a sum across the entire field can exceed that limit.
    let credit = 0n,
      allDraws = 0n
    for (const [index, row] of state.rows.entries()) {
      if (!Array.isArray(row) || row.length !== spaces.length + 2) invalid()
      const [wins, draws] = row
      if (!count(wins) || !count(draws)) invalid()
      const { hero, rank } = decode(index)
      const r = Number(rank)
      let played = 0,
        opponents = 0,
        sum = 0,
        score = 0
      for (let h = 0; h < spaces.length; h++) {
        const earned = row[h + 2]
        // A prior build only gains a game when challenged this round.
        // A new one also earns games from challenges it initiates itself.
        const builds = (r === current ? seen[hero][h] : h === hero ? 0 : prior[h]) + Number(seen[h][hero] > r)
        const games = builds * fightsPerPair
        if (!count(earned) || earned > 2 * games) invalid()
        if (!games) continue
        score += earned
        sum += earned / (2 * games)
        opponents++
        played += games
      }
      if (wins + draws > played || score !== 2 * wins + draws) invalid()
      allDraws += BigInt(draws)
      credit += BigInt(score)
      if (report)
        report.push({
          index,
          points: opponents ? (100 * sum) / opponents : 0,
          opponents,
          played,
          wins,
          draws,
        })
    }
    if (credit !== 2n * state.done * BigInt(fightsPerPair) || allDraws % 2n) invalid()
    return { block, schedule }
  }

  // The checkpoint grows with builds seen, not the number of matches.
  // Rows store wins, draws, then integer half-points per opposing hero.
  function record(state, index, opponent, wins, draws) {
    state.rows[index] ??= Array(spaces.length + 2).fill(0)
    const row = state.rows[index]
    row[0] += wins
    row[1] += draws
    row[2 + opponent] += 2 * wins + draws
  }

  function* pairings(state, size, resolve = true) {
    if (!natural(size) && !count(size)) throw new RangeError('Invalid pairing count')
    let { block, schedule } = inspect(state)
    let depth = state.depth
    const stop = state.done + BigInt(size)
    for (let at = state.done; block && at < stop; at++) {
      const { a, b } = block
      const i = encode(a, depth)
      const j = encode(b, block.offset)
      block.offset++
      if (block.offset === block.end) block = schedule.next().value
      if (!block) {
        depth++
        schedule = round(lengths, depth)
        block = schedule.next().value
      }
      yield { i, j, cached: resolve && lookup?.(i, j), a, b, depth }
    }
  }
  function commit(state, { i, j, a, b, depth }, { wins, draws }) {
    record(state, i, b, wins, draws)
    record(state, j, a, fightsPerPair - wins - draws, draws)
    const finished = depth !== state.depth
    state.depth = depth
    if (finished) onRound?.(state)
  }
  function validate(state) {
    inspect(state)
    return true
  }
  function standings(state) {
    const report = []
    inspect(state, report)
    return report
  }
  // The next fair comparison point, even when some heroes exhaust their
  // inventories earlier than others.
  const through = (depth) => pairs(lengths.map((n) => minimum(n, depth)))
  return {
    total,
    fightsPerPair,
    start,
    ...pairingBatches(pairings, duel, commit),
    schedule: (state, size) => pairings(state, size, false),
    validate,
    standings,
    entrant,
    through,
  }
}
