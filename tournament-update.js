import { adaptiveRun } from './tournament-adaptive.js'
import { extensionDepths, previousDepth, sharedRounds, sharedSeconds } from './tournament-checkpoint.js'
import { pairLimit, tournamentStore } from './tournament-store.js'

// Only this generator change preserves every duel input. Keep different
// publication keys so a new search never loads the old suggested builds.
export const previous = 'b11dff693be23b134a29363b17e7db970e25017e65cc9febe22bf6bb2549705f'
export const stacking = '82cffaffefa443eb3174cd6b921c848e2e0c4297eccc45a50ed240e21ccb1a50'

export function canUpgradePurchases(saved, current) {
  return saved === previous && current === stacking
}

export function upgradePurchases(db, manifest, state, balance) {
  if (!canUpgradePurchases(manifest.balance, balance)) return manifest
  const next = { ...manifest, balance }
  // Other modes already store their actual entrants and current population.
  if (manifest.mode !== 'all') return next

  // Reconstruct the old schedule from the original votes before switching
  // generators. Keep the active block of ten challengers or, after the
  // generations end, every started round (including a partial one).
  const { groups, fight } = manifest
  const old = adaptiveRun(db, groups, fight, undefined, false)
  old.validate(state)
  const started = Math.ceil(state.rows.length / groups.length)
  if (started <= Math.min(...groups.map((group) => group.length))) return next
  const through = started < sharedRounds ? Math.max(20, Math.ceil(started / 10) * 10) : started
  next.groups = old.frozen().map((group, hero) => {
    const entries = group.slice(0, through)
    while (entries.length < started) entries.push(old.entrant(entries.length * groups.length + hero))
    return entries
  })
  if (manifest.shared) next.sharedDepth = manifest.sharedDepth ?? groups[0].length
  return next
}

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
    (!progress.retained && state.done > pairLimit(progress))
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
    JSON.stringify(progress.retained) !== JSON.stringify(prior.retained) ||
    !['parents', 'improvements', 'rows'].every(
      (key) => JSON.stringify(state[key]) === JSON.stringify(prior.state[key]),
    )
  )
    return

  const chunks = await store(undefined, revision)
  let offset = 0
  for (const chunk of chunks) {
    if (!(chunk instanceof Uint8Array)) return
    for (let i = 0; i < chunk.length; i++) if (chunk[i] !== prior.pairs[offset++]) return
  }
  if (offset !== prior.pairs.length) return
  if (next.retained)
    return {
      ready: next.ready,
      state: next.state,
      pairs: next.pairs,
      retained: next.retained,
      reused: next.reused,
    }
  if (progress.retained || offset !== Number(state.done)) return
  for (let i = 0; i < offset; i++) if (prior.pairs[i] !== next.pairs[i]) return
  return { ready: next.ready, state: next.state, pairs: next.pairs.slice(offset), reused: next.reused }
}
