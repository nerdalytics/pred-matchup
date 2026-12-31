import { endgameCandidates, endgameKey, seedCount, survivorCount } from './endgame-candidates.js'
import { fightsPerPair } from './tournament-engine.js'
import { checkScores, decodeScores, roundOffset, roundRange, scoreByte } from './tournament-ranges.js'

export const generationLimit = 200
const pairCount = (heroes, depth) => ((heroes * (heroes - 1)) / 2) * depth ** 2
const points = (row) => 2 * row[0] + row[1]
const hasLength = (list, length) => Array.isArray(list) && list.length === length

// Each generation starts with its ten survivors in the first ten rounds.
// Only the new challengers' matches are sent to the duel workers.
export function endgameRange(heroes, generation) {
  if (
    !Number.isSafeInteger(heroes) ||
    heroes < 2 ||
    !Number.isSafeInteger(pairCount(heroes, seedCount)) ||
    !Number.isInteger(generation) ||
    generation < 0 ||
    generation > generationLimit
  )
    throw new RangeError('Invalid endgame tournament range.')
  return { start: generation ? pairCount(heroes, survivorCount) : 0, end: pairCount(heroes, seedCount) }
}

function invalid() {
  throw new Error('Invalid endgame tournament checkpoint.')
}

// All entrants in a field face the same number of builds per opposing hero.
// Keep exact half-points per opponent, following tournament-stream.js.
function standings(heroes, depth, bytes) {
  const rows = Array.from({ length: heroes * depth }, () => Array(heroes + 2).fill(0))
  let at = 0
  for (const [i, j] of roundRange(heroes, 0, bytes.length)) {
    const byte = bytes[at++]
    const wins = byte >> 3
    const draws = byte & 7
    const losses = fightsPerPair - wins - draws
    rows[i][0] += wins
    rows[i][1] += draws
    rows[i][2 + (j % heroes)] += 2 * wins + draws
    rows[j][0] += losses
    rows[j][1] += draws
    rows[j][2 + (i % heroes)] += 2 * losses + draws
  }
  return rows
}

// Rows report the whole field, but the next generation carries only matches
// among survivors. Check that the difference can come from the discarded games.
function checkRows(heroes, rows, bytes) {
  if (!hasLength(rows, heroes * survivorCount)) invalid()
  const kept = standings(heroes, survivorCount, bytes)
  const games = (seedCount - survivorCount) * fightsPerPair
  for (const [i, row] of rows.entries()) {
    if (!hasLength(row, heroes + 2) || !row.every(Number.isSafeInteger)) invalid()
    if (i >= heroes && points(row) > points(rows[i - heroes])) invalid()
    const wins = row[0] - kept[i][0]
    const draws = row[1] - kept[i][1]
    let earned = 0,
      minWins = 0,
      maxWins = 0
    for (let h = 0; h < heroes; h++) {
      const extra = row[2 + h] - kept[i][2 + h]
      if (extra < 0 || extra > 2 * games || (h === i % heroes && extra !== 0)) invalid()
      earned += extra
      // One draw per game yields at most 'games' points without a win.
      minWins += Math.max(0, extra - games)
      maxWins += Math.floor(extra / 2)
    }
    if (wins < minWins || wins > maxWins || earned !== 2 * wins + draws) invalid()
  }
}

function checkField(db, balance, state, prepared) {
  const heroes = db.heroes.size
  const { start } = endgameRange(heroes, state?.generation)
  const { generation, groups, tested, history } = state
  if (
    typeof balance !== 'string' ||
    !balance ||
    state.balance !== balance ||
    !hasLength(groups, heroes) ||
    !hasLength(tested, heroes) ||
    !hasLength(history, generation + Number(!prepared))
  )
    invalid()
  for (const [g, item] of history.entries()) {
    if (
      item?.generation !== g ||
      !Number.isInteger(item.improved) ||
      item.improved < 0 ||
      item.improved > (g ? heroes : 0)
    )
      invalid()
  }
  const size = seedCount + generation * (seedCount - survivorCount)
  const firstNew = generation ? size - (seedCount - survivorCount) : 0
  let improved = 0
  for (const [h, hero] of [...db.heroes.keys()].entries()) {
    if (!hasLength(tested[h], size) || !hasLength(groups[h], prepared ? seedCount : survivorCount)) invalid()
    const positions = new Map()
    for (const [i, key] of tested[h].entries()) {
      if (
        typeof key !== 'string' ||
        key.length > 32 ||
        !/^[0-9a-z]+\/[0-9a-z]+$/.test(key) ||
        positions.has(key)
      )
        invalid()
      positions.set(key, i)
    }
    for (const [rank, entry] of groups[h].entries()) {
      if (
        entry?.player?.hero !== hero ||
        typeof entry.name !== 'string' ||
        !entry.name ||
        entry.name.length > 120 ||
        Object.keys(entry).length !== 2
      )
        invalid()
      const key = endgameKey(db, entry, true)
      const index = positions.get(key)
      if (index === undefined) invalid()
      positions.delete(key)
      if (prepared) {
        const incumbent = generation && rank < survivorCount
        if (incumbent ? index >= firstNew : index !== size - seedCount + rank) invalid()
      } else if (generation && !rank && index >= firstNew) improved++
    }
  }
  if (!prepared && improved !== history[generation].improved) invalid()
  return decodeScores(state.scores, prepared ? start : pairCount(heroes, survivorCount))
}

export function validateEndgame(db, balance, prior) {
  const bytes = checkField(db, balance, prior, false)
  checkRows(db.heroes.size, prior.rows, bytes)
  return true
}

export function prepareEndgame(db, balance, prior = null) {
  if (prior !== null) validateEndgame(db, balance, prior)
  const generation = prior === null ? 0 : prior.generation + 1
  endgameRange(db.heroes.size, generation)
  if (typeof balance !== 'string' || !balance) invalid()
  const { groups, tested } = endgameCandidates(db, prior)
  return { balance, generation, groups, tested, scores: prior?.scores ?? '', history: prior?.history ?? [] }
}

// Re-ranking can reverse who issued the challenge. Store the result from
// the new challenger's seat, preserving draws in either direction.
function compact(heroes, slots, bytes) {
  const kept = new Uint8Array(pairCount(heroes, survivorCount))
  let at = 0
  for (const [i, j] of roundRange(heroes, 0, kept.length)) {
    const a = slots[i]
    const b = slots[j]
    const byte = bytes[roundOffset(heroes, Math.max(a, b), Math.min(a, b))]
    const draws = byte & 7
    kept[at++] = a > b ? byte : scoreByte(fightsPerPair - (byte >> 3) - draws, draws)
  }
  const parts = []
  for (let i = 0; i < kept.length; i += 16384) parts.push(String.fromCharCode(...kept.subarray(i, i + 16384)))
  return btoa(parts.join(''))
}

export function finishEndgame(db, prepared, fresh) {
  const heroes = db.heroes.size
  const prior = checkField(db, prepared?.balance, prepared, true)
  const { balance, generation, tested } = prepared
  const { start, end } = endgameRange(heroes, generation)
  if (!(fresh instanceof Uint8Array) || fresh.length !== end - start) invalid()
  const bytes = new Uint8Array(end)
  bytes.set(prior)
  bytes.set(checkScores(fresh), start)
  const all = standings(heroes, seedCount, bytes)
  const slots = []
  let improved = 0
  const groups = prepared.groups.map((group, h) => {
    const order = group.map((_, rank) => rank * heroes + h)
    // Break ties in original order so an equal challenger never displaces a survivor.
    order.sort((a, b) => points(all[b]) - points(all[a]) || a - b)
    if (generation && order[0] >= survivorCount * heroes) improved++
    return order.slice(0, survivorCount).map((id, rank) => {
      slots[rank * heroes + h] = id
      return group[Math.floor(id / heroes)]
    })
  })
  const scores = compact(heroes, slots, bytes)
  const history = [...prepared.history, { generation, improved }]
  const rows = slots.map((id) => all[id])
  return { balance, generation, groups, tested, scores, history, rows }
}
