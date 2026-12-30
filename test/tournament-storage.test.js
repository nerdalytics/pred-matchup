import assert from 'node:assert/strict'
import test from 'node:test'
import { fightSettings } from '../match-rules.js'
import { db as source } from '../qa/fight-fixture.js'
import { unpackPairs } from '../tournament-checkpoint.js'
import { buildPool } from '../tournament-pool.js'
import { maxLegacyPairs, maxPairs } from '../tournament-results.js'
import { createRun } from '../tournament-run.js'
import { balanceKey, checkpoint, pairingChunks, pairLimit } from '../tournament-store.js'

test('resuming a local run appends packed scores after existing rows in schedule order', async (t) => {
  const ids = ['kira', 'steel', 'grux']
  const db = { ...source, heroes: new Map(ids.map((id) => [id, source.heroes.get(id)])) }
  const balance = await balanceKey(db)
  const fight = fightSettings({ seconds: 5, minute: 30, peak: true })
  const groups = [...buildPool(db, 'fit')]
  let reply
  globalThis.self = {
    postMessage: (data) => {
      reply = data
    },
  }
  t.after(() => {
    delete globalThis.self
  })
  await import('../tournament-worker.js')

  for (const mode of ['all', 'fit']) {
    const config = { groups, mode, fight, balance, shared: true }
    const engine = createRun(db, config)
    const manifest = { ...config, total: engine.total, fightsPerPair: engine.fightsPerPair }
    const legacy = []
    const state = engine.batch(engine.start(), 1, (i, j, { wins, draws }) => legacy.push([i, j, wins, draws]))
    const expected = [...legacy]
    const end = engine.batch(structuredClone(state), 2, (i, j, { wins, draws }) =>
      expected.push([i, j, wins, draws]),
    )
    await self.onmessage({ data: { db, balance, manifest, state, oneRound: mode === 'all' } })
    assert.equal(reply.error, undefined)
    assert.equal(reply.paused, true)
    assert.deepEqual(reply.state, end)
    assert.equal(reply.pairs instanceof Uint8Array, mode === 'all')
    const chunks = pairingChunks([0, 1], [legacy, reply.pairs], end.done)
    assert.deepEqual([...unpackPairs(engine, chunks, true)], expected)
  }
})

test('stored scores require contiguous numeric keys and complete coverage', () => {
  const prefix = Uint8Array.of(17, 18)
  const legacy = [[3, 0, 4, 1]]
  const tail = Uint8Array.of(8, 24)
  const values = [prefix, legacy, tail]
  assert.deepEqual(pairingChunks([0, 2, 3], values, 5n), [prefix, legacy[0], tail])
  for (const keys of [
    [0, 2, 4],
    [0, 2, 2],
    [1, 2, 3],
    [0, 3, 2],
    [0, 2],
    [0, '2', 3],
    [0, 2, 3, 5],
  ])
    assert.throws(() => pairingChunks(keys, values, 5n))
  assert.throws(() => pairingChunks([0, 2, 3], values, 6n), /cover/)
  for (const invalid of [[], new Uint8Array(), new Uint16Array(1), 'row', null])
    assert.throws(() => pairingChunks([0], [invalid], 1n), /Invalid/)
})

test('only uninterrupted logs can extend past the old score limit', () => {
  const old = (done) => ({ state: { done: BigInt(done), depth: 43n }, revision: 'previous' })
  const advance = (previous, count, stored) =>
    checkpoint(previous, {
      expected: previous.revision,
      progress: { state: { ...previous.state, done: previous.state.done + BigInt(count) } },
      pairs: new Uint8Array(stored),
    })
  const complete = old(maxLegacyPairs)
  assert.equal(pairLimit(complete), maxPairs)
  assert.throws(() => advance(complete, 2, 1), /cover/)
  const resumed = advance(complete, 2, 2)
  assert.equal(resumed.savedPairs, maxLegacyPairs + 2)
  assert.equal(pairLimit(structuredClone(resumed)), maxPairs)

  const truncated = old(maxLegacyPairs + 2)
  assert.equal(pairLimit(truncated), maxLegacyPairs)
  assert.equal(pairLimit({ ...truncated, savedPairs: maxLegacyPairs + 1 }), maxLegacyPairs)
  assert.throws(() => advance(truncated, 3, 3), /cover/)
  const standings = advance(truncated, 3, 0)
  assert.equal(standings.state.done, BigInt(maxLegacyPairs + 5))
  assert.equal(pairLimit(standings), maxLegacyPairs)

  const sixMillion = { ...old(6_000_000), savedPairs: 6_000_000 }
  assert.equal(pairLimit(sixMillion), maxPairs)
  const missing = { ...old(6_000_001), savedPairs: 6_000_000 }
  assert.equal(pairLimit(missing), 6_000_000)
  assert.equal(pairLimit(advance(missing, 100, 0)), 6_000_000)

  const nearLimit = { ...old(maxPairs - 1), savedPairs: maxPairs - 1 }
  const stopped = advance(nearLimit, 8, 1)
  assert.equal(stopped.savedPairs, maxPairs)
  assert.equal(advance(stopped, 8, 0).savedPairs, maxPairs)
})
