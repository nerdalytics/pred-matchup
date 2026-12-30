import { fightSettings } from './match-rules.js'
import { createRun } from './tournament-run.js'
import { maxPairs, PackedPairs } from './tournament-results.js'
import { checkScores, decodeScores } from './tournament-ranges.js'

export const sharedRounds = 40
export const sharedSeconds = 20

// Locally started runs can have legacy rows before the first packed chunk.
// A shared run can have both a packed prefix and a packed local continuation.
export function unpackPairs(engine, chunks, lazy = false) {
  if (!engine.schedule) {
    const packed = chunks[0]
    if (!(packed instanceof Uint8Array)) return chunks
    const pairs = engine.tasks(engine.start(), packed.length)
    for (const [k, score] of checkScores(packed).entries()) pairs[k].push(score >> 3, score & 7)
    return pairs.concat(chunks.slice(1))
  }
  if (!lazy && !chunks.some((chunk) => chunk instanceof Uint8Array)) return chunks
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
    groups.length !== db.heroes.size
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
  if (state.done > maxPairs) invalid()
  const pairs = decodeScores(scores, Number(state.done))
  return {
    ready: { ...config, builds, total, fightsPerPair, shared: true },
    state,
    pairs,
    reused: pairs.length,
  }
}
