import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { endgameByte } from '../endgame-scores.js'
import { endgameRange, finishEndgame, prepareEndgame } from '../endgame.js'
import { db as roster } from '../qa/fight-fixture.js'
import { endgamePartitions } from '../scripts/endgame-partitions.mjs'
import { previousScores } from '../scripts/endgame-reuse.mjs'
import { mergeEndgame, planEndgame, scoreEndgame } from '../scripts/endgame-tournament.mjs'
import { rulesVersion } from '../scripts/tournament-version.mjs'
import { balanceKey } from '../tournament-balance.js'
import { roundRange } from '../tournament-ranges.js'

test('fresh fields retain their original job boundaries and absolute pairing offsets', () => {
  for (const [generation, jobs] of [
    [0, 11],
    [1, 8],
  ]) {
    const { start, end } = endgameRange(57, generation)
    const boundaries = Array.from(
      { length: jobs + 1 },
      (_, i) => start + Math.floor(((end - start) * i) / jobs),
    )
    assert.deepEqual(endgamePartitions(start, end), { simulated: end - start, boundaries })
  }
  assert.throws(() => endgamePartitions(0, 256 * 60_000 + 1), /partition count/)
})

test('boundaries include leading and trailing cached scores and split uneven work by at most one', () => {
  const cache = Buffer.alloc(100_000)
  const start = 159_600
  const end = start + cache.length
  assert.deepEqual(endgamePartitions(start, end, cache), { simulated: 0, boundaries: [start, end] })
  cache.fill(255, 5000, 65_001)
  assert.deepEqual(endgamePartitions(start, end, cache), {
    simulated: 60_001,
    boundaries: [start, start + 35_000, end],
  })
  cache[0] = 254
  assert.throws(() => endgamePartitions(start, end, cache), /score/)
  assert.throws(() => endgamePartitions(start, end + 1, cache), /previous balance/)
})

test('previous balance survivors reduce the job count without changing a single merged byte', async (t) => {
  // With 26 heroes the field has 130,000 pairings. A single balance edit
  // leaves 30,000 prior scores clustered at the start of the field.
  const db = { ...roster, heroes: new Map([...roster.heroes].slice(0, 26)) }
  const root = resolve(import.meta.dirname, '..')
  const rules = rulesVersion(root)
  const balance = await balanceKey(db, rules)
  const field = prepareEndgame(db, balance)
  const prior = structuredClone(db)
  prior.heroStats[prior.heroes.keys().next().value].base.health++
  const previous = prepareEndgame(prior, await balanceKey(prior, rules))
  const { end } = endgameRange(db.heroes.size, 0)
  const saved = finishEndgame(prior, previous, Buffer.alloc(end, endgameByte(1, 1, 1)))
  const history = (_, args) => {
    if (args[0] === 'rev-list' || args[0] === 'diff') return ''
    const path = args[1].split(':')[1]
    if (path === 'data/heroes.json') return JSON.stringify([...prior.heroes.values()])
    if (path === 'data/hero-stats.json') return JSON.stringify(prior.heroStats)
    return readFileSync(resolve(root, path))
  }
  field.reuse = await previousScores(db, field, () => saved, history)
  const dir = mkdtempDisposableSync(join(tmpdir(), 'balanced-partitions-'))
  t.after(() => dir.remove())
  const plan = planEndgame(field, dir.path)
  assert.equal(plan.shards, '[0,1]')
  const parts = join(dir.path, 'parts')
  const input = join(dir.path, 'scoring.json')
  const wins = (i, j) => (i + 2 * j) % 7
  for (const index of [1, 0]) {
    let simulated = 0
    await scoreEndgame(db, balance, input, index, parts, () => ({
      configure() {},
      score(tasks) {
        simulated += tasks.length
        return tasks.map(([i, j]) => ({ wins: wins(i, j), draws: 0 }))
      },
      close() {},
    }))
    assert.equal(simulated, 50_000)
  }
  const bytes = Buffer.from(field.reuse, 'base64')
  let at = 0
  for (const [i, j] of roundRange(db.heroes.size, 0, end)) {
    if (bytes[at] === 255) bytes[at] = endgameByte(wins(i, j), 0)
    at++
  }
  const merged = await mergeEndgame(db, balance, dir.path, plan.digest)
  assert.equal(JSON.stringify(merged), JSON.stringify(finishEndgame(db, field, bytes)))
})
