import assert from 'node:assert/strict'
import { hash } from 'node:crypto'
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { endgameDuels, finishEndgame, prepareEndgame } from '../endgame.js'
import { endgameByte } from '../endgame-scores.js'
import { checkEndgame, openEndgame } from '../published-endgame.js'
import { db as source } from '../qa/fight-fixture.js'
import {
  downloadParent,
  mergeEndgame,
  planEndgame,
  scoreEndgame,
  stageEndgame,
} from '../scripts/endgame-tournament.mjs'
import { snapshotKey } from '../scripts/tournament-pages.mjs'
import { balanceKey } from '../tournament-balance.js'

const db = {
  ...source,
  heroes: new Map(['grim-exe', 'twinblast'].map((hero) => [hero, source.heroes.get(hero)])),
}
const balance = await balanceKey(db)
const sha = (data) => hash('sha256', data)
function temp(t) {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'endgame-'))
  t.after(() => dir.remove())
  return dir.path
}

test('score an initial field with real workers, then resume only the 300 new pairings', async (t) => {
  const dir = temp(t)
  const field = prepareEndgame(db, balance)
  const plan = planEndgame(field, dir)
  assert.equal(plan.generation, 0)
  assert.equal(plan.key, snapshotKey(balance))
  assert.equal(plan.fights, 2400)
  assert.equal(plan.shards, '[0]')
  const input = join(dir, 'scoring.json')
  const parts = join(dir, 'parts')
  assert.equal(JSON.parse(readFileSync(input)).tested, undefined)
  await assert.rejects(scoreEndgame(db, balance, input, 1, parts), /index/)
  await assert.rejects(scoreEndgame(db, sha('other'), input, 0, parts), /field/)
  await scoreEndgame(db, balance, input, 0, parts)
  await assert.rejects(mergeEndgame(db, balance, dir, sha('other')), /field changed/)
  const part = join(parts, 'part-0.json')
  const block = JSON.parse(readFileSync(part))
  const { wins, draws, doubleKOs } = endgameDuels(db, field.groups)(1, 0)
  assert.equal(Buffer.from(block.scores, 'base64')[0], endgameByte(wins, draws, doubleKOs))
  writeFileSync(part, JSON.stringify({ ...block, start: 1 }))
  await assert.rejects(mergeEndgame(db, balance, dir, plan.digest), /partition or digest/)
  writeFileSync(part, JSON.stringify(block))
  const result = await mergeEndgame(db, balance, dir, plan.digest)
  assert.equal(result.groups[0].length, 10)
  const checkpoint = readFileSync(join(dir, 'endgame.json'))
  const tag_name = `${snapshotKey(balance)}-g0`
  const asset = {
    name: 'endgame.json',
    state: 'uploaded',
    size: checkpoint.length,
    digest: `sha256:${sha(checkpoint)}`,
  }
  const exec = (_, args) => {
    if (args[1] === '--include') {
      assert.ok(args.at(-1).endsWith(tag_name))
      return `HTTP/2 200 OK\n\n${JSON.stringify({ tag_name, draft: false, assets: [asset] })}`
    }
    assert.equal(args[2], tag_name)
    writeFileSync(args.at(-1), checkpoint)
  }
  assert.equal(downloadParent(balance, 0, dir, exec), null)
  assert.throws(() => downloadParent(balance, 201, dir, exec), /generation/)
  const next = temp(t)
  const parent = downloadParent(balance, 1, next, exec)
  assert.deepEqual(parent, result)
  asset.digest = `sha256:${balance}`
  assert.throws(() => downloadParent(balance, 1, dir, exec), /digest/)
  const resumed = prepareEndgame(db, balance, parent)
  const update = planEndgame(resumed, next)
  assert.equal(update.generation, 1)
  assert.equal(update.key, plan.key)
  assert.equal(update.fights, 1800)
  const newParts = join(next, 'parts')
  mkdirSync(newParts)
  await assert.rejects(mergeEndgame(db, balance, next, update.digest), /Missing/)
  await scoreEndgame(db, balance, join(next, 'scoring.json'), 0, newParts)
  const compact = await mergeEndgame(db, balance, next, update.digest)
  // Only replay the finalists inline. The expensive field scores are
  // already on disk. A worker must use the same trial seeds in either seat.
  const { scores } = JSON.parse(readFileSync(join(newParts, 'part-0.json')))
  const direct = finishEndgame(db, resumed, Buffer.from(scores, 'base64'))
  assert.deepEqual(compact.validation, direct.validation)
  assert.equal(compact.generation, 1)
  assert.equal(compact.tested[0].length, 30)
  assert.equal(compact.scores.length, parent.scores.length)
  assert.equal(compact.rows.length, 20)
})

test('only the current top ten per hero are downloaded on demand, verified and cached', async (t) => {
  const dir = temp(t)
  const plan = planEndgame(prepareEndgame(db, balance), dir)
  const workers = () => ({
    configure() {},
    score: (tasks) => tasks.map(() => ({ wins: 2, draws: 2 })),
    close() {},
  })
  await scoreEndgame(db, balance, join(dir, 'scoring.json'), 0, join(dir, 'parts'), workers)
  const result = await mergeEndgame(db, balance, dir, plan.digest)
  const index = stageEndgame(db, balance, result, dir)
  const bytes = readFileSync(join(dir, 'data', 'rounds', `${index.files.all}.bin`))
  const file = JSON.parse(gunzipSync(bytes))
  assert.equal(index.recoverySeconds, 10)
  assert.equal(file.version, 2)
  assert.deepEqual(
    file.leaders,
    Array.from({ length: 20 }, () => [2, 2]),
  )
  assert.deepEqual(file.validation, [null, null])
  const legacy = { ...file, version: 1, leaders: undefined, doubleKOs: undefined, validation: undefined }
  const oldIndex = { ...index, recoverySeconds: undefined }
  assert.equal(checkEndgame(oldIndex, legacy), legacy)
  assert.throws(() => checkEndgame(index, legacy))
  assert.throws(() => checkEndgame(oldIndex, file))
  assert.throws(() => checkEndgame({ ...index, recoverySeconds: 30 }, file))
  assert.equal(file.tested, undefined)
  assert.equal(file.scores, undefined)
  assert.equal(file.groups[1].length, 10)
  for (const changed of [
    { generation: 1 },
    { doubleKOs: file.doubleKOs.with(0, file.rows[0][1] + 1) },
    { leaders: file.leaders.with(1, [5, 2]) },
    { leaders: file.leaders.with(0, [6, 0]).with(1, [6, 0]) },
    { validation: [[10, 4], null] },
    { validation: [] },
    { history: [] },
    { history: [{ generation: 0, improved: 1 }] },
    { rows: file.rows.with(0, [0, 0, 0, 0]) },
    { rows: file.rows.with(0, [60, 0, 120, 0]) },
    { groups: [file.groups[0], file.groups[0]] },
    { rows: [] },
  ]) {
    assert.throws(() => checkEndgame(index, { ...file, ...changed }), /Invalid endgame/)
  }
  const store = new Map()
  const cache = async (key, value) => {
    if (value) store.set(key, value)
    return store.get(key)
  }
  let online = true,
    downloads = 0,
    summary = index,
    body = bytes
  t.mock.method(globalThis, 'fetch', async (url, settings) => {
    assert.equal(settings.cache, 'no-cache')
    if (!online) throw new Error('offline')
    if (url.endsWith('tournament-results.json')) return Response.json(summary)
    assert.ok(url.endsWith(`/rounds/${index.files.all}.bin`))
    downloads++
    return new Response(body)
  })
  let mismatch
  assert.equal(
    await openEndgame(sha('other'), null, cache, (key) => {
      mismatch = key
    }),
    undefined,
  )
  assert.equal(mismatch, balance)
  assert.equal(downloads, 0)
  assert.deepEqual(await openEndgame(balance, null, cache), file)
  assert.deepEqual(await openEndgame(balance, null, cache), file)
  assert.equal(store.size, 1)
  online = false
  assert.deepEqual(await openEndgame(balance, null, cache), file)
  assert.equal(downloads, 1)
  store.get('endgame').bytes = new ArrayBuffer(4)
  assert.equal(await openEndgame(balance, null, cache), undefined)
  online = true
  body = Buffer.from('corrupt')
  await assert.rejects(openEndgame(balance, null, cache), /verification/)
  summary = { ...index, generation: 201 }
  assert.equal(await openEndgame(balance, null, cache), undefined)
  await assert.rejects(openEndgame(balance, AbortSignal.abort(), cache), { name: 'AbortError' })
})

test('previous balance cache hits are checked at merge and kept off the public checkpoint', async (t) => {
  const dir = temp(t)
  const field = prepareEndgame(db, balance)
  const reuse = Buffer.alloc(400, 255)
  reuse[17] = 0
  reuse[250] = 34
  assert.throws(() => planEndgame({ ...field, reuse: 'bad' }, dir), /previous balance/)
  const plan = planEndgame({ ...field, reuse: reuse.toString('base64') }, dir)
  assert.equal(plan.fights, 398 * 6)
  let fresh = 0
  const workers = () => ({
    configure() {},
    score: (tasks) => {
      fresh += tasks.length
      return tasks.map(() => ({ wins: 2, draws: 2 }))
    },
    close() {},
  })
  const parts = join(dir, 'parts')
  await scoreEndgame(db, balance, join(dir, 'scoring.json'), 0, parts, workers)
  assert.equal(fresh, 398)
  const path = join(parts, 'part-0.json')
  const original = readFileSync(path)
  const { digest, ...block } = JSON.parse(original)
  const scores = Buffer.from(block.scores, 'base64')
  assert.equal(scores[17], 0)
  assert.equal(scores[250], 34)
  scores[17] = 1
  block.scores = scores.toString('base64')
  writeFileSync(path, JSON.stringify({ ...block, digest: sha(JSON.stringify(block)) }))
  await assert.rejects(mergeEndgame(db, balance, dir, plan.digest), /Previous balance/)
  writeFileSync(path, original)
  const result = await mergeEndgame(db, balance, dir, plan.digest)
  assert.equal(result.reuse, undefined)
})
