import { fightsPerPair } from './tournament-engine.js'
import { checkScores, roundOffset, roundRange, scoreByte } from './tournament-ranges.js'

// These limits apply to the active browser log. A release can be larger.
export const browserPairs = 11_000_000
export const browserBuilds = 5000
const count = (heroes, depth) => ((heroes * (heroes - 1)) / 2) * depth ** 2

export function detailDepth(heroes) {
  return Math.min(Math.floor(browserBuilds / heroes), Math.floor(Math.sqrt(browserPairs / count(heroes, 1))))
}

function invalid() {
  throw new Error('The saved matchups do not cover this checkpoint.')
}

// Each compact slot points to an original entrant. Within a hero, survivors
// stay in round order, so new challenges still append in schedule order.
function checkSlots(slots, heroes, depth) {
  if (
    !Array.isArray(slots) ||
    !slots.length ||
    slots.length % heroes ||
    slots.length > detailDepth(heroes) * heroes ||
    slots.some(
      (id, i) =>
        !Number.isSafeInteger(id) ||
        id < 0 ||
        id >= heroes * depth ||
        id % heroes !== i % heroes ||
        (i >= heroes && slots[i - heroes] >= id),
    )
  )
    invalid()
}

function reverse(byte) {
  const draws = byte & 7
  return ((fightsPerPair - (byte >> 3) - draws) << 3) | draws
}

// Convert a full schedule cursor to the number of bytes retained. On a
// partial round, locate the next opponent and count only surviving earlier
// builds of that hero in the challenger's current block.
export function retainedCount(heroes, state, slots) {
  const depth = Number(state.depth)
  const done = Number(state.done)
  const complete = done === count(heroes, depth)
  checkSlots(slots, heroes, depth + Number(!complete))
  const size = slots.length / heroes
  if (complete) return count(heroes, size)
  if (
    done < count(heroes, depth) ||
    done >= count(heroes, depth + 1) ||
    slots.slice(-heroes).some((id, i) => id !== depth * heroes + i)
  )
    invalid()
  const [[i, j]] = roundRange(heroes, done, done + 1)
  const challenger = (size - 1) * heroes + (i % heroes)
  let at = roundOffset(heroes, challenger, j % heroes)
  for (let k = j % heroes; k < slots.length && slots[k] < j; k += heroes) at++
  return at
}

// At a completed round every entrant has faced the same number of builds
// per opposing hero. Integer half-points rank them exactly, including ties.
// Drop only details. All original rows, parent votes and the cursor survive.
export function strongestSlots(heroes, state, prior, keep = detailDepth(heroes)) {
  const depth = Number(state.depth)
  const before = Number(prior.state.depth)
  const old = prior.retained
  if (old) checkSlots(old, heroes, before)
  if (
    state.done !== BigInt(count(heroes, depth)) ||
    state.rows.length !== heroes * depth ||
    keep > detailDepth(heroes)
  )
    invalid()
  const available = old ?? Array.from({ length: before * heroes }, (_, i) => i)
  const candidates = Array.from({ length: heroes }, () => [])
  for (const id of available) candidates[id % heroes].push(id)
  for (let id = before * heroes; id < state.rows.length; id++) candidates[id % heroes].push(id)
  const points = (id) => 2 * state.rows[id][0] + state.rows[id][1]
  const retained = []
  for (const [hero, ids] of candidates.entries()) {
    if (ids.length < keep) invalid()
    ids.sort((a, b) => points(b) - points(a) || a - b)
    ids.length = keep
    ids.sort((a, b) => a - b)
    for (const [rank, id] of ids.entries()) retained[rank * heroes + hero] = id
  }

  return retained
}

export function retainBest(heroes, state, prior, extra, keep = detailDepth(heroes)) {
  const retained = strongestSlots(heroes, state, prior, keep)
  const start = Number(prior.state.done)
  const old = prior.retained
  if (
    prior.pairs.length !== (old ? count(heroes, old.length / heroes) : start) ||
    extra.length !== Number(state.done) - start
  )
    invalid()
  // Old scores use old compact slots. A downloaded extension uses full
  // schedule offsets. A change of challenger also reverses wins and losses.
  const positions = old && new Map(old.map((id, i) => [id, i]))
  const source = retained.map((id) =>
    positions ? positions.get(id) : id < prior.state.rows.length ? id : undefined,
  )
  const pairs = new Uint8Array(count(heroes, keep))
  let to = 0
  for (let i = 1; i < retained.length; i++) {
    for (let hero = 0; hero < heroes; hero++) {
      if (i % heroes === hero) continue
      for (let j = hero; j < i; j += heroes) {
        const priorPair = source[i] !== undefined && source[j] !== undefined
        const a = priorPair ? source[i] : retained[i]
        const b = priorPair ? source[j] : retained[j]
        const offset = roundOffset(heroes, Math.max(a, b), Math.min(a, b))
        const byte = priorPair ? prior.pairs[offset] : extra[offset - start]
        pairs[to++] = a > b ? byte : reverse(byte)
      }
    }
  }
  return { retained, pairs }
}

export function storedScores(heroes, chunks, size) {
  const pairs = new Uint8Array(size)
  let at = 0
  for (const chunk of chunks) {
    if (chunk instanceof Uint8Array) {
      pairs.set(checkScores(chunk), at)
      at += chunk.length
    } else {
      const [i, j, wins, draws] = chunk
      if (roundOffset(heroes, i, j) !== at) invalid()
      pairs[at++] = scoreByte(wins, draws)
    }
  }
  if (at !== size) invalid()
  return pairs
}

// A full log saved by an earlier browser may already be partway through
// the round. Subtract just those partial votes before choosing survivors.
function completedPrefix(heroes, state, scores, boundary) {
  const size = Number(state.depth) * heroes
  const rows = state.rows.slice(0, size).map(([wins, draws]) => [wins, draws])
  let at = boundary
  for (const [, j] of roundRange(heroes, boundary, Number(state.done))) {
    const byte = scores[at++]
    if (j >= size) continue
    const draws = byte & 7
    rows[j][0] -= fightsPerPair - (byte >> 3) - draws
    rows[j][1] -= draws
  }
  return { depth: state.depth, done: BigInt(boundary), rows }
}

// Reserve one slot per hero only when the next round starts. An unfinished
// challenger never displaces a survivor on the strength of a partial score.
export async function retainBatch(heroes, progress, data, read, capacity = detailDepth(heroes)) {
  const { state, revision } = progress
  const depth = Number(state.depth)
  const start = Number(state.done)
  if (depth < capacity || progress.standingsOnly || (!progress.retained && progress.savedPairs !== start))
    return data
  if (
    data.pairs.length !== Number(data.state.done) - start ||
    Number(data.state.done) > count(heroes, depth + 1)
  )
    invalid()
  let retained = progress.retained
  let base = null,
    previous = null
  const boundary = count(heroes, depth)
  if (start === boundary || !retained) {
    const chunks = await read(undefined, revision)
    const prior = { ...progress, pairs: storedScores(heroes, chunks, progress.savedPairs) }
    if (start !== boundary) {
      prior.state = completedPrefix(heroes, state, prior.pairs, boundary)
      previous = prior.pairs.subarray(boundary)
      prior.pairs = prior.pairs.subarray(0, boundary)
    }
    const saved = retainBest(heroes, prior.state, prior, new Uint8Array(), capacity - 1)
    retained = saved.retained
    for (let i = 0; i < heroes; i++) retained.push(depth * heroes + i)
    base = saved.pairs
  }
  checkSlots(retained, heroes, depth + 1)
  const slots = new Map(retained.map((id, i) => [id, i]))
  const tail = []
  let at = previous ? boundary : start
  const offset = base?.length ?? progress.savedPairs
  for (const [i, j] of roundRange(heroes, at, Number(data.state.done))) {
    const byte = at < start ? previous[at - boundary] : data.pairs[at - start]
    at++
    if (!slots.has(j)) continue
    if (roundOffset(heroes, slots.get(i), slots.get(j)) !== offset + tail.length) invalid()
    tail.push(byte)
  }
  const pairs = new Uint8Array((base?.length ?? 0) + tail.length)
  if (base) pairs.set(base)
  pairs.set(tail, pairs.length - tail.length)
  return { ...data, retained, pairs, replaceScores: Boolean(base) }
}

export function retainedRanking(manifest, engine, progress, chunks) {
  const { state, savedPairs = Number(state.done), retained = state.rows.map((_, i) => i) } = progress
  const heroes = manifest.groups.length
  const pairs = storedScores(heroes, chunks, savedPairs)
  const slots = new Map(retained.map((id, i) => [id, i]))
  const rows = engine
    .standings(state)
    .filter((row) => slots.has(row.index))
    .map((row) => ({ ...row, ...engine.entrant(row.index) }))
  return {
    mode: 'all',
    seconds: manifest.fight.seconds,
    rows,
    pairs: savedPairs,
    processed: progress.retained && { builds: state.rows.length, pairs: Number(state.done) },
    complete: false,
    lookup(i, j) {
      const a = slots.get(i)
      const b = slots.get(j)
      if (a === undefined || b === undefined || a % heroes === b % heroes) return null
      const byte = pairs[roundOffset(heroes, Math.max(a, b), Math.min(a, b))]
      if (byte === undefined) return null
      return { wins: (a > b ? byte : reverse(byte)) >> 3, draws: byte & 7 }
    },
  }
}
