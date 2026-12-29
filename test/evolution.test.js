import assert from 'node:assert/strict'
import test from 'node:test'
import { db as source } from '../qa/fight-fixture.js'
import { evolutionResults, readEvolutionResults, searchJobs, goalLabels, tankPartner } from '../evolution.js'
import { buildPool } from '../tournament-pool.js'
import { createRun } from '../tournament-run.js'

const ids = ['terra', 'kira', 'gideon', 'gadget', 'murdock']
const db = { ...source, heroes: new Map(ids.map((id) => [id, source.heroes.get(id)])) }
const groups = ids.map((id) => buildPool(db, id === 'terra' ? 'profiles' : 'fit', [id]).next().value)
const settings = { hero: 'terra', role: 'auto', goal: 'all', generations: 3, opponent: 'kira', seconds: 5 }
const config = { mode: 'evolution', groups, settings, balance: 'test', fight: { seconds: 5 } }

// Scripted outcomes let us test every selection and validation boundary
// without running a roster tournament as part of CI.
function step(engine, state, chunk = 256) {
  const work = engine.tasks(state, chunk)
  assert.ok(work.length)
  const scores = work.map(([p, , goal, seed]) => ((seed % 47) + p.items[0].length + goal.length) / 100)
  engine.batch(state, chunk, null, scores)
  return work
}

test('all rankings keep separate champions and use fresh, evenly weighted tests, including the baseline', () => {
  const engine = createRun(db, config)
  const state = engine.start()
  const labels = Object.keys(goalLabels)
  assert.equal(labels.length, 10)
  const perGoal = (groups[0].length + 24) * 4
  assert.equal(engine.total, (labels.length - 1) * (perGoal + 12) + perGoal + 24)
  assert.equal(engine.fights, 2 * engine.total + 4 * (perGoal + 12))
  assert.throws(() => evolutionResults(config, engine, state), /Finish/)
  const training = new Set()
  for (const [index, goal] of labels.entries()) {
    for (let i = 1; i <= settings.generations; i++) {
      const tasks = step(engine, state)
      assert.ok(tasks.every(([p, , name]) => p.role === 'Offlane' && name === goal))
      assert.equal(tasks.length, 4 * (i === 1 ? groups[0].length : 12))
      const panel = tasks.slice(0, 4).map((t) => t.slice(1))
      for (let j = 4; j < tasks.length; j++) assert.deepEqual(tasks[j].slice(1), panel[j % 4])
      if (goal === 'tank')
        assert.equal(panel.filter(([id]) => db.heroes.get(id).tags.includes('magical')).length, 2)
      for (const task of tasks) training.add(task[3])
      engine.validate(state)
    }
    const final = step(engine, state)
    assert.ok(final.every((t) => !training.has(t[3])))
    assert.equal(final.length, goal === 'opponent' ? 24 : 12)
    if (goal === 'tank-mixed')
      for (const [p, id] of final) {
        const second = tankPartner(db, p.hero, id)
        assert.ok(![p.hero, id].includes(second))
        assert.notEqual(db.heroes.get(second).tags[0], db.heroes.get(id).tags[0])
      }
    assert.equal(state.rows.length, (index + 1) * 3)
    const rows = state.rows.slice(-3)
    assert.deepEqual(rows[0].player, groups[0][0].player)
    assert.equal(new Set(rows.map((r) => JSON.stringify(r.player))).size, 3)
    assert.ok(rows.every((r) => r.goal === goal && r.opponents.length === (goal === 'opponent' ? 1 : 4)))
    const file = evolutionResults(config, engine, state)
    assert.equal(file.complete, index === labels.length - 1)
    assert.deepEqual(readEvolutionResults(db, file, 'test').rows, state.rows)
  }
  assert.equal(state.done, engine.total)
  assert.deepEqual(engine.tasks(state, 22), [])
})

test('interrupted populations resume across generation boundaries and reject corrupt cursors and scores', () => {
  const cfg = { ...config, settings: { ...settings, goal: 'overall', opponent: '' } }
  const engine = createRun(db, cfg)
  const whole = engine.start()
  while (whole.done < engine.total) step(engine, whole)
  const s = engine.start()
  step(engine, s, 3)
  assert.throws(() => engine.validate({ ...s, done: 2 }), /Invalid/)
  assert.throws(() => engine.validate({ ...s, index: 1 }), /Invalid/)
  assert.throws(() => engine.validate({ ...s, scores: [1, 0, 1.1] }), /Invalid/)
  assert.throws(() => engine.batch(s, 1, null, []), /Invalid/)
  const altered = structuredClone(s)
  altered.population[0].player.conditions.obeliskSouls = 999
  assert.throws(() => engine.validate(altered), /Invalid/)
  altered.population[0] = altered.population[1]
  assert.throws(() => engine.validate(altered), /Invalid/)
  let resumed = s
  while (resumed.done < engine.total) {
    resumed = JSON.parse(JSON.stringify(resumed))
    engine.validate(resumed)
    step(engine, resumed, 7)
  }
  assert.deepEqual(resumed, whole)
  const corrupt = structuredClone(whole)
  corrupt.rows[0].score = 123
  assert.throws(() => evolutionResults(cfg, engine, corrupt), /Invalid/)
  const file = evolutionResults(cfg, engine, whole)
  assert.throws(() => readEvolutionResults(db, file, 'another'), /out of date/)
  for (const edit of [
    (f) => {
      f.complete = false
    },
    (f) => {
      f.rows.pop()
    },
    (f) => {
      f.rows[1] = f.rows[0]
    },
    (f) => {
      f.rows[1].goal = 'support'
    },
    (f) => {
      f.rows[0].training = -1
    },
    (f) => {
      f.rows[1].player.augment = 'bad'
    },
    (f) => {
      f.rows[0].player.items[1] = f.rows[0].player.items[0]
    },
    (f) => {
      f.rows[0].player.role = 'Carry'
    },
    (f) => {
      f.rows[0].opponents[0] = ['terra', 0]
    },
    (f) => {
      f.rows[2].opponents[0][1] = 2
    },
  ]) {
    const changed = structuredClone(file)
    edit(changed)
    assert.throws(() => readEvolutionResults(db, changed, 'test'), /Invalid/)
  }
  const original = file.rows[0].score
  file.rows[0].score = 123
  file.rows[0].player.conditions = { obeliskSouls: 123 }
  const [clean] = readEvolutionResults(db, file, 'test').rows
  assert.equal(clean.score, original)
  assert.deepEqual(clean.player.conditions, {})
})

test('counter jobs skip mirrors without excluding that hero from other rankings', () => {
  const jobs = searchJobs(db, { ...settings, hero: 'all' })
  assert.equal(jobs.length, ids.length * Object.keys(goalLabels).length - 1)
  assert.ok(jobs.every((j) => !j.panel.includes(j.hero)))
  assert.ok(jobs.some((j) => j.hero === settings.opponent && j.goal === 'overall'))
  for (const changes of [
    { hero: 'unknown' },
    { goal: 'unknown' },
    { opponent: 'terra' },
    { role: 'unknown' },
    { goal: 'tank' },
    { seconds: 0 },
  ])
    assert.throws(() => searchJobs(db, { ...settings, ...changes }))
})
