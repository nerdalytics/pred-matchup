import { evolve } from './tournament-candidates.js'
import { sharedRounds } from './tournament-depths.js'
import { roundOffset, scoreByte, checkScores } from './tournament-ranges.js'
import { createRun } from './tournament-run.js'

// Older shared runs scored a shuffled 61st round after four generations.
// Its score (and any later local scores) cannot vote in generation five.
export function evolvedRounds(manifest) {
  if (manifest.evolved) return manifest.evolved
  if (!manifest.shared) return sharedRounds
  const depth = manifest.sharedDepth ?? manifest.groups[0].length
  return depth === 61 ? 60 : depth
}

export function generationPlan(manifest, engine, state) {
  const end = evolvedRounds(manifest)
  const boundary = engine.through(BigInt(end))
  if (state.done > boundary) return { rewind: end, boundary }
  const through = state.done === boundary ? end + 10 : end
  return { through, limit: engine.through(BigInt(through)), extend: state.done === boundary }
}

// Freeze a whole generation before scoring its first pairing. Later scores
// change the parent rankings, so a resume must reuse the exact same children.
export function nextGeneration(db, manifest, engine, state) {
  engine.validate(state)
  const { through, extend } = generationPlan(manifest, engine, state)
  if (!extend) throw new Error('Select parents only at the end of a generation.')
  const groups = engine.frozen()
  if (groups.some((group) => group.length !== through - 10))
    throw new Error('The saved generation is incomplete.')
  return {
    ...manifest,
    ...(manifest.shared ? { sharedDepth: manifest.sharedDepth ?? groups[0].length } : {}),
    evolved: through,
    groups: evolve(db, groups, state.rows),
  }
}

// Recount only the retained score prefix. Slicing the standings would keep
// points earned against discarded opponents and could change the parents.
export function rewindGeneration(db, manifest, progress, chunks) {
  const depth = evolvedRounds(manifest)
  const groups = manifest.groups.map((group) => group.slice(0, depth))
  const ready = { ...manifest, groups, evolved: depth }
  if (ready.shared) ready.sharedDepth = depth
  const engine = createRun(db, ready)
  const count = Number(engine.through(BigInt(depth)))
  if (progress.state.done <= count || groups.some((group) => group.length !== depth))
    throw new Error('No completed generation to restore.')
  const pairs = new Uint8Array(count)
  let offset = 0
  for (const chunk of chunks) {
    if (offset >= count) break
    if (chunk instanceof Uint8Array) {
      const prefix = chunk.subarray(0, count - offset)
      pairs.set(checkScores(prefix), offset)
      offset += prefix.length
    } else {
      const [i, j, wins, draws] = chunk
      if (roundOffset(groups.length, i, j) !== offset) throw new Error('Invalid tournament score order.')
      pairs[offset++] = scoreByte(wins, draws)
    }
  }
  if (offset !== count) throw new Error('Missing scores for the last generation.')
  const state = engine.start()
  for (let from = 0; from < count; from += 32768) {
    const scores = Array.from(pairs.subarray(from, from + 32768), (n) => ({ wins: n >> 3, draws: n & 7 }))
    engine.batch(state, scores.length, undefined, scores)
  }
  engine.validate(state)
  if (
    state.depth !== BigInt(depth) ||
    JSON.stringify(state.parents) !== JSON.stringify(progress.state.parents) ||
    JSON.stringify(state.improvements) !== JSON.stringify(progress.state.improvements.slice(0, depth))
  )
    throw new Error('Recorded scores do not match the saved generation.')
  return { ready, state, pairs, reused: Math.min(count, progress.reused ?? 0) }
}
