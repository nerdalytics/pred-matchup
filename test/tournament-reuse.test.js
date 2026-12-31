import assert from 'node:assert/strict'
import { hash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { fightSettings } from '../match-rules.js'
import { db as source } from '../qa/fight-fixture.js'
import { mergeExtension, prepareExtension, runExtension } from '../scripts/extend-rounds.mjs'
import { prepareRounds } from '../scripts/shared-rounds.mjs'
import { createCache, fingerprint, openCache, priorCatalog, runCached } from '../scripts/tournament-reuse.mjs'
import { rulesVersion } from '../scripts/tournament-version.mjs'
import { sharedRounds, sharedSeconds } from '../tournament-checkpoint.js'
import { duels } from '../tournament-engine.js'
import { buildPool } from '../tournament-pool.js'
import { roundOffset, scoreByte } from '../tournament-ranges.js'
import { makeResults, maxBytes } from '../tournament-results.js'
import { createRun } from '../tournament-run.js'
import { balanceKey } from '../tournament-store.js'

const digest = (data) => hash('sha256', data)

test('historical catalog loads only the JSON consumed by the duel fixture', () => {
  assert.deepEqual(priorCatalog(resolve(import.meta.dirname, '../data')), source)
  const load = (name) => readFileSync(resolve(import.meta.dirname, '..', name), 'utf8')
  assert.deepEqual(priorCatalog('data', load), source)
})

test('fingerprints preserve every representable field and fail closed for unsupported values', () => {
  const branch = { a: 2, b: -0, c: undefined }
  const graph = [branch, branch]
  assert.match(fingerprint(graph), /^[a-f0-9]{64}$/)
  assert.equal(fingerprint(graph), fingerprint(structuredClone(graph)))
  assert.notEqual(fingerprint(graph), fingerprint([branch, { ...branch }]))
  for (const other of [
    { a: 2, b: 0, c: undefined },
    { a: 2, b: -0 },
    { b: -0, a: 2, c: undefined },
    [2, -0, undefined],
  ])
    assert.notEqual(fingerprint(branch), fingerprint(other))
  assert.notEqual(fingerprint([undefined]), fingerprint(Array(1)))
  for (const bad of [
    NaN,
    Infinity,
    Symbol('new'),
    () => 1,
    new Map(),
    new Date(),
    new Uint8Array(2),
    Object.create(null),
    Object.freeze([]),
    { [Symbol('new')]: true },
    Object.defineProperty({}, 'hidden', { value: 1 }),
    {
      get field() {
        throw new Error('never read')
      },
    },
  ])
    assert.equal(fingerprint({ nested: [bad] }), null)
})

test('balance patches only reuse validated scores at unchanged directed seats', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pred-reuse-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const ids = ['kira', 'grux', 'steel']
  const db = { ...source, heroes: new Map(ids.map((id) => [id, source.heroes.get(id)])) }
  const groups = [...buildPool(db, 'profiles')]
  const fight = fightSettings({ seconds: sharedSeconds, minute: 30, peak: true })
  const balance = await balanceKey(db, rulesVersion(resolve(import.meta.dirname, '..')))
  const config = { mode: 'all', groups, fight, balance }
  const engine = createRun(db, config)
  const size = Number(engine.through(BigInt(sharedRounds)))
  const pairs = []
  const scores = Array.from({ length: size }, (_, i) => ({ wins: i % 6, draws: i % 2 }))
  const state = engine.batch(
    engine.start(),
    size,
    (i, j, { wins, draws }) => pairs.push([i, j, wins, draws]),
    scores,
  )
  const file = makeResults(config, engine, state, pairs)
  const input = join(dir, 'release.json')
  const path = join(dir, 'cache.json')
  const text = JSON.stringify(file)
  writeFileSync(input, text)
  const hero = structuredClone(db)
  hero.heroStats.kira.base.health++
  await assert.rejects(createCache(input, digest('wrong'), path, db), /digest/)
  await assert.rejects(createCache(input, digest(text), path, hero), /Balance/)
  assert.equal(existsSync(path), false)
  const sha256 = await createCache(input, digest(text), path, db)
  const cache = { path, sha256 }
  const bytes = readFileSync(path)
  assert.equal(sha256, digest(bytes))
  const frozen = { ...config, groups: structuredClone(engine.frozen()) }
  const same = openCache(structuredClone(db), frozen, cache)
  assert.equal(same(0, 1), undefined)
  assert.equal(same(3, 0), undefined)
  const updated = openCache(hero, frozen, cache)
  const item = structuredClone(db)
  item.itemStats['sky-splitter'].physicalPower++
  const gear = openCache(item, frozen, cache)
  let hits = 0,
    misses = 0
  for (const [i, j, w, d] of pairs) {
    const expected = scoreByte(w, d)
    assert.equal(same(i, j), expected)
    assert.equal(updated(i, j), i % 3 && j % 3 ? expected : undefined)
    if (gear(i, j) === undefined) misses++
    else {
      assert(![i, j].some((k) => file.builds[k][2].includes('sky-splitter')))
      assert.equal(gear(i, j), expected)
      hits++
    }
  }
  assert(hits && misses)
  const moved = structuredClone(frozen)
  const group = moved.groups[0]
  ;[group[0], group[1]] = [group[1], group[0]]
  const shifted = openCache(db, moved, cache)
  assert.equal(shifted(1, 0), undefined)
  assert.equal(shifted(3, 1), undefined)
  assert.equal(shifted(2, 1), same(2, 1))

  await t.test('fresh and cached results are assembled in ordinal order, including zero scores', async () => {
    const first = join(dir, 'opening.json')
    const workers = () => ({
      prepare: () => groups,
      configure() {},
      close() {},
      score: (tasks) =>
        tasks.map(([i, j]) => {
          assert(i % 3 === 0 || j % 3 === 0)
          return scores[roundOffset(3, i, j)]
        }),
    })
    await prepareRounds(first, hero, workers)
    await assert.rejects(
      runCached(
        0,
        1,
        join(dir, 'strict'),
        hero,
        () => assert.fail('never start workers on replay'),
        20,
        first,
        { ...cache, requireAll: true },
      ),
      /expected every score/,
    )
    const result = await runCached(0, 1, dir, hero, workers, 20, first, cache)
    assert.deepEqual(result, { reused: 400, simulated: 800 })
    const part = JSON.parse(readFileSync(join(dir, 'rounds-0.json')))
    assert.deepEqual(
      [...Buffer.from(part.scores, 'base64')],
      scores.slice(0, 1200).map(({ wins, draws }) => scoreByte(wins, draws)),
    )
    const original = join(dir, 'original.json')
    await prepareRounds(original, db, workers)
    const all = await runCached(
      0,
      1,
      join(dir, 'same'),
      db,
      () => assert.fail('all scores already present'),
      20,
      original,
      cache,
    )
    assert.deepEqual(all, { reused: 1200, simulated: 0 })
  })

  await t.test(
    'extensions reuse only unchanged matchups and reproduce a fresh release byte for byte',
    async (t) => {
      const path = (name) => join(dir, name)
      const source = path('round50.json')
      const prepared = path('prepared.json')
      const cachePath = path('extension.json')
      const changed = ([i, j]) => i % 3 === 0 || j % 3 === 0
      // Run all three actual round-41 challengers against each other.
      // Script the remaining outcomes, varying only matchups involving Kira.
      function workers(roster) {
        let duel
        return {
          prepare: () => groups,
          configure(config) {
            duel = duels(roster, config.fight, createRun(roster, config).entrant)
          },
          close() {},
          score: (tasks) =>
            tasks.map(([i, j]) => {
              if (i < 123 && j >= 120) return duel(i, j)
              return { wins: (i + j + Number(roster === hero && changed([i, j]))) % 6, draws: j % 2 }
            }),
        }
      }
      await prepareExtension(input, prepared, 50, db, workers)
      await runExtension(0, 1, path('old'), 50, prepared, db, workers)
      await mergeExtension(path('old'), source, 50, prepared, db)
      const expected = digest(readFileSync(source))
      const extension = { through: 50, prior: input, parent: digest(text) }
      const save = (spec, sha = expected) => createCache(source, sha, cachePath, db, spec)
      await assert.rejects(save({ ...extension, parent: digest('other') }), /input digest/)
      await assert.rejects(save(extension, digest('other')), /input digest/)
      const cache = { path: cachePath, sha256: await save(extension) }
      const saved = JSON.parse(readFileSync(cachePath))
      assert.equal(saved.builds.length, 150)
      assert.equal(Buffer.from(saved.scores, 'base64').length, 2700)
      const lookup = openCache(
        db,
        { ...config, groups: JSON.parse(readFileSync(prepared)).groups },
        cache,
        50,
      )
      assert.equal(lookup(119, 118), undefined)
      assert.equal(lookup(150, 149), undefined)
      assert.equal(lookup(120, 1), Buffer.from(saved.scores, 'base64')[0])
      assert.deepEqual(
        await runCached(0, 1, path('same-50'), db, () => assert.fail(), 50, prepared, {
          ...cache,
          requireAll: true,
        }),
        { reused: 2700, simulated: 0 },
      )
      const current = path('new-parent.json')
      const next = path('new-prepared.json')
      writeFileSync(
        current,
        JSON.stringify({
          ...file,
          balance: await balanceKey(hero, rulesVersion(resolve(import.meta.dirname, '..'))),
        }),
      )
      await prepareExtension(current, next, 50, hero, workers)
      function misses(roster) {
        const pool = workers(roster)
        return {
          ...pool,
          score(tasks) {
            assert.ok(tasks.every(changed))
            return pool.score(tasks)
          },
        }
      }
      const stats = await runCached(0, 1, path('partial'), hero, misses, 50, next, cache)
      assert.deepEqual(stats, { reused: 900, simulated: 1800 })
      await runExtension(0, 1, path('fresh'), 50, next, hero, workers)
      for (const mode of ['partial', 'fresh'])
        await mergeExtension(path(mode), path(`${mode}.json`), 50, next, hero)
      assert.deepEqual(readFileSync(path('partial.json')), readFileSync(path('fresh.json')))
      t.mock.method(console, 'warn', () => {})
      assert.equal(openCache(hero, frozen, cache, 60), undefined)
      truncateSync(cachePath, 0)
      assert.deepEqual(await runCached(0, 1, path('missing'), hero, workers, 50, next, cache), {
        reused: 0,
        simulated: 2700,
      })
    },
  )

  await t.test('missing, corrupt, stale and incomplete caches fall back to scoring', async (t) => {
    t.mock.method(console, 'warn', () => {})
    assert.equal(openCache(db, config), undefined)
    assert.equal(openCache(db, { ...config, mode: 'fit' }, cache), undefined)
    assert.equal(openCache(db, { ...config, fight: { ...fight, seconds: 5 } }, cache), undefined)
    assert.equal(openCache(db, config, { ...cache, path: join(dir, 'missing') }), undefined)
    const saved = JSON.parse(bytes)
    for (const edit of [
      { version: 2 },
      { rules: digest('changed') },
      { heroes: ids.toReversed() },
      { source: null },
      { balance: '' },
      { rounds: sharedRounds - 1 },
      { scenarios: saved.scenarios.toReversed() },
      { builds: saved.builds.slice(1) },
      { builds: ['bad', ...saved.builds.slice(1)] },
      { scores: saved.scores.slice(4) },
      { scores: Buffer.alloc(size, 7).toString('base64') },
      { unknown: 1 },
    ]) {
      const mutated = JSON.stringify({ ...saved, ...edit })
      writeFileSync(path, mutated)
      assert.equal(openCache(db, config, { path, sha256: digest(mutated) }), undefined)
    }
    const first = join(dir, 'original.json')
    const fallback = () => ({
      configure() {},
      close() {},
      score: (tasks) => tasks.map(() => ({ wins: 0, draws: 0 })),
    })
    const actual = await runCached(0, 1, join(dir, 'full'), db, fallback, 20, first, cache)
    assert.deepEqual(actual, { simulated: 1200, reused: 0 })
    truncateSync(path, maxBytes + 1)
    assert.equal(openCache(db, config, cache), undefined)
  })
})
