import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { fightSettings } from '../match.js'
import { openRounds } from '../published-rounds.js'
import { db as source } from '../qa/fight-fixture.js'
import { stageRounds } from '../scripts/publish-rounds.mjs'
import { restoreRounds, unpackPairs } from '../tournament-checkpoint.js'
import { buildPool } from '../tournament-pool.js'
import { makeResults, readResults } from '../tournament-results.js'
import { createRun } from '../tournament-run.js'
import { balanceKey } from '../tournament-store.js'

const ids = ['legion', 'boris', 'kira']
const db = { ...source, heroes: new Map(ids.map((id) => [id, source.heroes.get(id)])) }
const groups = [...buildPool(db, 'profiles')]
const balance = await balanceKey(db)
const fight = fightSettings({ seconds: 20, minute: 30, peak: true })
const config = { mode: 'all', balance, fight, groups }
const engine = createRun(db, config)
const pairs = []
const size = Number(engine.through(9n))
const scores = Array.from({ length: size }, (_, i) => ({ wins: i % 6, draws: i % 2 }))
const state = engine.batch(
  engine.start(),
  size,
  (i, j, { wins, draws }) => pairs.push([i, j, wins, draws]),
  scores,
)
const file = makeResults(config, engine, state, pairs)

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pred-published-'))
  const index = stageRounds(file, dir, db, balance)
  const read = (hash) => readFileSync(join(dir, 'data', 'rounds', `${hash}.bin`))
  const cache = new Map()
  const original = globalThis.caches
  globalThis.caches = {
    open: () => ({
      match: (key) => cache.get(key)?.clone(),
      put: (key, value) => cache.set(key, value),
      keys: () => [...cache.keys()].map((url) => ({ url })),
      delete: (key) => cache.delete(key),
    }),
  }
  t.after(() => {
    globalThis.caches = original
    rmSync(dir, { recursive: true, force: true })
  })
  const requests = []
  const server = { index, cache, requests, read, dir }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push(url)
    assert.equal(options.cache, 'no-cache')
    if (server.offline) throw new Error('offline')
    if (url.endsWith('.json')) return Response.json(server.index)
    return new Response(server.broken ? 'broken' : read(url.split('/').pop().split('.')[0]))
  })
  return server
}

test('published standings resume at the next pair and export the original results in every pool', async (t) => {
  const server = setup(t)
  for (const mode of ['all', 'profiles', 'fit']) {
    const result = await openRounds(db, balance, mode, 20)
    const run = createRun(db, result.ready)
    const expanded = unpackPairs(run, [result.pairs])
    const exported = makeResults(result.ready, run, result.state, expanded)
    const report = readResults(db, exported, balance)
    assert.equal(report.pairs, result.reused)
    assert.equal(report.complete, mode !== 'all')
    if (mode === 'all') {
      assert.deepEqual(exported, file)
      assert.deepEqual(result.state, state)
      assert.deepEqual(run.tasks(result.state, 1), engine.tasks(state, 1))
      const [next] = run.tasks(result.state, 1)
      const tail = [...next, 1, 1]
      assert.deepEqual(unpackPairs(run, [result.pairs, tail]), [...pairs, tail])
    } else {
      const expected = createRun(db, result.ready, readResults(db, file, balance))
      assert.deepEqual(expected.batch(expected.start(), expected.total, null, []), result.state)
    }
  }
  assert.equal(server.requests.length, 6)
  assert.equal(unpackPairs(engine, pairs), pairs)
})

test('only revalidate the index, support offline reuse, repair damage and reject incompatible settings', async (t) => {
  const server = setup(t)
  const load = () => openRounds(db, balance, 'all', 20)
  assert.equal(await openRounds(db, balance, 'all', 10), undefined)
  assert.equal(await openRounds(db, balance, 'evolution', 20), undefined)
  assert.equal(server.requests.length, 0)
  assert.equal(await openRounds(db, 'new', 'all', 20), undefined)
  const original = await load()
  const url = server.requests.at(-1)
  server.cache.set(url.replace(/\w+\.bin$/, 'old.bin'), new Response('stale'))
  assert.deepEqual(await load(), original)
  assert.equal(server.cache.size, 2)
  assert.equal(server.requests.filter((r) => r === url).length, 1)
  server.offline = true
  assert.deepEqual(await load(), original)
  server.offline = false
  server.cache.set(url, new Response('damaged'))
  assert.deepEqual(await load(), original)
  assert.equal(server.requests.filter((r) => r === url).length, 2)
  globalThis.caches.open = () => {
    throw new Error('No storage')
  }
  assert.deepEqual(await load(), original)
  server.broken = true
  await assert.rejects(load(), /verification/)
  server.index = null
  assert.equal(await load(), undefined)
})

test('reject incomplete or reordered data before publication and invalid checkpoints before restore', (t) => {
  const { read, index, dir } = setup(t)
  const raw = JSON.parse(gunzipSync(read(index.files.all)))
  for (const change of [
    { mode: 'fit' },
    { seconds: 10 },
    { balance: 'old' },
    { rows: [] },
    { scores: '' },
    { groups: [] },
    { groups: [[], [], []] },
    { scores: Buffer.alloc(size, 7).toString('base64') },
  ]) {
    assert.throws(() => restoreRounds(db, { ...raw, ...change }, balance, 'all'), /Invalid/)
  }
  const builds = structuredClone(file.builds)
  builds[0][7] = 'other'
  for (const change of [
    { seconds: 5 },
    { complete: true },
    { builds },
    { pairs: pairs.toReversed() },
    { pairs: pairs.slice(1) },
  ])
    assert.throws(() => stageRounds({ ...file, ...change }, dir, db, balance))
})
