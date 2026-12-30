import assert from 'node:assert/strict'
import test from 'node:test'
import { fightSettings } from '../match-rules.js'
import { db as source } from '../qa/fight-fixture.js'
import { adaptiveRun } from '../tournament-adaptive.js'
import { buildPool } from '../tournament-pool.js'
import { readResults } from '../tournament-results.js'
import { createRun } from '../tournament-run.js'
import { readStandings, standingsFile } from '../tournament-standings.js'
import { balanceKey, checkpoint, pairLimit } from '../tournament-store.js'
import { previous, stacking, standingsViewKey } from '../tournament-update.js'

const heroes = ['grim-exe', 'twinblast']
const db = { ...source, heroes: new Map(heroes.map((id) => [id, source.heroes.get(id)])) }
const balance = await balanceKey(db)
const fight = fightSettings({ seconds: 20, minute: 30, peak: true })
const config = { mode: 'all', fight, balance, groups: [...buildPool(db, 'profiles')] }
const engine = createRun(db, config)
const state = engine.start()
const advance = (run, cursor, n) => run.batch(cursor, n, undefined, Array(n).fill({ wins: 3, draws: 1 }))
advance(engine, state, 73 ** 2)

test('standings round-trip preserves builds, points, history and the next pairing without a duel log', () => {
  const file = JSON.parse(JSON.stringify(standingsFile(config, engine, state)))
  assert.throws(() => readResults(db, file, balance), /Invalid tournament results/)
  assert.equal(file.state.depth, 73)
  assert.equal(file.pairs, undefined)
  assert.equal(file.scores, undefined)
  const copy = readStandings(db, file, balance)
  assert.deepEqual(copy.state, state)
  assert.deepEqual(copy.engine.standings(copy.state), engine.standings(state))
  for (let i = 0; i < state.rows.length + 2; i++) assert.deepEqual(copy.engine.entrant(i), engine.entrant(i))
  const partial = advance(copy.engine, copy.state, 3)
  assert.deepEqual(partial, advance(engine, structuredClone(state), 3))
  const restored = readStandings(db, standingsFile(copy.ready, copy.engine, partial), balance)
  assert.deepEqual(restored.engine.standings(restored.state), engine.standings(partial))
})

test('a shared round 61 save exported at 73 keeps the original build in every scored slot', () => {
  const previous = 'b11dff693be23b134a29363b17e7db970e25017e65cc9febe22bf6bb2549705f'
  const current = '82cffaffefa443eb3174cd6b921c848e2e0c4297eccc45a50ed240e21ccb1a50'
  // The shared checkpoint contains 60 fixed rounds. The next 13 builds
  // per hero can only be recovered using the old search order.
  const groups = heroes.map((_, hero) =>
    Array.from({ length: 60 }, (_, round) => engine.entrant(round * heroes.length + hero)),
  )
  const old = adaptiveRun(db, groups, fight, undefined, false)
  const original = advance(old, old.start(), 73 ** 2)
  const manifest = { ...config, balance: previous, groups, shared: true, sharedDepth: 61 }
  const file = standingsFile(manifest, old, original)
  assert.equal(file.evolved, 60)
  assert.equal(file.groups[0].length, 60)
  const restored = readStandings(db, file, current)
  const archived = standingsFile(restored.ready, restored.engine, restored.state)
  assert.equal(archived.evolved, 60)
  assert.equal(archived.groups[0].length, 73)
  const copy = readStandings(db, archived, current)
  assert.deepEqual(copy.state, original)
  for (let i = 0; i < original.rows.length; i++) assert.deepEqual(copy.engine.entrant(i), old.entrant(i))
})

test('pre-combat standings can be inspected without re-keying the scores for new fights', () => {
  const combat = 'fc7b651bf16e7c2d3a30934e38389208ab20c9ad23c5306ea01dece27a3edbb7'
  for (const key of [previous, stacking]) {
    const file = standingsFile({ ...config, balance: key }, engine, state)
    assert.throws(() => readStandings(db, file, combat), /different tournament version/)
    const snapshot = readStandings(db, file, standingsViewKey(key, combat))
    assert.equal(snapshot.ready.balance, stacking)
    assert.deepEqual(snapshot.engine.standings(snapshot.state), engine.standings(state))
    const exported = standingsFile(snapshot.ready, snapshot.engine, snapshot.state)
    assert.throws(() => readStandings(db, exported, combat), /different tournament version/)
    assert.equal(standingsViewKey(key, 'unrelated'), 'unrelated')
  }
  assert.equal(standingsViewKey('unrelated', combat), combat)
  assert.equal(standingsViewKey(combat, combat), combat)
})

test('known combat revisions keep earlier standings read-only and refuse unknown rules', async () => {
  const combat = 'fc7b651bf16e7c2d3a30934e38389208ab20c9ad23c5306ea01dece27a3edbb7'
  const field = 'f3839d75101f212bac9d83aa1ca0ccbd69b05a6aa1d867a6d0f52ee5c411f7e2'
  const current = await balanceKey(source)
  for (const revision of [field, current]) {
    for (const key of [previous, stacking, combat, field]) {
      if (key === revision) continue
      const file = standingsFile({ ...config, balance: key }, engine, state)
      assert.throws(() => readStandings(db, file, revision), /different tournament version/)
      const view = readStandings(db, file, standingsViewKey(key, revision))
      assert.equal(view.ready.balance, key === previous ? stacking : key)
      assert.deepEqual(view.state, state)
    }
    assert.equal(standingsViewKey(revision, revision), revision)
    assert.equal(standingsViewKey('unrelated', revision), revision)
    assert.equal(standingsViewKey(revision, combat), combat)
  }
  assert.equal(standingsViewKey(current, field), field)
})

test('only an empty browser can start from standings and later commits never record a discontinuous log', () => {
  const { ready, state: start } = readStandings(db, standingsFile(config, engine, state), balance)
  const change = { expected: null, manifest: ready, progress: { state: start } }
  const saved = checkpoint(null, change)
  assert.equal(pairLimit(saved), 0)
  assert.throws(() => checkpoint(saved, change), /Another tab/)
  const step = {
    expected: saved.revision,
    progress: { state: advance(engine, structuredClone(state), 1) },
  }
  assert.throws(() => checkpoint(saved, { ...step, pairs: [0] }), /cover/)
  assert.equal(pairLimit(checkpoint(saved, step)), 0)
  assert.throws(() => checkpoint(null, { ...change, manifest: config }), /cover/)
})

test('standings reject malformed tallies, invalid orders, duplicates, foreign saves and mismatched versions', () => {
  const original = standingsFile(config, engine, state)
  for (const edit of [
    (f) => f.state.done++,
    (f) => f.state.depth--,
    (f) => f.state.rows[0][0]++,
    (f) => f.state.improvements.pop(),
    (f) => f.state.parents.pop(),
    (f) => f.groups.reverse(),
    (f) => f.groups[0].pop(),
    (f) => (f.groups[0][0] = f.groups[0][1]),
    (f) => (f.groups[0][0][2][0] = 'missing'),
    (f) => (f.groups[0][0][4] = 'missing'),
    (f) => (f.groups[0][0][7] = null),
    (f) => (f.balance = 'unrelated'),
    (f) => (f.seconds = 0),
  ]) {
    const file = structuredClone(original)
    edit(file)
    assert.throws(() => readStandings(db, file, balance))
  }
})
