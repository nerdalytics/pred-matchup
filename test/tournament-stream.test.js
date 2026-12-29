import assert from 'node:assert/strict'
import test from 'node:test'
import { fightSettings, player } from '../match.js'
import { db, close } from '../qa/fight-fixture.js'
import { tournament } from '../tournament-engine.js'
import { fullSpace } from '../tournament-space.js'
import { streamTournament } from '../tournament-stream.js'

const settings = fightSettings({ seconds: 5, minute: 30, peak: true })
function space(hero, length) {
  return {
    length,
    at(index) {
      assert.equal(typeof index, 'bigint')
      assert.ok(index >= 0n && index < length)
      const role = db.heroes.get(hero).roles[0]
      const items = [
        'tainted-scepter',
        'citadel',
        'vyzar-carapace',
        'ashbringer',
        'aegis-of-agawar',
        'augmentation',
      ]
      return { name: hero + index, player: { ...player(hero), role, items, hp: index === 0n ? 100 : 10 } }
    },
  }
}

test('streamed rounds exhaust each opposing build once and resume inside every round', () => {
  const spaces = [space('gadget', 2n), space('zinx', 0n), space('murdock', 3n), space('grux', 1n)]
  const engine = streamTournament(db, spaces, settings)
  assert.equal(engine.total, 11n)
  assert.equal(engine.fightsPerPair, 6)
  const expected = ['gadget0', 'murdock0', 'grux0', 'gadget1', 'murdock1', 'murdock2']
  const entries = expected.map((_, i) => engine.entrant(i))
  assert.deepEqual(
    entries.map((row) => row.name),
    expected,
  )
  const pairs = new Set()
  let state = engine.start()
  const checkpoints = new Map([
    [3n, 1n],
    [8n, 2n],
    [11n, 3n],
  ])
  let depth = 0n
  for (let n = 1n; n <= engine.total; n++) {
    const resumed = streamTournament(db, spaces, settings)
    const before = resumed.standings(state)
    state = resumed.batch(structuredClone(state), 1)
    assert.equal(state.done, n)
    depth = checkpoints.get(n) ?? depth
    assert.equal(state.depth, depth)
    assert.equal(resumed.validate(state), true)
    const after = resumed.standings(state)
    const changed = after.filter((r, i) => r.played !== (before[i]?.played ?? 0))
    assert.equal(changed.length, 2)
    const [a, b] = changed.map((r) => r.index)
    assert.notEqual(entries[a].player.hero, entries[b].player.hero)
    for (const i of [a, b]) assert.equal(after[i].played, (before[i]?.played ?? 0) + 6)
    pairs.add(`${a},${b}`)
    assert.equal(BigInt(pairs.size), n)
    if (checkpoints.has(n)) {
      assert.ok(after.every((r) => r.opponents === 2))
      assert.equal(after.length, entries.filter((row) => BigInt(row.name.at(-1)) < depth).length)
    }
  }
  assert.deepEqual(engine.batch(engine.start(), 20n), state)
  assert.deepEqual(engine.batch(structuredClone(state), 1), state)
  const finite = tournament(db, entries, settings)
  const results = finite.standings(finite.batch(finite.start(), finite.total))
  for (const row of engine.standings(state)) {
    const { points, ...rest } = results[row.index]
    close(row.points, points)
    assert.deepEqual(row, { ...rest, points: row.points })
  }
})

test('cursor and counts remain exact far beyond Number.MAX_SAFE_INTEGER without materializing builds', () => {
  const n = 10n ** 20n
  let calls = 0
  const spaces = [n, n + 2n, 1n].map((length, i) => ({
    length,
    at(rank) {
      calls++
      return { i, rank }
    },
  }))
  const engine = streamTournament(db, spaces, settings)
  assert.equal(engine.total, n * (n + 2n) + 2n * n + 2n)
  const state = engine.start()
  assert.equal(engine.validate(state), true)
  assert.deepEqual(engine.batch(state, 0), { done: 0n, depth: 0n, rows: [] })
  assert.equal(calls, 0)
  assert.deepEqual(engine.entrant(2n * n), { i: 1, rank: n - 1n })
  assert.deepEqual(engine.entrant(2n * n + 2n), { i: 1, rank: n + 1n })
  assert.throws(() => engine.entrant(2n * n + 3n), RangeError)
  assert.throws(() => engine.entrant(-1), RangeError)
  assert.equal(calls, 2)
})

test('streaming rejects malformed or inconsistent checkpoints before starting a duel', () => {
  assert.throws(() => streamTournament(db, [space('kira', -2n)], settings), RangeError)
  const engine = streamTournament(db, [space('gadget', 2n), space('akeron', 1n)], settings)
  const state = engine.batch(engine.start(), 1)
  for (const depth of [0n, 2n, 3n, 1, 1.5])
    assert.throws(() => engine.validate({ ...state, depth }), /checkpoint/)
  for (const done of [-1n, 0n, 2n, 3n, 1])
    assert.throws(() => engine.validate({ ...state, done }), /checkpoint/)
  assert.throws(() => engine.batch(state, -1), RangeError)
  assert.throws(() => engine.validate({ ...state, rows: [] }), /checkpoint/)
  for (const key of [0, 1, 2, 3]) {
    const bad = structuredClone(state)
    bad.rows[0][key]++
    assert.throws(() => engine.standings(bad), /checkpoint/)
  }
  const empty = streamTournament(db, [space('kira', 1n)], settings)
  assert.deepEqual(empty.batch(empty.start(), 1), empty.start())
})

test('the first pairing of two complete catalogue spaces produces only two result rows', () => {
  const spaces = ['gadget', 'akeron'].map((hero) => fullSpace(db, hero))
  const engine = streamTournament(db, spaces, settings)
  assert.equal(engine.total, spaces[0].length * spaces[1].length)
  assert.ok(engine.total > BigInt(Number.MAX_SAFE_INTEGER))
  const state = engine.batch(engine.start(), 1)
  assert.equal(state.done, 1n)
  assert.equal(state.depth, 1n)
  const results = engine.standings(state)
  assert.equal(results.length, 2)
  close(results[0].points + results[1].points, 100)
  for (const row of results) {
    assert.equal(row.played, 6)
    assert.equal(row.opponents, 1)
    assert.deepEqual(engine.entrant(row.index), spaces[row.index].at(0n))
  }
})
