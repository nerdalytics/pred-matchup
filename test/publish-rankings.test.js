import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { readEvolutionResults } from '../evolution.js'
import { db as source } from '../qa/fight-fixture.js'
import { tournament } from '../qa/ranking-fixture.js'
import { releaseKey, stageRankings } from '../scripts/publish-rankings.mjs'
import { balanceKey } from '../tournament-store.js'

const ids = ['terra', 'kira', 'steel']
const db = { ...source, heroes: new Map(ids.map((id) => [id, source.heroes.get(id)])) }
const settings = { hero: 'all', role: 'auto', goal: 'all', opponent: '', generations: 3, seconds: 20 }
const balance = await balanceKey(db, 'rules')

const result = tournament(db, balance)

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pred-publish-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const input = join(dir, 'input.json')
  const stage = (file) => {
    writeFileSync(input, JSON.stringify(file))
    return stageRankings(input, dir, db, 'rules')
  }
  return { dir, stage, manifest: join(dir, 'data', 'rankings.json') }
}

test('releases follow balance and simulation changes but ignore daily Ranked form', async () => {
  const key = await releaseKey(db, 'rules')
  assert.match(key, /^tournament-v1-[a-f0-9]{64}$/)
  assert.equal(await releaseKey({ ...db, form: { changed: true } }, 'rules'), key)
  assert.notEqual(await releaseKey(db, 'other rules'), key)
  assert.notEqual(await releaseKey({ ...db, heroStats: {} }, 'rules'), key)
})

test('each ranking and Counter file independently reproduces its results, including the opponent builds', async (t) => {
  const { dir, stage, manifest } = setup(t)
  const { rows } = readEvolutionResults(db, result, balance)
  const published = await stage(result)
  assert.deepEqual(JSON.parse(readFileSync(manifest)), published)
  assert.deepEqual(published.settings, settings)
  assert.equal(published.balance, balance)
  assert.equal(published.version, 1)
  assert.match(published.revision, /^[a-f0-9]{64}$/)
  const folder = join(dir, 'data', 'tournaments', published.revision)
  assert.equal(Object.keys(published.files).length, 9 + ids.length)
  const zip = join(folder, 'rankings.zip')
  const archive = readFileSync(zip)
  const extracted = join(dir, 'unpacked')
  execFileSync('python3', ['-m', 'zipfile', '-e', zip, extracted])
  let count = 0
  for (const [name, hash] of Object.entries(published.files)) {
    const bytes = readFileSync(join(folder, name))
    assert.deepEqual(readFileSync(join(extracted, name)), bytes)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), hash)
    const report = readEvolutionResults(db, JSON.parse(bytes), balance)
    const { opponent, goal } = report.settings
    assert.equal(name, opponent ? `counter/${opponent}.json` : `rankings/${goal}.json`)
    assert.ok(report.complete)
    assert.deepEqual(
      report.rows,
      rows.filter((r) => r.goal === goal && (!opponent || r.opponents[0][0] === opponent)),
    )
    count += report.rows.length
  }
  assert.equal(count, rows.length)
  assert.deepEqual(await stage(result), published)
  assert.deepEqual(readFileSync(zip), archive)
  const changed = structuredClone(result)
  changed.rows[0].training = 1
  assert.notEqual((await stage(changed)).revision, published.revision)
})

test('refuse incompatible, incomplete or tampered exports before writing a manifest', async (t) => {
  const { stage, manifest } = setup(t)
  await assert.rejects(stage({ ...result, balance: 'old rules' }), /out of date/)
  await assert.rejects(stage({ ...result, complete: false }), /complete tournament/)
  await assert.rejects(
    stage({ ...result, settings: { ...settings, generations: 4 } }),
    /publication settings/,
  )
  await assert.rejects(stage({ ...result, rows: result.rows.slice(3) }), /Invalid/)
  const corrupt = structuredClone(result)
  corrupt.rows[0].score = 999
  await assert.rejects(stage(corrupt), /validated results/)
  assert.equal(existsSync(manifest), false)
})
