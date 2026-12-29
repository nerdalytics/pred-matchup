import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fightSettings } from '../match.js'
import { db as source } from '../qa/fight-fixture.js'
import { mergeRounds, runRounds } from '../scripts/shared-rounds.mjs'
import { rulesVersion } from '../scripts/tournament-version.mjs'
import { sharedRounds, sharedSeconds } from '../tournament-checkpoint.js'
import { buildPool } from '../tournament-pool.js'
import { makeResults, maxBytes, readResults } from '../tournament-results.js'
import { createRun } from '../tournament-run.js'
import { balanceKey } from '../tournament-store.js'

const ids = ['steel', 'kira']
const db = { ...source, heroes: new Map(ids.map((id) => [id, source.heroes.get(id)])) }
const groups = [...buildPool(db, 'profiles')]

function paths(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pred-rounds-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const parts = join(dir, 'parts')
  const out = join(dir, 'merged.json')
  return { parts, out, merge: () => mergeRounds(parts, out, db, groups) }
}

test('parallel parts match serial Every build and leave the next round unscored', async (t) => {
  const { parts, out, merge } = paths(t)
  await runRounds(1, 2, parts, db)
  await runRounds(0, 2, parts, db)
  await merge()
  const balance = await balanceKey(db, rulesVersion(new URL('../', import.meta.url).pathname))
  const fight = fightSettings({ seconds: sharedSeconds, minute: 30, peak: true })
  const config = { mode: 'all', groups, balance, fight }
  const engine = createRun(db, config)
  const pairs = []
  const count = Number(engine.through(BigInt(sharedRounds)))
  const state = engine.batch(engine.start(), count, (i, j, { wins, draws }) =>
    pairs.push([i, j, wins, draws]),
  )
  const expected = makeResults(config, engine, state, pairs)
  assert.equal(readFileSync(out, 'utf8'), JSON.stringify(expected))
  const cached = createRun(db, config, readResults(db, expected, balance))
  assert.deepEqual(cached.tasks(cached.start(), count + 1), engine.tasks(state, 1))
})

test('incomplete or damaged shared rounds never become a resumable export', async (t) => {
  const { parts, out, merge } = paths(t)
  let scored = 0
  const workers = () => ({
    prepare: () => groups,
    configure: () => {},
    score(tasks) {
      scored += tasks.length
      return tasks.map(() => ({ wins: 3, draws: 1 }))
    },
    close: () => {},
  })
  for (const [part, count] of [
    [-1, 2],
    [1, 1],
    [0, 0],
    [1, 3],
    [0.5, 1],
  ])
    await assert.rejects(runRounds(part, count, parts, db, workers), /Invalid tournament/)
  await runRounds(0, 2, parts, db, workers)
  await assert.rejects(merge(), /mismatched/)
  await runRounds(1, 2, parts, db, workers)
  assert.equal(scored, sharedRounds ** 2)
  const path = join(parts, 'rounds-0.json')
  const original = JSON.parse(readFileSync(path))
  rmSync(path)
  await assert.rejects(merge(), /consecutive/)
  for (const change of [
    (part) => {
      part.key = 'other balance'
    },
    (part) => {
      part.index = 1
    },
    (part) => {
      part.pairs.pop()
    },
    (part) => {
      part.pairs.reverse()
    },
    (part) => {
      part.pairs[1][2] = 7
    },
    (part) => {
      part.pairs[0].push(4)
    },
  ]) {
    const part = structuredClone(original)
    change(part)
    writeFileSync(path, JSON.stringify(part))
    await assert.rejects(merge(), /mismatched|Unexpected|Invalid/)
  }
  truncateSync(path, maxBytes + 1)
  await assert.rejects(merge(), /size limit/)
  assert.equal(existsSync(out), false)
})
