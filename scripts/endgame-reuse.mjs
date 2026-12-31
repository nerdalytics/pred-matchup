// A balance change can leave some duels untouched. Use only scores of the
// previous balance's survivors. Rankings and ancestry belong to the new field.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { seedCount } from '../endgame-candidates.js'
import { endgameRange, validateEndgame } from '../endgame.js'
import { balanceKey } from '../tournament-balance.js'
import { sharedRounds } from '../tournament-depths.js'
import { fightsPerPair } from '../tournament-engine.js'
import { decodeScores, roundOffset, roundRange, scoreByte } from '../tournament-ranges.js'
import { previousCatalog, revisions } from './previous-tournament.mjs'
import { contract, identity } from './tournament-reuse.mjs'

const root = resolve(import.meta.dirname, '..')
const engine = (groups) => ({
  entrant: (i) => groups[i % groups.length][Math.floor(i / groups.length)],
})

function reuse(db, field, source, prior, fight) {
  const heroes = db.heroes.size
  const { start, end } = endgameRange(heroes, field.generation)
  const old = engine(prior.groups)
  const current = engine(field.groups)
  const slots = []
  for (const [h, group] of field.groups.entries()) {
    for (const [rank, entry] of group.entries()) {
      // The same build can have a different rank. Compare every pace's
      // projected profile before accepting even an exact player match.
      const previous = prior.groups[h].findIndex((p) => isDeepStrictEqual(p.player, entry.player))
      if (previous < 0) continue
      const i = rank * heroes + h
      const j = previous * heroes + h
      const key = identity(db, current, i, fight)
      if (key && key === identity(source, old, j, fight)) slots[i] = j
    }
  }
  const saved = decodeScores(prior.scores, endgameRange(heroes, 1).start)
  const bytes = Buffer.alloc(end - start, 255)
  let hits = 0
  let offset = 0
  for (const [i, j] of roundRange(heroes, start, end)) {
    const a = slots[i]
    const b = slots[j]
    if (a !== undefined && b !== undefined) {
      const byte = saved[roundOffset(heroes, Math.max(a, b), Math.min(a, b))]
      const draws = byte & 7
      bytes[offset] = a > b ? byte : scoreByte(fightsPerPair - (byte >> 3) - draws, draws)
      hits++
    }
    offset++
  }
  if (hits) return bytes.toString('base64')
}

export async function previousScores(db, field, load, exec = execFileSync) {
  try {
    // Reuse the audited duel adapter and settings. The legacy round depth
    // selects its contract only. The score range always comes from endgame.
    const { rules, fight, heroes } = contract(db, sharedRounds)
    if (process.versions.node !== readFileSync(resolve(root, '.node-version'), 'utf8').trim()) return
    endgameRange(heroes.length, field.generation)
    if (
      field.balance !== (await balanceKey(db, rules)) ||
      !Array.isArray(field.groups) ||
      field.groups.length !== heroes.length ||
      field.groups.some(
        (group, h) =>
          !Array.isArray(group) ||
          group.length !== seedCount ||
          group.some((entry) => entry?.player?.hero !== heroes[h]),
      )
    )
      return
    const seen = new Set([field.balance])
    for (const revision of revisions(exec)) {
      // previousCatalog checks all rules, the Node pin and worker entry.
      // Also require the same code for configuring and dispatching shards.
      exec(
        'git',
        [
          'diff',
          '--quiet',
          revision,
          'HEAD',
          '--',
          'scripts/endgame-tournament.mjs',
          'scripts/fight-pool.mjs',
          'tournament-scheduler.js',
        ],
        { cwd: root },
      )
      const source = previousCatalog(exec, revision)
      if (!isDeepStrictEqual([...source.heroes.keys()], heroes)) return
      const balance = await balanceKey(source, rules)
      if (seen.has(balance)) continue
      seen.add(balance)
      const prior = load(balance, field.generation)
      if (!prior) continue
      if (prior.generation !== field.generation) return
      validateEndgame(source, balance, prior)
      return reuse(db, field, source, prior, fight)
    }
  } catch (error) {
    const reason =
      error.status === 1 && error.message.startsWith('Command failed: git diff')
        ? 'Scoring rules changed.'
        : error.message
    console.warn(`Scoring endgame without a previous balance cache. ${reason}`)
  }
}
