import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { openRankings } from '../published-rankings.js'
import { db as source } from '../qa/fight-fixture.js'
import { tournament } from '../qa/ranking-fixture.js'
import { stageRankings } from '../scripts/publish-rankings.mjs'
import { balanceKey } from '../tournament-store.js'

const ids = ['terra', 'kira', 'steel']
const db = { ...source, heroes: new Map(ids.map((id) => [id, source.heroes.get(id)])) }
const balance = await balanceKey(db, 'rules')
const result = tournament(db, balance)
const sha = (text) => createHash('sha256').update(text).digest('hex')

async function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pred-reader-'))
  const input = join(dir, 'input.json')
  writeFileSync(input, JSON.stringify(result))
  const manifest = await stageRankings(input, dir, db, 'rules')
  const root = join(dir, 'data', 'tournaments', manifest.revision)
  const stored = new Map()
  const cache = {
    put: (url, response) => stored.set(url, response),
    keys: () => [...stored.keys()].map((url) => ({ url })),
    delete: (url) => stored.delete(url),
    match: (url) => stored.get(url)?.clone(),
  }
  const old = globalThis.caches
  globalThis.caches = { open: () => cache }
  t.after(() => {
    globalThis.caches = old
    rmSync(dir, { recursive: true, force: true })
  })
  const requests = []
  const server = {
    index: manifest,
    shard: (name) => new Response(readFileSync(join(root, name))),
    requests,
    stored,
  }
  t.mock.method(globalThis, 'fetch', async (url, { cache, signal }) => {
    signal?.throwIfAborted()
    assert.equal(cache, 'no-cache')
    if (server.offline) throw new TypeError('Connection failed')
    const name = url.endsWith('/rankings.json') ? 'index' : url.split('/').slice(-2).join('/')
    requests.push(name)
    return name === 'index' ? (server.respond?.() ?? Response.json(server.index)) : server.shard(name)
  })
  return server
}

test('revalidate the index, load one ranking at a time and reuse validated data offline', async (t) => {
  const server = await fixture(t)
  const book = await openRankings(db, balance)
  assert.deepEqual(server.requests, ['index'])
  assert.ok(book.archive.endsWith(`/${server.index.revision}/rankings.zip`))
  const steel = await book.load('opponent', 'steel')
  assert.equal(steel.rows.length, 6)
  assert.ok(steel.rows.every((row) => row.counters.length > 0))
  const next = await openRankings(db, balance)
  assert.deepEqual(await next.load('opponent', 'steel'), steel)
  assert.deepEqual(server.requests, ['index', 'counter/steel.json', 'index'])
  server.offline = true
  const offline = await openRankings(db, balance)
  assert.deepEqual(await offline.load('opponent', 'steel'), steel)
  await assert.rejects(offline.load('overall'), /Connection/)
  await assert.rejects(openRankings(db, 'new rules'), /changed/)
  await assert.rejects(openRankings(db, balance, AbortSignal.abort()), { name: 'AbortError' })
})

test('repair corrupt cache entries, refuse bad downloads and evict old versions', async (t) => {
  const server = await fixture(t)
  const book = await openRankings(db, balance)
  const first = await book.load('overall')
  const url = [...server.stored.keys()].find((key) => key.endsWith('overall.json'))
  server.stored.set(url, new Response('damaged cache'))
  assert.deepEqual(await book.load('overall'), first)
  assert.deepEqual(server.requests, ['index', 'rankings/overall.json', 'rankings/overall.json'])
  const { revision, ...manifest } = server.index
  const read = server.shard
  const changed = await read('rankings/overall.json').json()
  changed.rows[0].training = 0.123
  const replacement = JSON.stringify(changed)
  manifest.files['rankings/overall.json'] = sha(replacement)
  server.index = { ...manifest, revision: sha(JSON.stringify(manifest)) }
  assert.notEqual(server.index.revision, revision)
  const next = await openRankings(db, balance)
  await assert.rejects(next.load('overall'), /failed verification/)
  assert.equal(server.stored.has(url), true)
  server.offline = true
  assert.deepEqual(await (await openRankings(db, balance)).load('overall'), first)
  server.offline = false
  server.shard = () => new Response(replacement)
  assert.equal((await next.load('overall')).rows[0].training, 0.123)
  assert.equal(server.stored.has(url), false)
  server.index = null
  assert.equal((await (await openRankings(db, balance)).load('overall')).rows[0].training, 0.123)
  server.offline = true
  assert.equal((await (await openRankings(db, balance)).load('overall')).rows[0].training, 0.123)
})

test('only unavailable indexes can reuse the last verified ranking, with the original settings', async (t) => {
  const server = await fixture(t)
  const original = server.index
  const missing = () => new Response('Not found', { status: 404 })
  server.index = null
  assert.equal(await openRankings(db, balance), null)
  server.respond = missing
  assert.equal(await openRankings(db, balance), null)
  server.index = original
  server.respond = undefined
  const first = await openRankings(db, balance)
  const expected = await first.load('overall')
  const index = [...server.stored.keys()].find((key) => key.endsWith('/rankings.json'))
  const saved = server.stored.get(index)
  const mismatch = t.mock.fn()
  for (const respond of [missing, () => Response.json(null)]) {
    server.respond = respond
    const restored = await openRankings(db, balance)
    assert.deepEqual(await restored.load('overall'), expected)
    assert.equal(server.stored.get(index), saved)
    assert.equal(await openRankings(db, 'new rules', undefined, mismatch), undefined)
    assert.equal(mismatch.mock.calls.at(-1).arguments[0], balance)
  }
  assert.equal(server.requests.filter((key) => key !== 'index').length, 1)
  server.respond = () => new Response('{')
  await assert.rejects(openRankings(db, balance), SyntaxError)
  server.respond = () => new Response('', { status: 503 })
  await assert.rejects(openRankings(db, balance), /Could not load/)
  server.respond = undefined
  const { revision, ...manifest } = original
  for (const change of [
    { version: 2 },
    { files: {} },
    { files: { ...manifest.files, 'counter/steel.json': 'bad' } },
    { settings: { ...manifest.settings, seconds: 61 } },
    { settings: { ...manifest.settings, generations: 0 } },
  ]) {
    const invalid = { ...manifest, ...change }
    server.index = { ...invalid, revision: sha(JSON.stringify(invalid)) }
    await assert.rejects(openRankings(db, balance, undefined, mismatch), /Invalid published/)
  }
  assert.equal(mismatch.mock.callCount(), 2)
  const changed = { ...manifest, settings: { ...manifest.settings, seconds: 10 } }
  server.index = { ...changed, revision: sha(JSON.stringify(changed)) }
  const replacement = await openRankings(db, balance)
  await assert.rejects(replacement.load('overall'), /do not match/)
  assert.equal(server.stored.get(index), saved)
  const stale = { ...manifest, balance: sha('old') }
  server.index = { ...stale, revision: sha(JSON.stringify(stale)) }
  assert.equal(await openRankings(db, balance, undefined, mismatch), undefined)
  assert.equal(mismatch.mock.calls.at(-1).arguments[0], stale.balance)
  assert.equal(server.stored.get(index), saved)
  server.index = null
  server.stored.set(index, Response.json({ ...original, revision: sha(revision) }))
  await assert.rejects(openRankings(db, balance), /Invalid published/)
})

test('cache restrictions do not block access and malformed indexes or mismatched results fail closed', async (t) => {
  const server = await fixture(t)
  globalThis.caches.open = () => {
    throw new Error('Access denied')
  }
  const book = await openRankings(db, balance)
  assert.equal((await book.load('tank')).rows.length, 9)
  await assert.rejects(book.load('opponent', '../invalid'), /unavailable/)
  await assert.rejects(book.load('unknown'), /unavailable/)
  await assert.rejects(book.load('tank', 'kira'), /unavailable/)
  assert.deepEqual(server.requests, ['index', 'rankings/tank.json'])
  const read = server.shard
  server.shard = () => new Response('', { status: 503 })
  await assert.rejects(book.load('overall'), /Could not load/)
  const { revision, ...manifest } = server.index
  manifest.files['rankings/overall.json'] = manifest.files['rankings/tank.json']
  await assert.rejects(openRankings(db, balance), /Invalid published/)
  server.index = { ...manifest, revision: sha(JSON.stringify(manifest)) }
  const next = await openRankings(db, balance)
  assert.notEqual(next.archive, book.archive)
  server.shard = () => read('rankings/tank.json')
  await assert.rejects(next.load('overall'), /do not match/)
})
