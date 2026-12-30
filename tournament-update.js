import { adaptiveRun } from './tournament-adaptive.js'
import { extensionDepths, previousDepth, sharedRounds, sharedSeconds } from './tournament-checkpoint.js'
import { pairLimit, tournamentStore } from './tournament-store.js'

// Only this generator change preserves every duel input. Keep different
// publication keys so a new search never loads the old suggested builds.
export const previous = 'b11dff693be23b134a29363b17e7db970e25017e65cc9febe22bf6bb2549705f'
export const stacking = '82cffaffefa443eb3174cd6b921c848e2e0c4297eccc45a50ed240e21ccb1a50'

// These combat revisions kept the catalogue and entrant order. Each can
// display earlier standings without adopting their scores for new fights.
const combatRevisions = [
  'fc7b651bf16e7c2d3a30934e38389208ab20c9ad23c5306ea01dece27a3edbb7',
  'f3839d75101f212bac9d83aa1ca0ccbd69b05a6aa1d867a6d0f52ee5c411f7e2',
  '6875291e4ec8ed4a1f0f7dbbe88aebabf8647313b565e6484c52ece3782c1bf7',
]
export function standingsViewKey(saved, current) {
  const revision = combatRevisions.indexOf(current)
  if (revision < 0) return current
  if (saved === previous || saved === stacking) return stacking
  const prior = combatRevisions.indexOf(saved)
  return prior >= 0 && prior < revision ? saved : current
}

export function upgradePurchases(db, manifest, state, balance) {
  if (manifest.balance !== previous || balance !== stacking) return manifest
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
