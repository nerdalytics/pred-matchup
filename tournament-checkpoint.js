import { fightSettings } from './match-rules.js'
import { createRun } from './tournament-run.js'
import { maxPairs, PackedPairs } from './tournament-results.js'

export const sharedRounds = 40
export const sharedSeconds = 20

// One byte per scheduled pairing. Build indices are implicit. Only an export
// or a head-to-head query needs to expand the published prefix into records.
export function unpackPairs(engine, chunks, lazy = false) {
  const packed = chunks[0]
  if (!(packed instanceof Uint8Array)) return chunks
  if (!engine.schedule) {
    const pairs = engine.tasks(engine.start(), packed.length)
    for (const [k, score] of packed.entries()) pairs[k].push(score >> 3, score & 7)
    return pairs.concat(chunks.slice(1))
  }
  const pairs = new PackedPairs(engine, chunks)
  return lazy ? pairs : Array.from(pairs)
}

function invalid() {
  throw new Error('Invalid shared tournament checkpoint.')
}

export function restoreRounds(db, file, balance, mode) {
  const { groups, rows, scores } = file
  if (
    file.version !== 1 ||
    file.balance !== balance ||
    file.mode !== mode ||
    file.seconds !== sharedSeconds ||
    file.rounds !== sharedRounds ||
    !['all', 'profiles', 'fit'].includes(mode) ||
    !Array.isArray(groups) ||
    groups.length !== db.heroes.size ||
    typeof scores !== 'string' ||
    scores.length > 2 * maxPairs
  )
    invalid()
  let h = 0
  for (const hero of db.heroes.keys()) {
    const group = groups[h++]
    if (
      !Array.isArray(group) ||
      !group.length ||
      (mode === 'all' ? group.length !== sharedRounds : group.length > (mode === 'fit' ? 1 : 9)) ||
      group.some(
        ({ player, name }) => player.hero !== hero || player.level !== 18 || typeof name !== 'string',
      )
    )
      invalid()
  }
  const fight = fightSettings({ seconds: sharedSeconds, minute: 30, peak: true })
  const config = { groups, mode, fight, balance }
  const engine = createRun(db, config)
  const { builds, total, fightsPerPair } = engine
  const state =
    mode === 'all'
      ? {
          rows,
          parents: file.parents,
          improvements: file.improvements,
          depth: BigInt(sharedRounds),
          done: engine.through(BigInt(sharedRounds)),
        }
      : { rows, done: total }
  engine.validate(state)
  const pairs = Uint8Array.from(atob(scores), (c) => c.charCodeAt(0))
  if (
    pairs.length !== Number(state.done) ||
    pairs.length > maxPairs ||
    pairs.some((n) => (n >> 3) + (n & 7) > fightsPerPair)
  )
    invalid()
  return {
    ready: { ...config, builds, total, fightsPerPair, shared: true },
    state,
    pairs,
    reused: pairs.length,
  }
}
