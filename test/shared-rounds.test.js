import assert from 'node:assert/strict'
import { hash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fightSettings } from '../match.js'
import { db as source } from '../qa/fight-fixture.js'
import { fightPool } from '../scripts/fight-pool.mjs'
import { mergeRounds, prepareRounds, runRounds } from '../scripts/shared-rounds.mjs'
import { rulesVersion } from '../scripts/tournament-version.mjs'
import { adaptiveRun } from '../tournament-adaptive.js'
import { sharedRounds, sharedSeconds } from '../tournament-checkpoint.js'
import { buildPool } from '../tournament-pool.js'
import { makeResults, maxBytes, readResults } from '../tournament-results.js'
import { createRun } from '../tournament-run.js'
import { balanceKey } from '../tournament-store.js'

const ids = ['steel', 'kira']
const db = { ...source, heroes: new Map(ids.map((id) => [id, source.heroes.get(id)])) }
const groups = [...buildPool(db, 'profiles')]

// Exercise both new builds in a real duel each round. Give cross-round
// pairings repeatable scores that depend on the order of the two seats.
function fixtureScore(i, j) {
  const first = Math.floor(i / ids.length)
  const second = Math.floor(j / ids.length)
  if (first === second || Math.max(first, second) >= sharedRounds) return undefined
  const seed = (5 * i + 3 * j) % 97
  return { wins: seed % 6, draws: seed % 2 }
}

function sampledPool(db, count) {
  const pool = fightPool(db, count)
  return {
    ...pool,
    prepare(mode, roster) {
      assert.equal(mode, 'profiles')
      assert.deepEqual(roster, ids)
      return groups
    },
    async score(tasks) {
      const fixtures = tasks.map(([i, j]) => fixtureScore(i, j))
      const real = await pool.score(tasks.filter((_, index) => !fixtures[index]))
      let next = 0
      return fixtures.map((score) => score ?? real[next++])
    },
  }
}

function paths(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pred-rounds-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const parts = join(dir, 'parts')
  const out = join(dir, 'merged.json')
  const first = `${out}.opening`
  return { parts, out, first, merge: () => mergeRounds(parts, out, db, 20, first) }
}

test('parallel parts match serial Every build and leave the next round unscored', async (t) => {
  const { parts, out, first } = paths(t)
  const full = process.env.FULL_DUEL_PARITY === '1'
  const workers = full ? fightPool : sampledPool
  let previous = first
  await prepareRounds(previous, db, workers)
  for (const stage of [20, 30, sharedRounds]) {
    const dir = parts + stage
    const target = stage === sharedRounds ? out : out + stage
    for (const index of [1, 0]) await runRounds(index, 2, dir, db, workers, stage, previous)
    await mergeRounds(dir, target, db, stage, previous)
    previous = target
  }
  const balance = await balanceKey(db, rulesVersion(new URL('../', import.meta.url).pathname))
  const fight = fightSettings({ seconds: sharedSeconds, minute: 30, peak: true })
  const config = { mode: 'all', groups, balance, fight }
  const engine = full ? createRun(db, config) : adaptiveRun(db, groups, fight, fixtureScore)
  const pairs = []
  const count = Number(engine.through(BigInt(sharedRounds)))
  let simulated = 0
  const state = engine.start()
  for (const stage of [20, 30, sharedRounds]) {
    const through = Number(engine.through(BigInt(stage)))
    engine.batch(state, through - pairs.length, (i, j, { wins, draws }, reused) => {
      if (!reused) simulated++
      pairs.push([i, j, wins, draws])
    })
    if (stage < sharedRounds) {
      const checkpoint = JSON.parse(readFileSync(out + stage))
      assert.deepEqual(checkpoint.parents, state.parents)
      assert.deepEqual(checkpoint.improvements, state.improvements)
      assert.deepEqual(checkpoint.rows, state.rows)
      assert.deepEqual(checkpoint.groups, JSON.parse(JSON.stringify(engine.frozen())))
    }
  }
  assert.equal(pairs.length, sharedRounds ** 2)
  assert.equal(simulated, full ? count : sharedRounds)
  t.diagnostic(
    `Each path simulated ${simulated} of ${count} pairings and reused ${count - simulated} fixture scores.`,
  )
  const expected = makeResults(config, engine, state, pairs)
  assert.equal(readFileSync(out, 'utf8'), JSON.stringify(expected))
  const cached = createRun(db, config, readResults(db, expected, balance))
  const reused = cached.batch(cached.start(), count, null, [])
  assert.deepEqual(reused, state)
  assert.deepEqual(cached.tasks(reused, 1), engine.tasks(state, 1))
  assert.throws(() => cached.tasks(cached.start(), count), /generation/)
  await assert.rejects(runRounds(0, 1, parts, db, undefined, 30, out), /Invalid/)
  await assert.rejects(mergeRounds(parts + 20, out, db, 40), /stage/)
})

test('incomplete or damaged shared rounds never become a resumable export', async (t) => {
  const { parts, out, first, merge } = paths(t)
  let prepared = 0
  let scored = 0
  const workers = () => ({
    prepare() {
      prepared++
      return groups
    },
    configure: () => {},
    score(tasks) {
      scored += tasks.length
      return tasks.map(() => ({ wins: 3, draws: 1 }))
    },
    close: () => {},
  })
  await prepareRounds(first, db, workers)
  for (const [part, count] of [
    [-1, 2],
    [1, 1],
    [0, 0],
    [1, 3],
    [0.5, 1],
  ])
    await assert.rejects(runRounds(part, count, parts, db, workers, 20, first), /Invalid tournament/)
  await runRounds(0, 2, parts, db, workers, 20, first)
  await assert.rejects(merge(), /mismatched/)
  await runRounds(1, 2, parts, db, workers, 20, first)
  assert.equal(scored, 20 ** 2)
  assert.equal(prepared, 1)
  const path = join(parts, 'rounds-0.json')
  const original = JSON.parse(readFileSync(path))
  rmSync(path)
  await assert.rejects(merge(), /consecutive/)
  writeFileSync(path, JSON.stringify({ ...original, scores: original.scores.slice(4) }))
  await assert.rejects(merge(), /digest/)
  for (const change of [
    (part) => {
      part.key = 'other balance'
    },
    (part) => {
      part.index = 1
    },
    (part) => {
      part.end++
    },
    (part) => {
      part.start++
    },
    (part) => {
      const bytes = Buffer.from(part.scores, 'base64')
      bytes[1] = 7
      part.scores = bytes.toString('base64')
    },
    (part) => {
      part.scores = part.scores.slice(4)
    },
  ]) {
    const { digest: _, ...part } = original
    change(part)
    part.digest = hash('sha256', JSON.stringify(part))
    writeFileSync(path, JSON.stringify(part))
    await assert.rejects(merge(), /mismatched|Unexpected|Invalid/)
  }
  truncateSync(path, maxBytes + 1)
  await assert.rejects(merge(), /size limit/)
  assert.equal(existsSync(out), false)
})
