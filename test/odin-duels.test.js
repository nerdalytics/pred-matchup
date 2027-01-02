import assert from 'node:assert/strict'
import test from 'node:test'
import { fightSettings } from '../match-rules.js'
import { layout } from '../odin/generate.mjs'
import { certifiedBalance, duelEvaluator, odinDuels, supportsDuel } from '../odin-duels.js'
import { loadDuels, wasmHost } from '../odin-wasm.js'
import { db } from '../qa/fight-fixture.js'
import { fightEvaluator } from '../tournament-evaluator.js'
import { buildPool } from '../tournament-pool.js'

const groups = [...buildPool(db, 'fit', ['adele', 'kira', 'phase'])]
const fight = fightSettings({ seconds: 20, minute: 30, peak: true })
const config = { mode: 'fit', groups, fight }
const shared = { mode: 'endgame', groups }
const submit = (...tasks) => ({ type: 'score', generation: 1, tasks })
const configure = (config) => ({ type: 'configure', generation: 1, config })
const mock = (run) => ({ layout, slot: () => new Float64Array(3 * layout.length), run })

test('only the certified standard level 18 duels use the accelerated scorer', () => {
  assert.equal(supportsDuel(shared), true)
  for (const mode of ['fit', 'profiles', 'all']) assert.equal(supportsDuel({ ...config, mode }), true)
  for (const mode of ['evolution', 'unknown']) assert.equal(supportsDuel({ ...config, mode }), false)
  for (const change of [
    { minute: 10 },
    { terrain: 'cliffs' },
    { peak: false },
    { seconds: 0 },
    { sides: [] },
  ]) {
    assert.equal(supportsDuel({ ...config, fight: { ...fight, ...change } }), false)
  }
})

test('an ineligible run does not fetch Wasm, a broken download leaves JavaScript available', async () => {
  let calls = 0
  const get = async () => {
    calls++
    return new Response('Error', { status: 404 })
  }
  assert.equal(await loadDuels('older-balance', config, get), undefined)
  assert.equal(await loadDuels(certifiedBalance, { mode: 'evolution' }, get), undefined)
  assert.equal(calls, 0)
  assert.equal(await loadDuels(certifiedBalance, config, get), undefined)
  assert.equal(calls, 1)
  assert.equal(
    await loadDuels(certifiedBalance, config, async () => {
      throw new Error('offline')
    }),
    undefined,
  )
  assert.equal(
    await loadDuels(certifiedBalance, config, async () => new Response('invalid bytecode')),
    undefined,
  )
  assert.equal(wasmHost(), undefined)
})

test('both streaming and generic MIME types compile and invalid exports fall back', async () => {
  const header = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])
  for (const type of ['application/wasm', 'application/wasm; charset=binary', 'application/octet-stream']) {
    const module = await loadDuels(certifiedBalance, config, async (url, options) => {
      assert.ok(url.href.endsWith('.wasm'))
      assert.ok(options.signal)
      return new Response(header, { headers: { 'Content-Type': type } })
    })
    assert.ok(module instanceof WebAssembly.Module)
    assert.equal(wasmHost(module), undefined)
  }
})

test('aggregate both initiatives with seat reversal, eviction and double knockouts', () => {
  const trials = []
  const host = mock((a, b, trial, seconds) => {
    const hero = layout.offsets.hero
    const names = groups.map(([entry]) => entry.player.hero)
    for (let i = 0; i < 3; i++) {
      const index = i * layout.length + hero
      assert.notEqual(a[index], b[index])
      assert.ok(
        names.find((name) => layout.ids[name] === a[index]) <
          names.find((name) => layout.ids[name] === b[index]),
      )
    }
    trials.push([trial, seconds])
    const out = new Float64Array(240)
    out[0] = 1
    out[40] = 0.5
    out[41] = 1
    out[80] = 0.5
    return out
  })
  const duel = odinDuels(db, shared, host, 2)
  assert.deepEqual(duel(0, 1, 14), { wins: 1, draws: 2, doubleKOs: 1 })
  assert.deepEqual(duel(2, 1), { wins: 3, draws: 2, doubleKOs: 1 })
  assert.deepEqual(duel(1, 0), { wins: 3, draws: 2, doubleKOs: 1 })
  assert.equal(duel(1, 0, -1), undefined)
  assert.deepEqual(odinDuels(db, config, host, 2)(0, 1), { wins: 1, draws: 2 })
  assert.deepEqual(trials, [
    [14, 0],
    [0, 0],
    [0, 0],
    [0, 20],
  ])
})

test('worker verifies the first score, refuses stale generations and replays faults in JavaScript', () => {
  const slow = fightEvaluator(db)
  const task = submit([0, 1])
  const setup = configure(config)
  slow(setup)
  const expected = slow(task)
  const broken = duelEvaluator(
    db,
    mock(() => undefined),
    2,
    true,
  )
  assert.equal(broken(setup), true)
  assert.deepEqual(broken(task), expected)
  assert.throws(() => broken({ ...task, generation: 2 }), /Unexpected tournament/)
  const corrupt = duelEvaluator(
    db,
    mock(() => {
      const output = new Float64Array(240)
      output[0] = Number(expected[0].wins === 0)
      return output
    }),
    2,
    true,
  )
  corrupt(setup)
  assert.throws(() => corrupt(task), /disagree/)
  const invalid = duelEvaluator(
    db,
    mock(() => Float64Array.of(0.7)),
    2,
  )
  invalid(setup)
  assert.throws(() => invalid(task), /Invalid Odin/)
  const unavailable = duelEvaluator(db)
  unavailable(setup)
  assert.deepEqual(unavailable(task), expected)
})
