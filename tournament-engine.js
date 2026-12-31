import { projectBuild } from './progression-rules.js'
import { profileFor } from './fight-profile.js'
import { skirmish } from './fight.js'
import { player } from './match-rules.js'
import { endMinute, scenarioFactors } from './progress-timeline.js'

export const fightsPerPair = 2 * scenarioFactors.length
const natural = (n) => Number.isSafeInteger(n) && n >= 0

function invalid() {
  throw new Error('Invalid tournament checkpoint')
}

// Only projected combat profiles are cached. The streaming schedule caps
// the cache independently of the size of the candidate space.
export function duels(db, fight, entrant, limit = Infinity, { reengage = false } = {}) {
  const settings = { ...fight, minute: endMinute(fight.minute) }
  // Pools visit a matchup in different orders. Keep the same physical
  // seats for standard duels even when a caller asks for the other score.
  const symmetric =
    !settings.objectives &&
    !settings.group &&
    settings.terrain === 'open' &&
    JSON.stringify(settings.sides[0]) === JSON.stringify(settings.sides[1])
  const cache = new Map()
  function profiles(index, seat) {
    const key = settings.objectives ? 2 * index + Number(seat === 5) : index
    if (!cache.has(key)) {
      const { player: p, futureCrest } = entrant(index)
      // An entrant specifies a purchase order, not an observed inventory
      // at minute 30. projectBuild retains recorded counters including zero.
      const options = { saved: player(p.hero), role: p.role, minute: 0, futureCrest }
      if (cache.size >= limit) cache.delete(cache.keys().next().value)
      cache.set(
        key,
        scenarioFactors.map((factor) => {
          const { player: projected } = projectBuild(db, p, options, factor)
          return profileFor(db, projected, settings.objectives, seat, settings.minute)
        }),
      )
    }
    return cache.get(key)
  }

  return (i, j, trial = 0) => {
    let first = profiles(i, 0)
    let second = profiles(j, 5)
    const swapped = symmetric && first[0].p.hero > second[0].p.hero
    if (swapped) [first, second] = [second, first]
    let wins = 0,
      draws = 0,
      doubleKOs = 0
    for (let pace = 0; pace < scenarioFactors.length; pace++) {
      // Common random draws across builds and no dependence on batch size.
      const seed = Math.imul(trial * scenarioFactors.length + pace + 1, 2654435761) >>> 0
      for (const reverse of [false, true]) {
        const { score, elimination } = skirmish([first[pace], second[pace]], settings, seed, undefined, {
          reverse,
          reengage,
        })
        if (score === 1) wins++
        else if (score === 0.5) {
          draws++
          if (elimination) doubleKOs++
        } else if (score !== 0) throw new Error('Invalid duel score')
      }
    }
    const result = { wins: swapped ? fightsPerPair - wins - draws : wins, draws }
    if (reengage) result.doubleKOs = doubleKOs
    return result
  }
}

// Both clients walk the same schedule. The CLI asks for uncached pairs
// first, then commits the worker results in order. The browser scores each
// pair inline. Neither worker completion order nor cache hits move the cursor.
export function pairingBatches(schedule, duel, commit) {
  function tasks(state, size) {
    const pending = []
    for (const { i, j, cached } of schedule(state, size)) if (!cached) pending.push([i, j])
    return pending
  }

  function batch(state, size, onPair, scores, stream = false) {
    const pairs = schedule(state, size)
    // A streamed replay can cross a generation boundary. Resolve each
    // lookup only after earlier scores have selected the next candidates.
    const steps = scores && !stream ? [...pairs] : pairs
    if (scores && !stream && steps.filter((pair) => !pair.cached).length !== scores.length)
      throw new Error('Wrong number of duel scores.')
    let cursor = 0
    for (const pair of steps) {
      const { i, j, cached } = pair
      const result = cached ?? (scores ? scores[cursor++] : duel(i, j))
      if (!result) throw new Error('Wrong number of duel scores.')
      onPair?.(i, j, result, Boolean(cached))
      commit(state, pair, result)
      state.done++
    }
    if (scores && cursor !== scores.length) throw new Error('Wrong number of duel scores.')
    return state
  }
  return { tasks, batch }
}

// A block is the Cartesian product of two heroes' builds. Only the current
// block can be unfinished, so we never store a table of pairings or results.
export function tournament(db, entrants, fight, lookup) {
  const groups = Array.from(Map.groupBy(entrants.keys(), (i) => entrants[i].player.hero).values())
  let total = 0
  let preceding = 0
  for (const group of groups) {
    total += group.length * preceding
    preceding += group.length
  }
  const duel = duels(db, fight, (index) => entrants[index])

  function start() {
    return {
      done: 0,
      rows: entrants.map(() => ({ wins: 0, draws: 0, sum: 0, pending: 0 })),
    }
  }

  // Reconstruct progress from the number of completed pairings. Never
  // trust checkpoint-provided indices or rerun a duel to find the cursor.
  function inspect(state, report) {
    if (
      !natural(state?.done) ||
      state.done > total ||
      !Array.isArray(state.rows) ||
      state.rows.length !== entrants.length
    )
      invalid()
    const meta = groups.map(() => ({ heroes: 0, builds: 0 }))
    let completed = 0
    let offset = state.done
    let block
    outer: for (let a = 0; a < groups.length; a++) {
      for (let b = a + 1; b < groups.length; b++) {
        const size = groups[a].length * groups[b].length
        if (offset < size) {
          block = { a, b, offset }
          break outer
        }
        completed++
        offset -= size
        meta[a].heroes++
        meta[b].heroes++
        meta[a].builds += groups[b].length
        meta[b].builds += groups[a].length
      }
    }

    let completedScore = 0
    let pendingScore = 0
    let totalScore = 0
    let totalDraws = 0
    const width = block && groups[block.b].length
    for (const [g, group] of groups.entries()) {
      const { heroes, builds } = meta[g]
      for (const [pos, index] of group.entries()) {
        // Each left build meets every right build before the next left
        // build starts. A right build may have one extra match in this row.
        let active = 0
        if (g === block?.a) active = Math.max(0, Math.min(width, offset - pos * width))
        if (g === block?.b) active = Math.floor(offset / width) + Number(pos < offset % width)
        const played = (builds + active) * fightsPerPair
        const row = state.rows[index]
        if (!row) invalid()
        const { wins, draws, sum, pending } = row
        const credit = 2 * wins + draws
        const closed = credit - pending
        const max = 2 * builds * fightsPerPair
        if (
          !natural(wins) ||
          !natural(draws) ||
          wins + draws > played ||
          !natural(pending) ||
          pending > 2 * active * fightsPerPair ||
          closed < 0 ||
          closed > max ||
          !Number.isFinite(sum) ||
          sum < 0 ||
          sum > heroes ||
          (sum === 0) !== (closed === 0) ||
          (sum === heroes) !== (closed === max)
        )
          invalid()
        completedScore += sum / group.length
        pendingScore += pending
        totalScore += credit
        totalDraws += draws
        if (report) {
          const opponents = heroes + Number(active > 0)
          const partial = active ? pending / (2 * active * fightsPerPair) : 0
          const points = opponents ? (100 * (sum + partial)) / opponents : 0
          report[index] = { index, points, opponents, played, wins, draws }
        }
      }
    }
    // Each completed block awards one point across the two hero averages.
    // The active block and raw totals count exact half-points per duel.
    if (
      Math.abs(completedScore - completed) > 1e-8 ||
      pendingScore !== 2 * offset * fightsPerPair ||
      totalScore !== 2 * state.done * fightsPerPair ||
      totalDraws % 2
    )
      invalid()
    return block
  }

  function* schedule(state, count) {
    if (!natural(count)) throw new RangeError('Invalid pairing count')
    const block = inspect(state)
    const stop = Math.min(state.done + count, total)
    for (let at = state.done; at < stop; at++) {
      const left = groups[block.a]
      const right = groups[block.b]
      const i = left[Math.floor(block.offset / right.length)]
      const j = right[block.offset % right.length]
      block.offset++
      const last = block.offset === left.length * right.length
      yield { i, j, cached: lookup?.(i, j), left, right, last }
      if (last) {
        block.offset = 0
        block.b++
        if (block.b === groups.length) {
          block.a++
          block.b = block.a + 1
        }
      }
    }
  }

  function commit(state, { i, j, left, right, last }, { wins, draws }) {
    record(state.rows[i], wins, draws)
    record(state.rows[j], fightsPerPair - wins - draws, draws)
    if (!last) return
    for (const k of left) finish(state.rows[k], right.length)
    for (const k of right) finish(state.rows[k], left.length)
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
  return { total, fightsPerPair, start, ...pairingBatches(schedule, duel, commit), validate, standings }
}

function record(row, wins, draws) {
  row.wins += wins
  row.draws += draws
  row.pending += 2 * wins + draws
}

// Normalize per opposing hero so that one hero with many saved builds
// has the same influence on a rating as a hero with just one build.
function finish(row, count) {
  row.sum += row.pending / (2 * count * fightsPerPair)
  row.pending = 0
}
