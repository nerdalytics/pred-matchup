import assert from 'node:assert/strict'
import test from 'node:test'
import { growthFirst } from '../item-growth.js'
import { fightSettings } from '../match-rules.js'
import { db } from '../qa/fight-fixture.js'
import { adaptiveRun } from '../tournament-adaptive.js'
import { extensionDepths, sharedRounds } from '../tournament-depths.js'
import { buildPool } from '../tournament-pool.js'
import { createRun } from '../tournament-run.js'
import { checkpoint } from '../tournament-store.js'
import { sharedUpdate, updateDepth, upgradePurchases } from '../tournament-update.js'

test('the purchase update keeps started rounds intact and reserves their exact orders on resume', () => {
  const balance = 'b11dff693be23b134a29363b17e7db970e25017e65cc9febe22bf6bb2549705f'
  const current = '82cffaffefa443eb3174cd6b921c848e2e0c4297eccc45a50ed240e21ccb1a50'
  const groups = [...buildPool(db, 'profiles', ['grim-exe', 'twinblast'])]
  const fight = fightSettings({ seconds: 20, minute: 30, peak: true })
  const manifest = { balance, groups, fight, mode: 'all' }
  const old = adaptiveRun(db, groups, fight, undefined, false)
  const state = old.start()
  const advance = (n) => old.batch(state, n, undefined, Array(n).fill({ wins: 3, draws: 0 }))
  for (const depth of [20, 33, 72]) {
    advance(depth ** 2 + 1 - Number(state.done))
    const before = structuredClone(state)
    const ready = upgradePurchases(db, manifest, state, current)
    assert.equal(ready.balance, current)
    const resumed = createRun(db, structuredClone(ready))
    resumed.validate(state)
    assert.deepEqual(state, before)
    for (let i = 0; i < (depth + 1) * groups.length; i++) assert.deepEqual(resumed.entrant(i), old.entrant(i))
    if (depth === 72) {
      assert.equal(ready.groups[0].length, 73)
      const seen = new Set()
      for (let i = 0; i < 100 * groups.length; i++) {
        const { player } = resumed.entrant(i)
        if (i >= 73 * groups.length) assert.deepEqual(player.items, growthFirst(player.items))
        seen.add(JSON.stringify(player))
      }
      assert.equal(seen.size, 100 * groups.length)
    }
    assert.equal(upgradePurchases(db, ready, state, current), ready)
    assert.equal(upgradePurchases(db, manifest, state, 'unrelated'), manifest)
  }
})

const engine = { through: (depth) => 3n * depth * depth }
function shared(rounds) {
  const depth = BigInt(rounds)
  const done = engine.through(depth)
  const groups = ['kira', 'steel', 'grux'].map((hero) =>
    Array.from({ length: rounds }, (_, i) => ({ player: { hero, items: [String(i)] } })),
  )
  return {
    ready: {
      mode: 'all',
      balance: 'current',
      shared: true,
      groups,
      fight: { seconds: 20 },
      total: 100000n,
      builds: 600n,
      fightsPerPair: 6,
      ...(rounds > 40 ? { sharedDepth: rounds } : {}),
    },
    state: { depth, done, parents: [[1]], improvements: [{ round: 1, gains: [] }], rows: [[1, 2]] },
    pairs: Uint8Array.from({ length: Number(done) }, (_, i) => i % 6),
    reused: Number(done),
  }
}

function saved(prior) {
  const { ready: manifest, state, reused } = structuredClone(prior)
  return { manifest, progress: { state, reused, revision: 'original' } }
}

test('every untouched shared prefix appends only the new bytes through round 100', async () => {
  for (const start of [sharedRounds, ...extensionDepths.slice(0, -1)]) {
    const prior = shared(start)
    const { manifest, progress } = saved(prior)
    delete manifest.sharedDepth
    assert.equal(updateDepth(manifest, progress, engine), start)
    const chunks = [prior.pairs.slice(0, 4800), prior.pairs.slice(4800)].filter((chunk) => chunk.length)
    for (const end of extensionDepths.filter((depth) => depth > start)) {
      const next = { ...shared(end), prior }
      const change = await sharedUpdate(manifest, progress, next, async (write, revision) => {
        assert.equal(write, undefined)
        assert.equal(revision, progress.revision)
        return chunks
      })
      assert.equal(change.ready.sharedDepth, end)
      assert.equal(change.ready.groups[0].length, end)
      assert.equal(change.reused, next.pairs.length)
      assert.deepEqual(change.pairs, next.pairs.slice(prior.pairs.length))
      const save = {
        expected: progress.revision,
        progress: { state: change.state, reused: change.reused },
        pairs: change.pairs,
      }
      assert.equal(checkpoint(progress, save).state.done, next.state.done)
      assert.throws(() => checkpoint({ ...progress, revision: 'newer' }, save), /Another tab/)
    }
  }
})

test('skip locally played, incompatible and already current runs before checking for updates', () => {
  const { manifest, progress } = saved(shared(40))
  for (const edit of [
    { shared: false },
    { mode: 'profiles' },
    { fight: { seconds: 5 } },
    { sharedDepth: 50 },
  ])
    assert.equal(updateDepth({ ...manifest, ...edit }, progress, engine), undefined)
  const { state } = progress
  for (const edit of [
    { reused: 1 },
    { revision: null },
    { state: { ...state, done: state.done + 1n }, reused: progress.reused + 1 },
    { state: shared(50).state, reused: 7500 },
  ])
    assert.equal(updateDepth(manifest, { ...progress, ...edit }, engine), undefined)
  for (const depth of [61, 100, 110]) {
    const current = saved(shared(depth))
    assert.equal(updateDepth(current.manifest, current.progress, engine), undefined)
  }
})

test('conflicting build identities, standings or score bytes cannot replace a save', async () => {
  const prior = shared(50)
  const next = { ...shared(100), prior }
  for (const edit of [
    ({ manifest: m }) => {
      m.groups[0][0].player.items[0] = 'other'
    },
    ({ manifest: m }) => {
      m.balance = 'other'
    },
    ({ manifest: m }) => {
      m.total++
    },
    ({ manifest: m }) => {
      m.fight.seconds++
    },
    ({ progress: p }) => {
      p.state.parents[0][0]++
    },
    ({ progress: p }) => {
      p.state.rows[0][0]++
    },
    ({ progress: p }) => {
      p.state.improvements.pop()
    },
  ]) {
    const { manifest, progress } = saved(prior)
    edit({ manifest, progress })
    assert.equal(
      await sharedUpdate(manifest, progress, next, () => assert.fail('read divergent save')),
      undefined,
    )
  }
  const { manifest, progress } = saved(prior)
  for (const chunks of [[prior.pairs.with(-1, 17)], [prior.pairs.slice(1)], [[1, 2, 3, 4]]]) {
    assert.equal(await sharedUpdate(manifest, progress, next, () => chunks), undefined)
  }
  await assert.rejects(
    sharedUpdate(manifest, progress, next, () => {
      throw new Error('Another tab changed this tournament.')
    }),
    /Another tab/,
  )
})
