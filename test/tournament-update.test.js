import assert from 'node:assert/strict'
import test from 'node:test'
import { checkpoint } from '../tournament-store.js'
import { sharedUpdate, updateDepth } from '../tournament-update.js'

const engine = { through: (depth) => 3n * depth * depth }
function shared(rounds) {
  const depth = BigInt(rounds)
  const done = engine.through(depth)
  const groups = ['kira', 'steel', 'grux'].map((hero) =>
    Array.from({ length: Math.min(60, rounds) }, (_, i) => ({ player: { hero, items: [String(i)] } })),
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

test('every untouched shared prefix appends only the new bytes, including legacy saves and round 61', async () => {
  for (const start of [40, 50, 60]) {
    const prior = shared(start)
    const { manifest, progress } = saved(prior)
    delete manifest.sharedDepth
    assert.equal(updateDepth(manifest, progress, engine), start)
    const chunks = [prior.pairs.slice(0, 4800), prior.pairs.slice(4800)].filter((chunk) => chunk.length)
    for (const end of [50, 60, 61].filter((depth) => depth > start)) {
      const next = { ...shared(end), prior }
      const change = await sharedUpdate(manifest, progress, next, async (write, revision) => {
        assert.equal(write, undefined)
        assert.equal(revision, progress.revision)
        return chunks
      })
      assert.equal(change.ready.sharedDepth, end)
      assert.equal(change.ready.groups[0].length, Math.min(end, 60))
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
  const current = saved(shared(61))
  assert.equal(updateDepth(current.manifest, current.progress, engine), undefined)
})

test('conflicting build identities, standings or score bytes cannot replace a save', async () => {
  const prior = shared(50)
  const next = { ...shared(61), prior }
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
