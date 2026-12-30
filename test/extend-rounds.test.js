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
  validateExtension,
} from '../scripts/extend-rounds.mjs'
import { fightPool } from '../scripts/fight-pool.mjs'
import { rulesVersion } from '../scripts/tournament-version.mjs'
import { adaptiveRun } from '../tournament-adaptive.js'
import { evolve } from '../tournament-candidates.js'
import { buildPool } from '../tournament-pool.js'
import { roundOffset, scoreByte } from '../tournament-ranges.js'
import { makeResults, maxBytes, readResults } from '../tournament-results.js'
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

// Run a real six-fight matchup between the two new entrants in every
// extension round. Other scores are deterministic and seat-dependent.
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

test('two incremental generations match serial scoring and keep all earlier votes and builds', async (t) => {
  const { path, base, state, pairs, groups } = setup(t)
  const legacy = readFileSync(base)
  const expected = pairs.map(([, , wins, draws]) => scoreByte(wins, draws))
  const parents = structuredClone(state.parents)
  const votes = []
  let field = groups
  let prior = base
  for (const through of [50, 60]) {
    const prepared = path(`prepare-${through}.json`)
    const parts = path(`parts-${through}`)
    const out = path(`result-${through}.json`)
    const start = expected.length
    const seen = new Set()
    let real = 0
    votes.push(state.rows.map(([wins, draws]) => [wins, draws]))
    field = evolve(db, field, state.rows)
    await prepareExtension(prior, prepared, through, db, profiles)
    const manifest = json(prepared)
    assert.deepEqual(manifest.groups, JSON.parse(JSON.stringify(field)))
    assert.deepEqual(manifest.parents, parents)
    assert.deepEqual(manifest.extensionVotes, votes)
    assert.deepEqual(manifest.rows, state.rows)
    assert.deepEqual(manifest.improvements, state.improvements)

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
    for (const index of [2, 0, 1]) await runExtension(index, 3, parts, through, prepared, db, sampled)
    assert.equal(real, 10)
    assert.equal(seen.size, through ** 2 - start)
    await mergeExtension(parts, out, through, prepared, db)
    const serial = adaptiveRun(db, field, fight, fixture)
    serial.batch(state, seen.size, (i, j, { wins, draws }) => {
      assert.equal(roundOffset(ids.length, i, j), expected.length)
      expected.push(scoreByte(wins, draws))
    })
    const file = json(out)
    assert.equal(file.version, 3)
    assert.equal(file.parent, hash('sha256', readFileSync(prior)))
    assert.deepEqual(file.builds.slice(0, (through - 10) * 2), json(prior).builds)
    assert.deepEqual(readResults(db, file, balance).improvements, state.improvements)
    const verified = await validateExtension(prior, out, through, db, profiles)
    assert.deepEqual(verified.config.groups, manifest.groups)
    assert.deepEqual(verified.state, state)
    assert.deepEqual(verified.state.parents, parents)
    assert.deepEqual(verified.extensionVotes, votes)
    assert.deepEqual(verified.pairs, Uint8Array.from(expected))
    prior = out
  }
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
  truncateSync(path0, maxBytes + 1)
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
