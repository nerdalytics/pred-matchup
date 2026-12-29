import assert from 'node:assert/strict'
import test from 'node:test'
import { evolutionFights } from '../evolution-fights.js'
import { fightSettings } from '../match.js'
import { db } from '../qa/fight-fixture.js'
import { fightPool } from '../scripts/fight-pool.mjs'
import { createRun } from '../tournament-run.js'
import { fullSpace } from '../tournament-space.js'

const heroes = ['gadget', 'kira', 'grux']
const fight = fightSettings({ seconds: 5, minute: 30, peak: true })
const groups = heroes.map((hero) => {
  const space = fullSpace(db, hero)
  return [space.at(0n), { ...space.at(1n), name: 'Tank' }]
})

test('parallel scheduling reuses published pairs and commits exactly the inline results across boundaries', async (t) => {
  const pool = fightPool(db, 2)
  t.after(() => pool.close())
  const report = {
    seconds: fight.seconds,
    balance: 'test',
    indexOf: (p) => p.hero,
    lookup: (a, b) => ([a, b].includes('gadget') ? { wins: 1, draws: 4 } : null),
  }
  for (const mode of ['profiles', 'all']) {
    const config = { mode, groups, fight, balance: report.balance }
    await pool.configure(config)
    const engine = createRun(db, config, report)
    const state = engine.start()
    const reference = engine.start()
    let reused = 0
    for (const size of [2, 7, 3]) {
      const before = structuredClone(state)
      const tasks = engine.tasks(state, size)
      const scores = await pool.score(tasks)
      assert.deepEqual(state, before)
      assert.throws(() => engine.batch(state, size, null, [...scores, {}]), /number of duel scores/)
      assert.deepEqual(state, before)
      const inline = []
      const parallel = []
      engine.batch(reference, size, (...pair) => inline.push(pair))
      engine.batch(state, size, (...pair) => parallel.push(pair), scores)
      assert.deepEqual(
        tasks,
        inline.filter((p) => !p[3]).map(([a, b]) => [a, b]),
      )
      assert.deepEqual(parallel, inline)
      assert.deepEqual(state, reference)
      reused += inline.length - tasks.length
    }
    assert.equal(reused, 8)
  }
})

test('worker preparation honors role and cancellation, and seeded evolution keeps task order', async (t) => {
  const pool = fightPool(db, 2)
  t.after(() => pool.close())
  assert.deepEqual(await pool.prepare('fit', heroes, undefined, AbortSignal.abort()), [])
  const prepared = await pool.prepare('fit', heroes, 'Support')
  assert.deepEqual(
    prepared.map(([{ player }]) => player.hero),
    heroes,
  )
  assert.ok(prepared.every(([{ player }]) => player.role === 'Support'))
  await pool.configure({ mode: 'evolution', groups, fight })
  const score = evolutionFights(db, groups, fight.seconds)
  const tasks = [
    'support',
    'tank',
    'anti-tank',
    'scaling',
    'comeback',
    'burst',
    'sustain',
    'overall',
    'support',
  ].map((goal, i) => [prepared[0][0].player, heroes[1 + (i % 2)], goal, 100 + i])
  assert.deepEqual(
    await pool.score(tasks),
    tasks.map((task) => score(...task)),
  )
  assert.deepEqual(await pool.score([]), [])
})

test('a failed worker rejects the batch and does not leave a pending request', async (t) => {
  assert.throws(() => fightPool(db, 0), RangeError)
  const pool = fightPool(db, 1)
  t.after(() => pool.close())
  await assert.rejects(pool.configure({ mode: 'invalid', groups, fight }), /Unknown build pool/)
  await assert.rejects(pool.score([[0, 1]]), /Unknown build pool/)
})
