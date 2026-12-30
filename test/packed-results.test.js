import assert from 'node:assert/strict'
import test from 'node:test'
import { db as source } from '../qa/fight-fixture.js'
import { fightSettings } from '../match-rules.js'
import { loadouts } from '../tournament-loadouts.js'
import { roundRange, scoreByte } from '../tournament-ranges.js'
import {
  makeResults,
  maxBuilds,
  maxLegacyPairs,
  maxPairs,
  PackedPairs,
  readResults,
  resultsBlob,
} from '../tournament-results.js'
import { inventories } from '../tournament-space.js'

const ids = ['kira', 'grux', 'gadget']
const db = { ...source, heroes: new Map(ids.map((id) => [id, source.heroes.get(id)])) }
const groups = ids.map((id) => {
  const draft = loadouts(db, id)
  const items = inventories(db, id).at(0n)
  return (rank) => ({ player: { ...draft.at(rank), items }, name: 'Test' })
})
const config = { mode: 'all', groups, balance: 'test', fight: fightSettings({ seconds: 20 }) }
const engine = {
  validate() {},
  start: () => ({}),
  *schedule(_, count) {
    for (const [i, j] of roundRange(ids.length, 0, count)) yield { i, j }
  },
  entrant: (index) => groups[index % ids.length](Math.floor(index / ids.length)),
}
const state = (count, builds) => ({ done: BigInt(count), rows: Array(builds).fill([]) })

test('packed and explicit chunks retain the legacy JSON for small checkpoints', async () => {
  const pairs = [...roundRange(3, 0, 7)].map(([i, j], k) => [i, j, k, 0])
  const chunks = [pairs[0], Uint8Array.of(8, 16), pairs[3], Uint8Array.of(32, 40, 48)]
  const lazy = new PackedPairs(engine, chunks)
  assert.equal(lazy.length, pairs.length)
  assert.deepEqual([...lazy], pairs)
  const checkpoint = state(pairs.length, 5)
  const legacy = makeResults(config, engine, checkpoint, pairs)
  assert.equal(legacy.version, 1)
  const file = makeResults(config, engine, checkpoint, lazy)
  assert.equal(await resultsBlob(file).text(), JSON.stringify(legacy))
  assert.throws(() => [...new PackedPairs(engine, [Uint8Array.of(0), pairs[0]])], /Invalid/)
  assert.throws(() => [...new PackedPairs(engine, [Uint8Array.of(7)])], /Invalid/)
})

test('packed imports and legacy partial exports produce identical points, lookups and improvements', () => {
  const pairs = [...roundRange(3, 0, 14)].map(([i, j], k) => [i, j, k % 6, k % 2])
  const legacy = makeResults(config, engine, state(pairs.length, 7), pairs)
  const original = readResults(db, legacy, config.balance)
  const scores = Buffer.from(pairs.map(([, , w, d]) => scoreByte(w, d))).toString('base64')
  const file = { ...legacy, version: 3, pairs: undefined, count: pairs.length, scores }
  const packed = readResults(db, JSON.parse(JSON.stringify(file)), config.balance)
  assert.deepEqual(packed.rows, original.rows)
  assert.deepEqual(packed.improvements, original.improvements)
  assert.equal(packed.pairs, pairs.length)
  for (const a of original.rows) {
    assert.equal(packed.indexOf(a.player), a.index)
    for (const b of original.rows)
      assert.deepEqual(packed.lookup(a.index, b.index), original.lookup(a.index, b.index))
  }
  for (const edit of [
    { mode: 'profiles' },
    { complete: true },
    { pairs },
    { count: 0 },
    { count: maxPairs + 1 },
    { count: 14.5 },
    { count: 15 },
    { builds: file.builds.toReversed() },
    { builds: file.builds.slice(1) },
    { builds: file.builds.slice(0, -1) },
    { builds: [...file.builds, file.builds[1]] },
    { builds: Array(7) },
    { builds: Array(maxBuilds + 1).fill(file.builds[0]) },
    { scores: 'bad' },
    { scores: `*${scores.slice(1)}` },
    { scores: Buffer.alloc(14, 7).toString('base64') },
    { scores: `${Buffer.alloc(14).toString('base64').slice(0, -2)}B=` },
  ])
    assert.throws(() => readResults(db, { ...file, ...edit }, config.balance), /Invalid/)
})

test('the first pairing past the legacy cap switches to a bounded one-byte schedule', () => {
  const n = maxLegacyPairs + 1
  const checkpoint = state(n, 3001)
  const scores = new Uint8Array(maxLegacyPairs).fill(17)
  const [[i, j]] = roundRange(3, maxLegacyPairs, n)
  const tail = [i, j, 5, 1]
  const file = makeResults(config, engine, checkpoint, new PackedPairs(engine, [scores, tail]))
  assert.equal(file.version, 3)
  assert.equal(file.count, n)
  assert.equal(file.pairs, undefined)
  assert.equal(file.scores.length, 4 * Math.ceil(n / 3))
  const bytes = Buffer.from(file.scores, 'base64')
  assert.equal(bytes.length, n)
  assert.equal(bytes[0], 17)
  assert.equal(bytes.at(-1), 41)
  assert.throws(() => makeResults(config, engine, checkpoint, [scores]), /Invalid/)
  assert.throws(() => makeResults(config, engine, checkpoint, [scores, [i, j + 3, 0, 0]]), /Invalid/)
  assert.throws(() => makeResults(config, engine, checkpoint, [scores, Uint8Array.of(0, 0)]), /Invalid/)
  assert.throws(() => makeResults(config, engine, state(maxPairs + 1, 4096), []), /saved matchups/)
})
