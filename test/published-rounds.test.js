import assert from 'node:assert/strict'
import { hash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { gunzipSync, gzipSync } from 'node:zlib'
import { fightSettings } from '../match.js'
import { openRounds } from '../published-rounds.js'
import { db as source } from '../qa/fight-fixture.js'
import { stageBlock } from '../scripts/publish-extensions.mjs'
import { stageRounds } from '../scripts/publish-rounds.mjs'
import { evolve } from '../tournament-candidates.js'
import { appendRounds, restoreRounds, sharedRounds, unpackPairs } from '../tournament-checkpoint.js'
import { evolvedThrough, extensionDepths } from '../tournament-depths.js'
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
  const load = (mode = 'all', seconds = 20, version = balance, signal, onMismatch, afterDepth) =>
    openRounds(db, version, mode, seconds, signal, { cache: storage, onMismatch, afterDepth })
  const requests = []
  const preview = () => openRounds(db, balance, 'all', 20, undefined, { cache: storage, preview: true })
  const server = { index, cache, requests, read, dir, load, preview }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push(url)
    assert.equal(options.cache, 'no-cache')
    if (server.offline) throw new Error('offline')
    const response = server.respond?.(url)
    if (response) return response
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

test('cancel oversized index and checkpoint streams while retaining the last verified round', async (t) => {
  const server = setup(t)
  const limit = 4 * 1024 * 1024
  const cancel = t.mock.fn()
  function oversized(maxBytes, headers) {
    const chunks = [new Uint8Array(maxBytes), Uint8Array.of(1)]
    const body = new ReadableStream(
      {
        pull(controller) {
          if (chunks.length) controller.enqueue(chunks.shift())
          else controller.close()
        },
        cancel,
      },
      { highWaterMark: 0 },
    )
    return new Response(body, { headers })
  }
  server.respond = () => oversized(4096)
  assert.equal(await server.load(), undefined)
  assert.equal(cancel.mock.callCount(), 1)
  server.respond = (url) =>
    url.endsWith('.json')
      ? new Response(JSON.stringify(server.index).padEnd(4096))
      : oversized(limit, { 'content-length': '1' })
  await assert.rejects(server.load(), /Could not load/)
  assert.equal(cancel.mock.callCount(), 2)
  assert.equal(server.cache.size, 0)
  const digest = '0'.repeat(64)
  server.index.extensions = [digest]
  server.respond = (url) => url.endsWith(`${digest}.bin`) && oversized(limit)
  const original = await server.load()
  assert.equal(original.state.depth, 40n)
  assert.equal(cancel.mock.callCount(), 3)
  assert.deepEqual(server.cache.get('all').extensions, [])
  server.offline = true
  assert.deepEqual(await server.load(), original)
})

test('the decompressed checkpoint limit accepts exactly 8 MiB and rejects one more byte', async (t) => {
  const server = setup(t)
  const maxBytes = 8 * 1024 * 1024
  const json = Buffer.alloc(maxBytes + 1, ' ')
  gunzipSync(server.read(server.index.files.all)).copy(json)
  for (const size of [maxBytes, maxBytes + 1]) {
    const bytes = gzipSync(json.subarray(0, size))
    server.index.files.all = hash('sha256', bytes)
    server.respond = (url) => url.endsWith('.bin') && new Response(bytes)
    if (size === maxBytes) assert.deepEqual((await server.load()).state, state)
    else await assert.rejects(server.load(), /too large/)
  }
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

test('Pages placeholders only restore a compatible verified round checkpoint', async (t) => {
  const server = setup(t)
  const { load, index } = server
  const missing = () => new Response('Not found', { status: 404 })
  server.respond = missing
  assert.equal(await load(), undefined)
  server.respond = undefined
  const original = await load()
  const saved = server.cache.get('all')
  const mismatch = t.mock.fn()
  for (const respond of [missing, () => Response.json(null)]) {
    server.respond = respond
    assert.deepEqual(await load(), original)
    assert.equal(await load('fit'), undefined)
    assert.equal(await load('all', 20, 'new rules', undefined, mismatch), undefined)
    assert.equal(mismatch.mock.calls.at(-1).arguments[0], balance)
    assert.equal(server.cache.get('all'), saved)
  }
  server.respond = () => new Response('{')
  await assert.rejects(load(), SyntaxError)
  server.respond = () => new Response('', { status: 503 })
  assert.equal(await load(), undefined)
  server.respond = undefined
  for (const edit of [
    { version: 4 },
    { seconds: 5 },
    { rounds: 0 },
    { files: {} },
    { balance: 'bad' },
    { extensions: 'bad' },
    { through: 60 },
  ]) {
    server.index = { ...index, ...edit }
    assert.equal(await load('all', 20, balance, undefined, mismatch), undefined)
  }
  assert.equal(mismatch.mock.callCount(), 2)
  server.index = { ...index, balance: 'f'.repeat(64) }
  assert.equal(await load('all', 20, balance, undefined, mismatch), undefined)
  assert.equal(mismatch.mock.calls.at(-1).arguments[0], server.index.balance)
  assert.equal(server.cache.get('all'), saved)
  server.index = null
  server.cache.set('all', { ...saved, bytes: new ArrayBuffer(4) })
  assert.equal(await load(), undefined)
  server.cache.set('all', { ...saved, index: { ...index, seconds: 10 } })
  assert.equal(await load(), undefined)
  assert.equal(server.requests.filter((url) => url.endsWith('.bin')).length, 1)
})

test('reject incomplete or reordered data before publication and invalid checkpoints before restore', (t) => {
  const { read, index, dir } = setup(t)
  for (const mode of ['fit', 'profiles', 'all']) {
    const checkpoint = JSON.parse(gunzipSync(read(index.files[mode])))
    checkpoint.groups[ids.indexOf('kira')][0].player.crest = 'pygmy-dust'
    assert.throws(() => restoreRounds(db, checkpoint, balance, mode), /Invalid tournament crest/)
  }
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
  let cached80
  const digests = []
  const votes = []
  assert.deepEqual(
    extensionDepths,
    Array.from({ length: 16 }, (_, i) => 50 + 10 * i),
  )
  for (const rounds of extensionDepths) {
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
    assert.ok(block.groups.every((group) => group.length === 10))
    digests.push(digest)
    server.index = { ...server.index, through: rounds, extensions: [...digests] }
    const update = await server.load('all', 20, balance, undefined, undefined, Number(state.depth))
    assert.deepEqual(update.prior, previous)
    previous = await server.load()
    assert.equal(previous.ready.sharedDepth, rounds)
    assert.deepEqual(previous.pairs, pairs)
    assert.deepEqual(previous.state, next)
    assert.deepEqual(previous.ready.groups, JSON.parse(JSON.stringify(config.groups)))
    assert.equal(previous.reused, total)
    const resumed = createRun(db, previous.ready)
    assert.deepEqual(resumed.tasks(previous.state, 1), engine.tasks(next, 1))
    if (rounds === 80) cached80 = server.cache.get('all')
    if (rounds === 60) {
      // Old sites also have one shuffled round. Do not fetch it or append
      // it to the prefix needed for the next generation.
      const current = server.index
      server.index = { ...current, continuation: { through: 61, digest: 'a'.repeat(64) } }
      assert.deepEqual(await server.load(), previous)
      assert.equal(await server.load('all', 20, balance, undefined, undefined, 60), undefined)
      server.index = current
    }
    parent = digest
  }
  assert.equal(server.requests.filter((path) => path.endsWith('.bin')).length, 1 + extensionDepths.length)
  // A browser returning after several publications should only download
  // the missing blocks and keep round 80 available for comparison.
  server.cache.set('all', cached80)
  const start = server.requests.length
  const { prior, ...latest } = await server.load('all', 20, balance, undefined, undefined, 80)
  assert.equal(prior.state.depth, 80n)
  assert.deepEqual(latest, previous)
  assert.deepEqual(
    server.requests
      .slice(start)
      .filter((path) => path.endsWith('.bin'))
      .map((path) => path.split('/').pop()),
    digests.slice(4).map((digest) => `${digest}.bin`),
  )
  const noCache = t.mock.fn(async () => {
    throw new Error('needless cache lookup')
  })
  assert.equal(
    await openRounds(db, balance, 'all', 20, undefined, { cache: noCache, afterDepth: evolvedThrough }),
    undefined,
  )
  assert.equal(noCache.mock.callCount(), 0)
  assert.equal((await server.load('all', 20, balance, undefined, undefined, 40)).prior.state.depth, 40n)
  assert.equal(original.state.depth, 40n)
  assert.deepEqual(original.pairs, previous.pairs.slice(0, original.pairs.length))
  server.offline = true
  const preview = await server.preview()
  assert.equal(preview.pairs, undefined)
  assert.deepEqual(preview.state, previous.state)
  assert.deepEqual(preview.ready, previous.ready)
  assert.deepEqual(await server.load(), previous)
  server.offline = false
  for (const [index, depth] of [
    [4, 80n],
    [5, 90n],
  ]) {
    server.index.extensions = digests.with(index, '0'.repeat(64))
    assert.equal((await server.load()).state.depth, depth)
  }
  server.index.extensions = digests.toReversed()
  assert.deepEqual(await server.load(), original)
  server.index.extensions = digests.with(1, '0'.repeat(64))
  assert.equal((await server.load()).state.depth, 50n)
  server.index.extensions = digests.with(1, digests[0])
  assert.equal((await server.load()).state.depth, 50n)
  server.respond = () => Response.json(null)
  assert.deepEqual(await server.load(), previous)
  server.respond = undefined
  server.index.extensions = digests
  assert.deepEqual(await server.load(), previous)
  assert.equal((await server.load('fit')).ready.mode, 'fit')
})
