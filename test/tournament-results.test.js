import assert from 'node:assert/strict'
import { test } from 'node:test'
import { db as source } from '../qa/fight-fixture.js'
import { fightSettings } from '../match.js'
import { buildPool } from '../tournament-pool.js'
import { createRun } from '../tournament-run.js'
import { makeResults, readResults } from '../tournament-results.js'
import { balanceKey } from '../tournament-store.js'
import { rulesVersion } from '../scripts/tournament-version.mjs'

const db = { ...source, heroes: new Map(['kira', 'grux', 'gadget'].map((id) => [id, source.heroes.get(id)])) }
const balance = await balanceKey(db)
const groups = [...buildPool(db, 'fit')]
const config = { mode: 'fit', groups, balance, fight: fightSettings({ seconds: 5, minute: 30, peak: true }) }

function play(options = config, report, count = 3) {
  const run = createRun(db, options, report)
  const pairs = []
  let hits = 0
  const state = run.batch(run.start(), count, (i, j, { wins, draws }, cached) => {
    if (cached) hits++
    pairs.push([i, j, wins, draws])
  })
  const file = makeResults(options, run, state, pairs)
  return { run, state, hits, file: JSON.parse(JSON.stringify(file)) }
}

test('the CLI and browser compute the same balance fingerprint for identical source trees', async () => {
  assert.equal(await balanceKey(db, rulesVersion(new URL('../', import.meta.url).pathname)), balance)
})

test('portable tables reconstruct rankings, support either side of a query and skip repeated duels', () => {
  const { run, state, file } = play()
  const report = readResults(db, file, balance)
  assert.equal(report.complete, true)
  const standings = run.standings(state)
  for (const { index, points, opponents, played, wins, draws } of report.rows)
    assert.deepEqual({ index, points, opponents, played, wins, draws }, standings[index])
  for (const [i, j, wins, draws] of file.pairs) {
    assert.deepEqual(report.lookup(i, j), { wins, draws })
    assert.deepEqual(report.lookup(j, i), { wins: 6 - wins - draws, draws })
  }
  assert.equal(report.lookup(-1, 0), null)
  assert.equal(report.lookup(1, 1), null)
  const replay = play(config, report)
  assert.equal(replay.hits, 3)
  assert.deepEqual(replay.file, file)
  const streamed = play({ ...config, mode: 'all' }, report)
  assert.equal(streamed.hits, 3)
  assert.equal(streamed.file.complete, false)
  assert.deepEqual(
    readResults(db, streamed.file, balance).rows.map((r) => r.points),
    standings.map((r) => r.points),
  )
})

test('partial files fill only covered matches, different settings or builds run normally', () => {
  const { file } = play(config, null, 1)
  const report = readResults(db, file, balance)
  assert.equal(report.complete, false)
  assert.equal(report.rows.length, 2)
  assert.equal(report.lookup(0, 2), null)
  assert.equal(play(config, report).hits, 1)
  assert.equal(play({ ...config, balance: 'later' }, report).hits, 0)
  assert.equal(play({ ...config, fight: { ...config.fight, seconds: 6 } }, report).hits, 0)
  const changed = structuredClone(config)
  changed.groups[0][0].player.role = 'Support'
  assert.equal(play(changed, report).hits, 0)
})

test('stale or malformed imports cannot supply scores or replace a missing opponent', () => {
  const { file } = play()
  assert.throws(() => readResults(db, file, 'other'), /Balance/)
  for (const edit of [
    (f) => {
      f.pairs.pop()
    },
    (f) => {
      f.builds[0][2][0] = 'obelisk'
    },
    (f) => {
      f.builds[0][3] = 'pygmy-dust'
    },
    (f) => {
      f.builds[0][4] = 'unknown'
    },
    (f) => {
      f.pairs[1] = [1, 0, 1, 1]
    },
    (f) => {
      f.pairs[1] = [2, 2, 1, 1]
    },
    (f) => {
      f.pairs[1] = [0, 2, 1, 6]
    },
    (f) => {
      f.pairs[1] = [0, 2, 1.5, 0]
    },
    (f) => {
      f.pairs[1] = [0, 8, 2, 1]
    },
    (f) => {
      f.seconds = 0
    },
    (f) => {
      f.version = 2
    },
    (f) => {
      f.mode = 'all'
    },
  ]) {
    const changed = structuredClone(file)
    edit(changed)
    assert.throws(() => readResults(db, changed, balance), /Invalid/)
  }
})

test('reuse recognizes both seats and ordinary item permutations but distinguishes stacking and draft changes', () => {
  const match = structuredClone(config)
  const p = match.groups[0][0].player
  p.items = ['malady', 'absolution', 'ashbringer', 'basilisk', 'citadel', 'caustica']
  const { file } = play(match)
  const report = readResults(db, file, balance)
  const flipped = structuredClone(match)
  flipped.groups.reverse()
  const original = flipped.groups[2][0].player
  original.items = ['malady', ...p.items.slice(1).reverse()]
  const replay = play(flipped, report)
  assert.equal(replay.hits, 3)
  for (const [i, j, w, d] of replay.file.pairs)
    assert.deepEqual(report.lookup(2 - i, 2 - j), { wins: w, draws: d })
  const other = structuredClone(original)
  other.items = [...p.items.slice(1), 'malady']
  assert.equal(report.indexOf(other), -1)
  for (const key of ['role', 'crest', 'augment', 'eternal', 'minors', 'hero'])
    assert.equal(report.indexOf({ ...original, [key]: null }), -1)
  original.items = other.items
  assert.equal(play(flipped, report).hits, 1)
  assert.equal(play({ ...match, fight: { ...match.fight, terrain: 'jungle' } }, report).hits, 0)
})
