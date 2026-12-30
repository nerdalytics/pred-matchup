import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { fightSettings } from '../match.js'
import { openRounds } from '../published-rounds.js'
import { db as source } from '../qa/fight-fixture.js'
import { stageBlock } from '../scripts/publish-extensions.mjs'
import { stageRounds } from '../scripts/publish-rounds.mjs'
import { evolve } from '../tournament-candidates.js'
import { appendRounds, restoreRounds, sharedRounds, unpackPairs } from '../tournament-checkpoint.js'
import { buildPool } from '../tournament-pool.js'
import { makeResults, readResults, resultsBlob } from '../tournament-results.js'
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
const size = Number(engine.through(BigInt(sharedRounds)))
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
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const storage = async (mode, entry) => {
    if (server.denied) throw new Error('Storage disabled')
    if (entry) cache.set(mode, entry)
    return cache.get(mode)
  }
  const load = (mode = 'all', seconds = 20, version = balance, signal) =>
    openRounds(db, version, mode, seconds, signal, storage)
  const requests = []
  const server = { index, cache, requests, read, dir, load }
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
    const result = await server.load(mode)
    const run = createRun(db, result.ready)
    const expanded = unpackPairs(run, [result.pairs])
    const exported = makeResults(result.ready, run, result.state, expanded)
    const report = readResults(db, exported, balance)
    assert.equal(report.pairs, result.reused)
    assert.equal(report.complete, mode !== 'all')
    if (mode === 'all') {
      assert.deepEqual(exported, file)
      const lazy = makeResults(result.ready, run, result.state, unpackPairs(run, [result.pairs], true))
      assert.deepEqual(readResults(db, lazy, balance).rows, report.rows)
      assert.equal(await resultsBlob(lazy).text(), JSON.stringify(file))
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
  const { load } = server
  assert.equal(await load('all', 10), undefined)
  assert.equal(await load('evolution'), undefined)
  assert.equal(server.requests.length, 0)
  assert.equal(await load('all', 20, 'new'), undefined)
  const original = await load()
  const url = server.requests.at(-1)
  assert.deepEqual(await load(), original)
  assert.equal(server.cache.size, 1)
  assert.equal(server.requests.filter((r) => r === url).length, 1)
  server.offline = true
  assert.deepEqual(await load(), original)
  server.offline = false
  server.cache.get('all').bytes = new ArrayBuffer(4)
  assert.deepEqual(await load(), original)
  assert.equal(server.requests.filter((r) => r === url).length, 2)
  server.denied = true
  assert.deepEqual(await load(), original)
  server.broken = true
  await assert.rejects(load(), /verification/)
  await assert.rejects(load('all', 20, balance, AbortSignal.abort()), { name: 'AbortError' })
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

test('the frozen parents restore mid-generation without using the later standings to breed again', () => {
  const half = Number(engine.through(25n)) + 3
  const serial = createRun(db, config)
  const mid = serial.batch(serial.start(), half, null, scores.slice(0, half))
  assert.equal(mid.improvements.length, 25)
  const resumed = createRun(db, config)
  const saved = structuredClone(mid)
  resumed.validate(saved)
  const done = resumed.batch(saved, size - half, null, scores.slice(half))
  assert.deepEqual(done, state)
  assert.deepEqual(makeResults(config, resumed, done, pairs), file)
  assert.deepEqual(readResults(db, file, balance).improvements, done.improvements)
  assert.deepEqual(resumed.entrant(120), engine.entrant(120))
  for (const change of [
    { parents: [] },
    { parents: [[]] },
    { improvements: [] },
    { improvements: mid.improvements.with(1, { round: 2, gains: [[99, 1, 1]] }) },
  ])
    assert.throws(() => createRun(db, config).validate({ ...mid, ...change }), /Invalid/)
})

test('streamed phone exports keep record boundaries and append new local scores', async () => {
  const packed = new Uint8Array(8200).fill(17)
  const { i, j } = [...engine.schedule(engine.start(), packed.length + 1)].at(-1)
  const tail = [i, j, 3, 0]
  const prefix = unpackPairs(engine, [packed, tail])
  const streamed = unpackPairs(engine, [packed, tail], true)
  const header = { version: 1, mode: 'all' }
  const blob = resultsBlob({ ...header, pairs: streamed })
  assert.equal(await blob.text(), JSON.stringify({ ...header, pairs: prefix }))
  assert.equal(await resultsBlob(header).text(), JSON.stringify(header))
})

test('shared extensions append only verified scores, resume offline and fall back to the last good block', async (t) => {
  const server = setup(t)
  const original = await server.load()
  let previous = original
  let parent = server.index.files.all
  const digests = []
  const votes = []
  for (const rounds of [50, 60]) {
    const { state, ready } = previous
    const config = { ...ready, groups: evolve(db, ready.groups, state.rows) }
    const engine = createRun(db, config)
    const total = Number(engine.through(BigInt(rounds)))
    const pairs = new Uint8Array(total)
    pairs.set(previous.pairs)
    const offset = Number(state.done)
    const scores = Array.from({ length: total - offset }, (_, i) => ({ wins: i % 6, draws: i % 2 }))
    const next = structuredClone(state)
    engine.batch(
      next,
      scores.length,
      (_i, _j, { wins, draws }) => {
        pairs[Number(next.done)] = 8 * wins + draws
      },
      scores,
    )
    votes.push(state.rows.map(([wins, draws]) => [wins, draws]))
    const verified = { config, state: next, pairs, extensionVotes: votes }
    const { digest, compressed } = stageBlock(db, previous, parent, verified)
    writeFileSync(join(server.dir, 'data', 'rounds', `${digest}.bin`), compressed)
    const block = JSON.parse(gunzipSync(compressed))
    assert.equal(Buffer.from(block.scores, 'base64').length, total - offset)
    assert.throws(
      () => stageBlock(db, previous, parent, { ...verified, pairs: pairs.with(1, 55) }),
      /changed/,
    )
    for (const edit of [
      { parent: 'unrelated' },
      { balance: 'stale' },
      { rounds: rounds + 10 },
      { rows: [] },
      { scores: '' },
      { groups: ready.groups },
    ])
      assert.throws(() => appendRounds(db, previous, { ...block, ...edit }, parent), /Invalid/)
    digests.push(digest)
    server.index = { ...server.index, through: rounds, extensions: [...digests] }
    previous = await server.load()
    assert.deepEqual(previous.pairs, pairs)
    assert.deepEqual(previous.state, next)
    assert.deepEqual(previous.ready.groups, JSON.parse(JSON.stringify(config.groups)))
    assert.equal(previous.reused, total)
    const resumed = createRun(db, previous.ready)
    assert.deepEqual(resumed.tasks(previous.state, 1), engine.tasks(next, 1))
    parent = digest
  }
  assert.equal(server.requests.filter((path) => path.endsWith('.bin')).length, 3)
  assert.equal(original.state.depth, 40n)
  assert.deepEqual(original.pairs, previous.pairs.slice(0, original.pairs.length))
  server.offline = true
  assert.deepEqual(await server.load(), previous)
  server.offline = false
  server.index.extensions = digests.toReversed()
  assert.deepEqual(await server.load(), original)
  server.index.extensions = [digests[0], '0'.repeat(64)]
  assert.equal((await server.load()).state.depth, 50n)
  server.index.extensions = [digests[0], digests[0]]
  assert.equal((await server.load()).state.depth, 50n)
  server.index.extensions = digests
  assert.deepEqual(await server.load(), previous)
  assert.equal((await server.load('fit')).ready.mode, 'fit')
})
