import assert from 'node:assert/strict'
import { hash } from 'node:crypto'
import { existsSync, mkdtempDisposableSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fightSettings } from '../match-rules.js'
import { db as source } from '../qa/fight-fixture.js'
import {
  heldOut,
  mergeExtension,
  prepareExtension,
  runExtension,
  supportsExtension,
  validateChain,
  validateExtension,
} from '../scripts/extend-rounds.mjs'
import { fightPool } from '../scripts/fight-pool.mjs'
import { rulesVersion } from '../scripts/tournament-version.mjs'
import { adaptiveRun } from '../tournament-adaptive.js'
import { evolve } from '../tournament-candidates.js'
import { buildPool } from '../tournament-pool.js'
import { roundOffset, scoreByte } from '../tournament-ranges.js'
import { extensionDepths, releaseLimits } from '../tournament-depths.js'
import { makeResults, PackedPairs, readResults } from '../tournament-results.js'
import { createRun } from '../tournament-run.js'
import { balanceKey } from '../tournament-store.js'

const ids = ['steel', 'kira']
const db = { ...source, heroes: new Map(ids.map((id) => [id, source.heroes.get(id)])) }
const balance = await balanceKey(db, rulesVersion(new URL('../', import.meta.url).pathname))
const fight = fightSettings({ seconds: 20, minute: 30, peak: true })
const config = { mode: 'all', balance, fight, groups: [...buildPool(db, 'profiles')] }
const profiles = () => ({
  prepare(mode, roster) {
    assert.equal(mode, 'profiles')
    assert.deepEqual(roster, ids)
    return config.groups
  },
  close() {},
})
const json = (file) => JSON.parse(readFileSync(file))
const write = (file, data) => writeFileSync(file, JSON.stringify(data))

// Simulate the two new entrants against each other in each evolved round.
// Other scores depend on the seats.
function fixture(i, j) {
  if (i >= 80 && Math.floor(i / 2) === Math.floor(j / 2)) return undefined
  return { wins: (5 * i + j) % 6, draws: j % 2 }
}

function setup(t) {
  const temp = mkdtempDisposableSync(join(tmpdir(), 'pred-extend-'))
  t.after(() => temp.remove())
  const path = (name) => join(temp.path, name)
  const base = path('original.json')
  const original = adaptiveRun(db, config.groups, fight, fixture)
  const state = original.start()
  const pairs = []
  original.batch(state, 40 ** 2, (i, j, { wins, draws }) => pairs.push([i, j, wins, draws]), [])
  write(base, makeResults(config, original, state, pairs))
  return { path, base, state, pairs, groups: original.frozen() }
}

test('all sixteen extensions match a serial search and keep earlier builds and scores', async (t) => {
  const { path, base, state, pairs, groups } = setup(t)
  const legacy = readFileSync(base)
  const expected = pairs.map(([, , wins, draws]) => scoreByte(wins, draws))
  const parents = structuredClone(state.parents)
  const votes = []
  let field = groups
  const files = []
  let prior = base
  for (const through of extensionDepths) {
    const prepared = path(`prepare-${through}.json`)
    const parts = path(`parts-${through}`)
    const out = path(`result-${through}.json`)
    const start = expected.length
    const depth = Number(state.depth)
    const seen = new Set()
    let real = 0
    votes.push(state.rows.map(([wins, draws]) => [wins, draws]))
    field = evolve(db, field, state.rows)
    const shard = path(`shard-${through}.json`)
    await prepareExtension(prior, prepared, through, db, profiles, shard)
    assert.equal(json(shard).scores, undefined)
    assert.equal(json(shard).rows, undefined)
    const manifest = json(prepared)
    assert.deepEqual(manifest.groups, JSON.parse(JSON.stringify(field)))
    for (const group of manifest.groups)
      assert.ok(group.at(-1).name.startsWith(`Round ${through} · G${through / 10 - 2} · `))
    assert.deepEqual(manifest.parents, parents)
    assert.deepEqual(manifest.extensionVotes, votes)
    assert.deepEqual(manifest.rows, state.rows)
    assert.deepEqual(manifest.improvements, state.improvements)
    const serial = adaptiveRun(db, field, fight, fixture)
    if (through === 70) {
      const previous = json(path('prepare-60.json')).groups
      assert.deepEqual(
        manifest.groups.map((group) => group.slice(0, 60)),
        previous,
      )
      for (const group of manifest.groups) assert.match(group[60].name, /^Round 61 · G5 · /)
      assert.deepEqual(
        votes.map((set) => set.length),
        [80, 100, 120],
      )
      const changed = path('changed.json')
      alter(changed, manifest, { groups: previous })
      await assert.rejects(runExtension(0, 3, parts, through, changed, db, synthetic), /manifest/)
      const earlier = json(prior)
      earlier.builds[100][7] = 'wrong round 51'
      alter(changed, earlier)
      await assert.rejects(
        prepareExtension(changed, path('invalid.json'), through, db, profiles),
        /preceding tournament builds/,
      )
    }

    const sampled = (db, count) => {
      const pool = fightPool(db, count)
      return {
        ...pool,
        async score(tasks) {
          const fixed = tasks.map(([i, j]) => {
            const offset = roundOffset(ids.length, i, j)
            assert.ok(offset >= start && offset < through ** 2 && !seen.has(offset))
            seen.add(offset)
            return fixture(i, j)
          })
          const scores = await pool.score(tasks.filter((_, i) => !fixed[i]))
          real += scores.length
          let cursor = 0
          return fixed.map((score) => score ?? scores[cursor++])
        },
      }
    }
    // Uneven parts arrive out of order.
    for (const index of [2, 0, 1]) await runExtension(index, 3, parts, through, shard, db, sampled)
    assert.equal(real, 10)
    assert.equal(seen.size, through ** 2 - start)
    await mergeExtension(parts, out, through, prepared, db)
    serial.batch(state, seen.size, (i, j, { wins, draws }) => {
      assert.equal(roundOffset(ids.length, i, j), expected.length)
      expected.push(scoreByte(wins, draws))
    })
    const file = json(out)
    assert.equal(file.version, 3)
    assert.equal(file.parent, hash('sha256', readFileSync(prior)))
    assert.deepEqual(file.builds.slice(0, depth * 2), json(prior).builds)
    assert.deepEqual(readResults(db, file, balance).improvements, state.improvements)
    const verified = await validateExtension(prior, out, through, db, profiles)
    assert.deepEqual(verified.config.groups, manifest.groups)
    assert.deepEqual(verified.state, state)
    assert.deepEqual(verified.state.parents, parents)
    assert.deepEqual(verified.extensionVotes, votes)
    assert.deepEqual(verified.pairs, Uint8Array.from(expected))
    if (through === 200) {
      const resumed = createRun(db, verified.config)
      const end = through * ids.length
      for (let i = end - 4; i < end + 8; i++) assert.deepEqual(resumed.entrant(i), serial.entrant(i))
      assert.deepEqual(
        resumed.tasks(verified.state, 123),
        Array.from(serial.schedule(state, 123), ({ i, j }) => [i, j]),
      )
      const packed = new PackedPairs(serial, [Uint8Array.from(expected)])
      assert.deepEqual(file.builds, makeResults({ ...config, groups: field }, serial, state, packed).builds)
    }
    files.push({ prior, path: out, through })
    prior = out
  }
  let prepared = 0
  const workers = () => {
    prepared++
    return profiles()
  }
  let index = 0
  for await (const result of validateChain(files, db, workers, () => {})) {
    const through = files[index++].through
    assert.equal(result.state.depth, BigInt(through))
    assert.deepEqual(result.pairs, Uint8Array.from(expected.slice(0, through ** 2)))
    assert.deepEqual(result.extensionVotes, votes.slice(0, index))
  }
  assert.equal(index, 16)
  assert.equal(prepared, 1)
  await assert.rejects(Array.fromAsync(validateChain([files[0], files[2]], db, profiles)), /Nonconsecutive/)
  assert.deepEqual(readFileSync(base), legacy)
})

function alter(path, original, changes) {
  const { digest: _, ...data } = original
  Object.assign(data, changes)
  write(path, { ...data, digest: hash('sha256', JSON.stringify(data)) })
}

const synthetic = () => ({
  configure() {},
  score: (tasks) => tasks.map(() => ({ wins: 3, draws: 0 })),
  close() {},
})

test('shards must cover the exact new range of the same frozen field', async (t) => {
  const { path, base } = setup(t)
  const prepared = path('manifest.json')
  const parts = path('shards')
  const out = path('merged.json')
  const run = (index, count, pool = synthetic) => runExtension(index, count, parts, 50, prepared, db, pool)
  const merge = () => mergeExtension(parts, out, 50, prepared, db)
  await prepareExtension(base, prepared, 50, db, profiles)
  await assert.rejects(run(-1, 2), /partition/)
  await assert.rejects(run(0, 1.5), /manifest/)
  await assert.rejects(
    run(0, 2, () => ({ ...synthetic(), score: () => [] })),
    /Incomplete/,
  )
  await assert.rejects(runExtension(0, 2, parts, 60, prepared, db, synthetic), /manifest/)
  await run(0, 2)
  await assert.rejects(merge(), /Mismatched/)
  await run(1, 2)
  const path0 = join(parts, 'extension-0.json')
  const first = json(path0)
  rmSync(path0)
  await assert.rejects(merge(), /consecutive/)
  write(path0, { ...first, scores: first.scores.slice(4) })
  await assert.rejects(merge(), /digest/)
  for (const change of [{ key: 'other' }, { index: 1 }, { start: 0 }, { end: first.end + 1 }]) {
    alter(path0, first, change)
    await assert.rejects(merge(), /Mismatched/)
  }
  alter(path0, first, { scores: first.scores.slice(4) })
  await assert.rejects(merge(), /score count/)
  alter(path0, first, { scores: `////${first.scores.slice(4)}` })
  await assert.rejects(merge(), /Invalid tournament scores/)
  truncateSync(path0, releaseLimits.maxBytes + 1)
  await assert.rejects(merge(), /size limit/)
  assert.equal(existsSync(out), false)
})

test('replay rejects stale parents, noncanonical entrants and shifted or edited prefixes', async (t) => {
  const { path, base } = setup(t)
  const prepared = path('prepared.json')
  const parts = path('parts')
  const out = path('output.json')
  const copy = path('changed.json')
  const prior = json(base)
  const prepare = (through) => prepareExtension(copy, prepared, through, db, profiles)
  await assert.rejects(prepare(45), /Unsupported/)
  await assert.rejects(prepare(61), /Unsupported/)
  write(copy, { ...prior, balance: 'old' })
  await assert.rejects(prepare(50), /preceding/)
  write(copy, { ...prior, pairs: prior.pairs.toReversed() })
  await assert.rejects(prepare(50), /pairing order/)
  prior.builds[0][7] = 'renamed'
  write(copy, prior)
  await assert.rejects(prepare(50), /preceding tournament builds/)
  await prepareExtension(base, prepared, 50, db, profiles)
  await runExtension(0, 1, parts, 50, prepared, db, synthetic)
  await mergeExtension(parts, out, 50, prepared, db)
  const file = json(out)
  const validate = () => validateExtension(base, copy, 50, db, profiles)
  write(copy, { ...file, digest: 'wrong' })
  await assert.rejects(validate(), /digest/)
  alter(copy, file, { parent: 'a'.repeat(64) })
  await assert.rejects(validate(), /parent/)
  const scores = Buffer.from(file.scores, 'base64')
  scores[0] ^= 8
  alter(copy, file, { scores: scores.toString('base64') })
  await assert.rejects(validate(), /changed published scores/)
  file.builds.at(-1)[7] = 'replaced offspring'
  alter(copy, file)
  await assert.rejects(validate(), /extension builds/)
  await assert.rejects(prepare(60), /preceding tournament builds/)
})

test('held-out comparison selects on earlier opponents only and retains the earliest tie', () => {
  const rows = Array.from({ length: 150 }, () => [0, 0])
  const training = new Uint32Array(150)
  training[120] = training[121] = 20
  rows[120] = [70, 0]
  rows[1] = [30, 0]
  rows[121] = [10, 0]
  rows[122] = [100, 0]
  assert.deepEqual(heldOut(rows, training, 3), { better: 1, worse: 1, equal: 1, mean: 100 / 12 })
})

test('rounds 81–200 hold out ten opponent rounds per generation and respect the packed score limit', () => {
  assert.equal(supportsExtension(57, 61), false)
  assert.equal(supportsExtension(57, 210), false)
  for (const [through, limit] of [
    [90, 63],
    [100, 57],
    [110, 57],
    [200, 57],
  ]) {
    assert.equal(supportsExtension(limit, through), true)
    assert.equal(supportsExtension(limit + 1, through), false)
    const rows = Array.from({ length: 2 * through }, () => [0, 0])
    const training = new Uint32Array(rows.length)
    const first = 2 * (through - 10)
    training[first] = 20
    rows[first] = [70, 0]
    assert.deepEqual(heldOut(rows, training, 2), { better: 1, worse: 0, equal: 1, mean: 50 })
    assert.throws(() => heldOut(rows.slice(2), training, 2), /Unsupported/)
  }
})
