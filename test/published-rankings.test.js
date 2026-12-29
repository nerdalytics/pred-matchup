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
    return name === 'index' ? Response.json(server.index) : server.shard(name)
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
  assert.equal(server.stored.has(url), false)
  await assert.rejects(next.load('overall'), /failed verification/)
  server.shard = () => new Response(replacement)
  assert.equal((await next.load('overall')).rows[0].training, 0.123)
  server.index = null
  assert.equal(await openRankings(db, balance), null)
  server.offline = true
  await assert.rejects(openRankings(db, balance), /Connection/)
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
