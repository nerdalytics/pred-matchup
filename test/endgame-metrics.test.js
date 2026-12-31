import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { prepareEndgame } from '../endgame.js'
import { db as source } from '../qa/fight-fixture.js'
import { scoreMeter, scoreSummary } from '../scripts/endgame-metrics.mjs'
import { planEndgame, reportMetrics, scoreEndgame } from '../scripts/endgame-tournament.mjs'

const selection = { cores: 4, seconds: 5, cpu: 3, fights: 0 }
const heroes = ['kira', 'grux', 'steel']

test('measure worker CPU by unordered hero matchup and exclude every reused pair', () => {
  const meter = scoreMeter(heroes.length, { key: 'key', index: 0, start: 1300, end: 1350 }, 3)
  for (let i = 0; i < 10; i++) {
    meter.record([0, 4], 20_000)
    meter.record([1, 3], 40_000)
  }
  meter.record([2, 0], 500_000)
  const part = meter.finish()
  assert.equal(part.reused, 29)
  assert.equal(part.fights, 126)
  assert.deepEqual(part.matchups, [
    [1, { count: 20, micros: 600_000 }],
    [2, { count: 1, micros: 500_000 }],
  ])
  const second = {
    ...part,
    index: 1,
    started: 3000,
    seconds: 6,
    cpu: 12,
    cores: 2,
    matchups: [[1, { count: 10, micros: 480_000 }]],
  }
  const first = { ...part, started: 1000, seconds: 4, cpu: 9, cores: 4 }
  const report = scoreSummary(heroes, [first, second], selection)
  assert.match(report, /8.00 s from first start to last finish · 31.50 fights\/s · 2.00 s/)
  assert.match(report, /0.25 runner-minutes and 24.00 CPU seconds/)
  assert.ok(report.includes('75.00% of available CPU time across all threads · 83.33 CPU seconds'))
  assert.ok(report.includes('| 0 | 4 | 126 | 4.00 | 9.00 | 56.25 | 31.50 | 71.43 |'))
  assert.ok(report.includes('| 0 | 3 | 29 | kira vs grux (5.00) |'))
  assert.ok(report.includes('kira vs grux (6.00)'))
  assert.doesNotMatch(report, /steel|Infinity|NaN/)
})

test('an entirely cached partition reports zero work without dividing by zero', () => {
  const meter = scoreMeter(heroes.length, { key: 'key', index: 0, start: 300, end: 1200 }, 3)
  const part = { ...meter.finish(), cpu: 0, seconds: 0, cores: 4 }
  const report = scoreSummary(heroes, [part], selection)
  assert.ok(report.includes('| 0 | 4 | 0 | 0.00 | 0.00 | — | — | — |'))
  assert.ok(report.includes('| 0 | 3 | 900 | — |'))
  assert.doesNotMatch(report, /Infinity|NaN/)
})

test('measuring real workers leaves the entire packed partition and its digest byte-identical', async (t) => {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'pred-metrics-'))
  t.after(() => dir.remove())
  const db = { ...source, heroes: new Map(heroes.slice(0, 2).map((id) => [id, source.heroes.get(id)])) }
  const balance = 'a'.repeat(64)
  const field = prepareEndgame(db, balance)
  const reuse = Buffer.alloc(400)
  for (let i = 0; i < 400; i += 25) reuse[i] = 255
  field.reuse = reuse.toString('base64')
  planEndgame(field, dir.path)
  const input = join(dir.path, 'scoring.json')
  const baseline = join(dir.path, 'baseline')
  const out = join(dir.path, 'blocks', 'block-0')
  await scoreEndgame(db, balance, input, 0, baseline)
  const stats = await scoreEndgame(db, balance, input, 0, out, undefined, true)
  assert.deepEqual(readFileSync(join(out, 'part-0.json')), readFileSync(join(baseline, 'part-0.json')))
  assert.equal(stats.fights, 96)
  assert.equal(stats.reused, 384)
  assert.equal(stats.matchups[0][1].count, 16)
  assert.ok(stats.matchups[0][1].micros > 0)
  assert.ok(stats.seconds > 0 && stats.cpu > 0)
  const file = join(out, 'metrics.json')
  const report = () => reportMetrics(dir.path, field, selection)
  assert.match(report(), /unavailable/)
  writeFileSync(file, JSON.stringify(stats))
  assert.match(report(), /kira vs grux/)
  for (const mismatch of [{ key: 'other' }, { index: 2 }, { reused: 0 }, { reused: 400, fights: 0 }]) {
    writeFileSync(file, JSON.stringify({ ...stats, ...mismatch }))
    assert.match(report(), /unavailable/)
  }
})
