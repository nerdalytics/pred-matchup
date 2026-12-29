import { fightSettings } from './match.js'
import { createRun } from './tournament-run.js'
import { maxPairs } from './tournament-results.js'

export const sharedRounds = 9
export const sharedSeconds = 20

// One byte per scheduled pairing. Build indices are implicit. Only an export
// or a head-to-head query needs to expand the published prefix into records.
export function unpackPairs(engine, chunks) {
  const packed = chunks[0]
  if (!(packed instanceof Uint8Array)) return chunks
  const pairs = engine.tasks(engine.start(), packed.length)
  for (const [k, score] of packed.entries()) pairs[k].push(score >> 3, score & 7)
  return pairs.concat(chunks.slice(1))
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
      group.length > (mode === 'fit' ? 1 : sharedRounds) ||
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
      ? { rows, depth: BigInt(sharedRounds), done: engine.through(BigInt(sharedRounds)) }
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
