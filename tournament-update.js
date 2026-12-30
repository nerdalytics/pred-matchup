import { extensionDepths, previousDepth, sharedSeconds } from './tournament-checkpoint.js'
import { pairLimit, tournamentStore } from './tournament-store.js'

// One locally played duel, even inside an unfinished round, pins the run
// to its original schedule. Check this before requesting even the index.
export function updateDepth(manifest, progress, engine) {
  const { state, reused, revision } = progress
  if (manifest.mode !== 'all' || manifest.shared !== true || manifest.fight.seconds !== sharedSeconds) return
  const depth = manifest.sharedDepth ?? manifest.groups[0].length
  if (
    !revision ||
    !extensionDepths.some((target) => previousDepth(target) === depth) ||
    !manifest.groups.every((group) => group.length === depth) ||
    state.depth !== BigInt(depth) ||
    state.done !== engine.through(state.depth) ||
    Number(state.done) !== reused ||
    state.done > pairLimit(progress)
  )
    return
  return depth
}

// Compare against the original block, before later opponents changed its
// standings. The active log is read and committed under the same revision.
export async function sharedUpdate(manifest, progress, next, store = tournamentStore) {
  const prior = next?.prior
  const { state, revision } = progress
  if (
    !prior ||
    prior.state.depth !== state.depth ||
    prior.state.done !== state.done ||
    next.state.done <= state.done ||
    next.state.depth <= state.depth ||
    !['balance', 'mode', 'total', 'builds', 'fightsPerPair'].every(
      (key) => manifest[key] === prior.ready[key],
    ) ||
    !['groups', 'fight'].every((key) => JSON.stringify(manifest[key]) === JSON.stringify(prior.ready[key])) ||
    !['parents', 'improvements', 'rows'].every(
      (key) => JSON.stringify(state[key]) === JSON.stringify(prior.state[key]),
    )
  )
    return

  const chunks = await store(undefined, revision)
  let offset = 0
  for (const chunk of chunks) {
    if (!(chunk instanceof Uint8Array)) return
    for (let i = 0; i < chunk.length; i++) if (chunk[i] !== next.pairs[offset++]) return
  }
  if (offset !== Number(state.done)) return
  return { ready: next.ready, state: next.state, pairs: next.pairs.slice(offset), reused: next.reused }
}
