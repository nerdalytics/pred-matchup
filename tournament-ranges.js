import { fightsPerPair } from './tournament-engine.js'

const natural = (n) => Number.isSafeInteger(n) && n >= 0

// Only the uniform prefix has a fixed stride. Once any hero has exhausted
// its builds, use the general schedule in tournament-stream.js instead.
function firstPair(heroes, i) {
  const rank = Math.floor(i / heroes)
  const hero = i % heroes
  // Completed rounds, then earlier challengers in this round. Each of
  // those challengers also met all heroes preceding it in the new round.
  const complete = ((heroes * (heroes - 1)) / 2) * rank * rank
  return complete + hero * (heroes - 1) * rank + (hero * (hero - 1)) / 2
}

// Opponents appear in hero order, oldest build first within each hero.
export function roundOffset(heroes, i, j) {
  if (!natural(heroes) || heroes < 2 || !natural(i) || !natural(j) || i <= j || i % heroes === j % heroes)
    throw new RangeError('Invalid tournament pairing.')
  const a = i % heroes
  const b = j % heroes
  const earlier = b - Number(b > a)
  const offset =
    firstPair(heroes, i) + earlier * Math.floor(i / heroes) + Math.min(a, b) + Math.floor(j / heroes)
  if (!natural(offset)) throw new RangeError('Tournament offset exceeds safe integer range.')
  return offset
}

// Seek directly to the challenger at start, even in the middle of a round.
// Each challenger k plays k - floor(k / heroes) >= k/2 earlier builds,
// so firstPair(i) >= i * (i - 1) / 4.
export function* roundRange(heroes, start, end) {
  if (!natural(heroes) || heroes < 2 || !natural(start) || !natural(end) || end < start)
    throw new RangeError('Invalid tournament range.')
  let i = 1
  let upper = 2 * Math.ceil(Math.sqrt(start + 1)) + 1
  while (i + 1 < upper) {
    const mid = Math.floor((i + upper) / 2)
    if (firstPair(heroes, mid) <= start) i = mid
    else upper = mid
  }
  let offset = start - firstPair(heroes, i)
  for (let position = start; position < end; i++) {
    const rank = Math.floor(i / heroes)
    const hero = i % heroes
    // Heroes before the challenger have one extra build this round.
    const before = hero * (rank + 1)
    for (; offset < i - rank && position < end; offset++, position++) {
      const earlier = offset < before
      const depth = earlier ? rank + 1 : rank
      const local = earlier ? offset : offset - before
      const opponent = (earlier ? 0 : hero + 1) + Math.floor(local / depth)
      yield [i, opponent + (local % depth) * heroes]
    }
    offset = 0
  }
}

// The published checkpoint reserves three low bits for draws.
export function scoreByte(wins, draws) {
  if (fightsPerPair > 7 || !natural(wins) || !natural(draws) || wins + draws > fightsPerPair)
    throw new RangeError('Invalid tournament score.')
  return wins * 8 + draws
}

export function checkScores(bytes) {
  if (
    !(bytes instanceof Uint8Array) ||
    fightsPerPair > 7 ||
    bytes.some((n) => (n >> 3) + (n & 7) > fightsPerPair)
  )
    throw new RangeError('Invalid tournament scores.')
  return bytes
}

// Check the expected length before decoding. A byte loop avoids the temporary
// per-character array that Uint8Array.from creates for large strings.
export function decodeScores(text, count, check = checkScores) {
  if (typeof text !== 'string' || text.length !== Math.ceil(count / 3) * 4)
    throw new Error('Invalid tournament score count.')
  let raw
  try {
    raw = atob(text)
  } catch {
    throw new Error('Invalid packed tournament scores.')
  }
  if (raw.length !== count || btoa(raw) !== text) throw new Error('Invalid packed tournament scores.')
  const bytes = new Uint8Array(count)
  for (let i = 0; i < count; i++) bytes[i] = raw.charCodeAt(i)
  return check(bytes)
}
