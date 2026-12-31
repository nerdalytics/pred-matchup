import assert from 'node:assert/strict'
import test from 'node:test'
import { db as source } from '../qa/fight-fixture.js'
import { evolutionResults, readEvolutionResults, searchJobs, rankingGoals, tankPartner } from '../evolution.js'
import { buildPool, poolMode } from '../tournament-pool.js'
import { createRun } from '../tournament-run.js'

const ids = ['terra', 'kira', 'gideon', 'gadget', 'murdock']
const db = { ...source, heroes: new Map(ids.map((id) => [id, source.heroes.get(id)])) }
const groups = [...buildPool(db, 'profiles')]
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
  const labels = rankingGoals.filter((g) => g !== 'opponent')
  assert.equal(labels.length, 9)
  const perGoal = (groups[0].length + 24) * 4
  assert.equal(engine.total, 2 * labels.length * (perGoal + 12) + perGoal + 27)
  assert.equal(engine.fights, 2 * engine.total + 8 * (perGoal + 12))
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
    assert.equal(final.length, 12)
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
    assert.ok(rows.every((r) => r.goal === goal && r.opponents.length === 4))
    const file = evolutionResults(config, engine, state)
    assert.equal(file.complete, false)
    assert.deepEqual(readEvolutionResults(db, file, 'test').rows, state.rows)
  }
  while (state.done < engine.total) step(engine, state)
  const finished = readEvolutionResults(db, evolutionResults(config, engine, state), 'test')
  assert.ok(finished.complete)
  assert.equal(finished.rows.length, 30)
  assert.equal(finished.rows.at(-1).counters.flatMap((c) => c.goals).length, 9)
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
      f.rows[0].player.crest = 'rift-walkers'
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
  assert.equal(jobs.length, ids.length * rankingGoals.length - 1)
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

test('unfiltered searches cover both directions and reuse public winners for the entire field', () => {
  const all = { ...settings, hero: 'all', opponent: '' }
  const jobs = searchJobs(db, all)
  const pairs = jobs.filter((j) => j.goal === 'opponent')
  assert.equal(jobs.length, 9 * ids.length + ids.length * (ids.length - 1))
  assert.equal(pairs.length, 20)
  for (const id of ids) {
    const asSubject = pairs.filter((j) => j.hero === id)
    assert.deepEqual(
      asSubject.map((j) => j.panel[0]),
      ids.filter((h) => h !== id),
    )
    const asTarget = pairs.filter((j) => j.panel[0] === id)
    for (const job of asTarget) {
      assert.equal(job.sources, asTarget[0].sources)
      assert.ok(job.sources.every((s) => s.bucket === 'rows' && s.hero === id))
    }
  }
  assert.equal(new Set(pairs.map((j) => j.seed)).size, pairs.length)
  const allTargets = searchJobs(db, { ...settings, goal: 'opponent', opponent: '' })
  assert.equal(allTargets.length, 9 * 4 + 4)
  assert.equal(allTargets.filter((j) => j.bucket === 'rows').length, 4)
  const filtered = searchJobs(db, { ...settings, goal: 'opponent' })
  assert.equal(filtered.length, 10)
  assert.equal(
    filtered.at(-1).seed,
    allTargets.find((j) => j.goal === 'opponent' && j.panel[0] === 'kira').seed,
  )
  assert.ok(ids.every((id) => poolMode('evolution', id, { ...settings, goal: 'opponent' }) === 'profiles'))
  const offRole = searchJobs(db, { ...all, role: 'Offlane', opponent: 'kira' })
  assert.ok(
    offRole
      .filter((j) => j.goal === 'opponent')
      .every((j) => j.role === 'Offlane' && j.sources.every((s) => s.role === 'Carry')),
  )
})

// Make one baseline win in seven rankings (including a tie), and a
// challenger win the other two. Training scores intentionally disagree.
function trainOpponents(engine, s) {
  while (s.index < engine.rankingCount) {
    while (s.generation <= settings.generations) step(engine, s)
    const tasks = engine.tasks(s, 256)
    const outcome = s.index % 9 < 2 ? [0.1, 0.2, 0.9] : [0.8, 0.8, 0.4]
    engine.batch(
      s,
      tasks.length,
      null,
      tasks.map((_, i) => outcome[Math.floor(i / (tasks.length / 3))]),
    )
  }
}

test('counter training and fresh validation use the complete winning loadouts, including after resume', () => {
  const cfg = { ...config, settings: { ...settings, goal: 'opponent' } }
  const engine = createRun(db, cfg)
  const state = engine.start()
  trainOpponents(engine, state)
  assert.equal(state.rows.length, 0)
  assert.throws(() => evolutionResults(cfg, engine, state), /Finish/)
  const winners = [
    ...new Map(
      [2, 5, 6].map((i) => {
        const p = state.discoveries[i].player
        return [JSON.stringify(p), p]
      }),
    ).values(),
  ]
  assert.ok(winners.length >= 2)
  const seeds = new Set()
  while (state.generation <= settings.generations) {
    const work = step(engine, state)
    for (const [i, [p, id, goal, seed, enemy]] of work.entries()) {
      assert.equal(p.hero, 'terra')
      assert.equal(goal, 'opponent')
      assert.equal(id, 'kira')
      assert.deepEqual(enemy, winners[((state.generation - 2) * 4 + (i % 4)) % winners.length])
      seeds.add(seed)
    }
  }
  const tests = engine.tasks(state, 64)
  assert.equal(tests.length, 27)
  for (const [i, task] of tests.entries()) {
    assert.deepEqual(task[4], winners[(i % 9) % winners.length])
    assert.ok(!seeds.has(task[3]))
    assert.deepEqual(task.slice(1), tests[i % 9].slice(1))
  }
  const scores = tests.map((t) => (JSON.stringify(t[4]) === JSON.stringify(winners[0]) ? 1 : 0))
  engine.batch(state, 5, null, scores.slice(0, 5))
  const copy = JSON.parse(JSON.stringify(state))
  const resumed = createRun(db, cfg)
  resumed.validate(copy)
  assert.deepEqual(resumed.tasks(copy, 27), tests.slice(5))
  resumed.batch(copy, 27, null, scores.slice(5))
  const file = evolutionResults(cfg, resumed, copy)
  const result = readEvolutionResults(db, file, 'test')
  assert.equal(result.rows.length, 3)
  for (const row of result.rows) {
    assert.equal(row.score, 1 / winners.length)
    assert.deepEqual(
      row.counters.map((c) => c.player),
      winners,
    )
    assert.equal(row.counters.flatMap((c) => c.goals).length, 9)
    assert.equal(row.counters[0].score, 1)
  }
  for (const corrupt of [
    (f) => {
      f.discoveries.pop()
    },
    (f) => {
      f.rows[0].counterScores[0] = -1
    },
    (f) => {
      f.rows[0].counterScores.pop()
    },
    (f) => {
      f.rows[0].opponents[0][0] = 'murdock'
    },
    (f) => {
      f.rows[0].opponents[0][1] = 1
    },
    (f) => {
      f.discoveries[0].player.hero = 'terra'
    },
    (f) => {
      f.settings.opponent = 'murdock'
    },
  ]) {
    const changed = structuredClone(file)
    corrupt(changed)
    assert.throws(() => readEvolutionResults(db, changed, 'test'), /Invalid/)
  }
})

test('an optional opponent filter reproduces the same counter search as an all-opponent run', () => {
  const run = (opponent) => {
    const cfg = { ...config, settings: { ...settings, goal: 'opponent', opponent } }
    const engine = createRun(db, cfg)
    const state = engine.start()
    while (state.done < engine.total) {
      step(engine, state)
      if (!opponent && state.rows.length === 3 && state.generation === 1 && !state.scores.length) {
        const report = readEvolutionResults(db, evolutionResults(cfg, engine, state), 'test')
        assert.equal(report.complete, false)
        assert.equal(report.rows.length, 3)
      }
    }
    const result = readEvolutionResults(db, evolutionResults(cfg, engine, state), 'test')
    assert.equal(result.rows.length, opponent ? 3 : 12)
    return result.rows.filter((r) => r.opponents[0][0] === 'gadget')
  }
  assert.deepEqual(run(''), run('gadget'))
})
