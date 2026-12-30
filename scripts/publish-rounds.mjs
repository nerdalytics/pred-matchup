// Derive all three checkpoints from the same duel records. Never run a
// simulator during staging, including when a release is reused.
import { hash } from 'node:crypto'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { gzipSync } from 'node:zlib'
import { fightSettings } from '../match-rules.js'
import { db as roster } from '../qa/fight-fixture.js'
import { sharedRounds, sharedSeconds, restoreRounds } from '../tournament-checkpoint.js'
import { buildPool } from '../tournament-pool.js'
import { makeResults, maxBytes, PackedPairs, readResults } from '../tournament-results.js'
import { createRun } from '../tournament-run.js'
import { balanceKey } from '../tournament-store.js'
import { originalOpening, originalRelease } from './original-rounds.mjs'
import { rulesVersion } from './tournament-version.mjs'

export function stageRounds(source, site, db, balance) {
  let file = Buffer.isBuffer(source) ? JSON.parse(source) : source
  if (file?.mode !== 'all' || file.seconds !== sharedSeconds || file.complete !== false)
    throw new Error('Expected the shared Every build prefix.')
  let frozen
  if (file.balance !== balance) {
    const key = hash('sha256', Buffer.isBuffer(source) ? source : JSON.stringify(file))
    if (!originalRelease(file, key, sharedRounds, balance))
      throw new Error('Balance or simulation changed. These results are out of date.')
    frozen = originalOpening(db, file)
    file = { ...file, balance }
  }
  const report = readResults(db, file, balance)
  const fight = fightSettings({ seconds: sharedSeconds, minute: 30, peak: true })
  const profiles = frozen ? frozen.map((group) => group.slice(0, 9)) : [...buildPool(db, 'profiles')]
  const dir = join(site, 'data', 'rounds')
  mkdirSync(dir, { recursive: true })
  const files = {}
  for (const mode of ['all', 'profiles', 'fit']) {
    const groups =
      mode === 'fit'
        ? profiles.map(([first]) => [{ ...first, name: 'Hero fit' }])
        : mode === 'all' && frozen
          ? frozen
          : profiles
    const config = { groups, mode, fight, balance }
    const engine = createRun(db, config, report)
    const size = mode === 'all' ? Number(engine.through(BigInt(sharedRounds))) : engine.total
    const scores = Buffer.alloc(size)
    let offset = 0
    // An empty array of new scores makes any miss a hard error.
    const state = engine.batch(
      engine.start(),
      size,
      (i, j, { wins, draws }) => {
        if (
          mode === 'all' &&
          file.version === 1 &&
          (file.pairs[offset][0] !== i || file.pairs[offset][1] !== j)
        )
          throw new Error('Unexpected shared pairing order.')
        scores[offset++] = wins * 8 + draws
      },
      [],
    )
    if (mode === 'all') {
      const pairs = file.version === 1 ? file.pairs : new PackedPairs(engine, [scores])
      if (!isDeepStrictEqual(makeResults(config, engine, state, pairs), file))
        throw new Error('Unexpected shared opening builds.')
    }
    const checkpoint = {
      version: 1,
      mode,
      balance,
      seconds: sharedSeconds,
      rounds: sharedRounds,
      groups: engine.frozen?.() ?? groups,
      parents: state.parents,
      improvements: state.improvements,
      rows: state.rows,
      scores: scores.toString('base64'),
    }
    restoreRounds(db, checkpoint, balance, mode)
    const compressed = gzipSync(JSON.stringify(checkpoint), { level: 9 })
    const digest = hash('sha256', compressed)
    files[mode] = digest
    writeFileSync(join(dir, `${digest}.bin`), compressed)
  }
  const index = { version: 3, balance, seconds: sharedSeconds, rounds: sharedRounds, files }
  writeFileSync(join(site, 'data', 'tournament-results.json'), `${JSON.stringify(index)}\n`)
  return index
}

if (import.meta.main) {
  const [input, site] = process.argv.slice(2)
  if (statSync(input).size > maxBytes) throw new Error('Shared results exceed the export size limit.')
  const balance = await balanceKey(roster, rulesVersion(resolve(import.meta.dirname, '..')))
  const index = stageRounds(readFileSync(input), site, roster, balance)
  console.log('Staged shared tournaments', index)
}
