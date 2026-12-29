import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { db as source } from '../qa/fight-fixture.js'
import { tournament } from '../qa/ranking-fixture.js'
import { mergePartitions, runPartition } from '../scripts/partition-tournament.mjs'
import { buildPool } from '../tournament-pool.js'
import { balanceKey } from '../tournament-store.js'

// Roster order deliberately differs from the directory listing.
const ids = ['terra', 'kira', 'steel']
const db = { ...source, heroes: new Map(ids.map((id) => [id, source.heroes.get(id)])) }
const groups = [...buildPool(db, 'profiles')]

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pred-parts-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const parts = join(dir, 'parts')
  const out = join(dir, 'merged.json')
  let prepared = 0,
    closed = 0,
    evaluations = 0
  // Use the fixture's deterministic scores, with the production schedule,
  // mutation, selection and Counter panels intact.
  const workers = () => ({
    prepare(mode, roster) {
      assert.equal(mode, 'profiles')
      assert.deepEqual(roster, ids)
      prepared++
      return groups
    },
    configure(config) {
      assert.equal(config.mode, 'evolution')
      assert.equal(config.fight.seconds, 20)
    },
    score(tasks) {
      evaluations += tasks.length
      return tasks.map(([, , , seed], i) => ((seed + i) % 97) / 100)
    },
    close() {
      closed++
    },
  })
  return {
    run: (index, count) => runPartition(index, count, parts, db, workers),
    merge: () => mergePartitions(parts, out, db),
    stats: () => ({ prepared, closed, evaluations }),
    parts,
    out,
  }
}

test('opponent partitions finish in any order and reproduce the complete export byte for byte', async (t) => {
  const { run, merge, parts, out, stats } = setup(t)
  await run(1, 2)
  assert.deepEqual(readdirSync(parts), ['kira.json'])
  await run(0, 2)
  assert.deepEqual(readdirSync(parts).sort(), ['kira.json', 'steel.json', 'terra.json'])
  const training = groups.reduce((sum, group) => sum + (group.length + 24) * 4, 0)
  const rivals = ids.length - 1
  const trials = ids.length * 3 * (9 * rivals + rivals * 9)
  assert.deepEqual(stats(), { prepared: 2, closed: 2, evaluations: training * (9 + rivals) + trials })
  await merge()
  const serial = tournament(db, await balanceKey(db))
  assert.ok(readFileSync(out).equals(Buffer.from(JSON.stringify(serial))))
  await assert.rejects(merge(), /EEXIST/)
})

test('incomplete, stale, mislabeled and damaged parts cannot publish a result', async (t) => {
  const { run, merge, parts, out } = setup(t)
  await run(0, 2)
  await assert.rejects(merge(), /one result/)
  await run(1, 2)
  const path = join(parts, 'kira.json')
  const original = readFileSync(path)
  const file = JSON.parse(original)
  const extra = join(parts, 'duplicate.json')
  writeFileSync(extra, original)
  await assert.rejects(merge(), /one result/)
  rmSync(extra)
  writeFileSync(path, readFileSync(join(parts, 'terra.json')))
  await assert.rejects(merge(), /mismatched/)
  for (const bad of [{ complete: false }, { settings: { ...file.settings, generations: 2 } }]) {
    writeFileSync(path, JSON.stringify({ ...file, ...bad }))
    await assert.rejects(merge(), /mismatched/)
  }
  writeFileSync(path, JSON.stringify({ ...file, balance: 'earlier' }))
  await assert.rejects(merge(), /out of date/)
  writeFileSync(path, JSON.stringify({ ...file, rows: file.rows.slice(3) }))
  await assert.rejects(merge(), /Invalid/)
  file.discoveries[0].score = 999
  writeFileSync(path, JSON.stringify(file))
  await assert.rejects(merge(), /validated results/)
  assert.equal(existsSync(out), false)
})

test('invalid partition requests fail before starting workers', async (t) => {
  const { run, parts } = setup(t)
  for (const [index, count] of [
    [-1, 2],
    [0, 0],
    [1, 1],
    [0.2, 2],
    [0, 1.5],
    [1, 4],
  ])
    await assert.rejects(run(index, count), /partition index/)
  await assert.rejects(
    runPartition(0, 1, parts, { ...db, heroes: new Map([['../bad', {}]]) }),
    /Invalid hero/,
  )
  assert.equal(existsSync(parts), false)
})
