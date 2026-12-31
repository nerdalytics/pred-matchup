import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { fightSettings } from '../match.js'
import { db } from '../qa/fight-fixture.js'
import { isGrowthItem } from '../item-growth.js'
import { rulesVersion } from '../scripts/tournament-version.mjs'
import { loadouts } from '../tournament-loadouts.js'
import { buildPool } from '../tournament-pool.js'
import { createRun } from '../tournament-run.js'
import { fullSpace, inventories } from '../tournament-space.js'
import { balanceKey, checkpoint } from '../tournament-store.js'

const ordinary = ['absolution', 'ashbringer', 'basilisk', 'citadel', 'caustica', 'combustion']
const growth = ['malady', 'alternator', 'soulbinder', 'overlord', 'azure-core', 'resolution']
const shop = (ids) => ({ items: new Map(ids.map((id) => [id, db.items.get(id)])) })

test('only stacking and evolving purchases keep their exact slots in a six-item set', () => {
  for (const [count, expected] of [
    [0, 1n],
    [1, 6n],
    [2, 30n],
    [6, 720n],
  ]) {
    const ids = [...growth.slice(0, count), ...ordinary.slice(count)]
    const index = inventories(shop(ids), 'kira')
    assert.equal(index.length, expected)
    const slots = new Set()
    for (let n = 0n; n < expected; n++) {
      const row = index.at(n)
      assert.deepEqual(row.toSorted(), ids.toSorted())
      assert.equal(index.indexOf(row), n)
      slots.add(
        growth
          .slice(0, count)
          .map((id) => row.indexOf(id))
          .join(),
      )
      // Reverse all ordinary purchases, leaving every growth slot unchanged.
      const plain = row.filter((id) => ordinary.includes(id))
      assert.deepEqual(plain, ordinary.slice(count))
      assert.equal(index.indexOf(row.map((id) => (ordinary.includes(id) ? plain.pop() : id))), n)
    }
    assert.equal(BigInt(slots.size), expected)
    assert.equal(index.at(expected), undefined)
  }
})

test('generation counts every legal item set once and always orders growth purchases first', () => {
  const fixture = shop([...ordinary, ...growth.slice(0, 3), 'cursed-ring', 'cursed-scroll'])
  const original = inventories(fixture, 'kira')
  const grouped = inventories(fixture, 'kira', true)
  // Choose six of eleven items, excluding sets with both cursed alternatives.
  assert.equal(grouped.length, 462n - 126n)
  const seen = new Set()
  for (let rank = 0n; rank < grouped.length; rank++) {
    const items = grouped.at(rank)
    const growth = items.filter(isGrowthItem)
    assert.deepEqual(items.slice(0, growth.length), growth)
    assert.equal(grouped.indexOf(items.toReversed()), rank)
    assert.equal(grouped.indexOf(items), rank)
    const old = original.indexOf(items)
    assert.deepEqual(original.at(old), items)
    seen.add(items.toSorted().join(','))
  }
  assert.equal(BigInt(seen.size), grouped.length)
})

test('different item sets and both cursed alternatives remain distinct, with illegal purchases excluded', () => {
  const base = ordinary.slice(0, 5)
  const cursed = ['cursed-ring', 'cursed-scroll']
  const invalid = ['alchemical-rod', 'alternata', 'obelisk', 'warp-stream']
  const index = inventories(shop([...base, ...cursed, 'malady', ...invalid]), 'phase')
  // Two ordinary sets, plus eleven sets with Malady in any of six slots.
  assert.equal(index.length, 2n + 11n * 6n)
  const seen = new Set()
  for (let n = 0n; n < index.length; n++) {
    const row = index.at(n)
    assert.equal(index.indexOf(row), n)
    assert.equal(new Set(row).size, 6)
    assert.ok(row.filter((id) => cursed.includes(id)).length <= 1)
    assert.ok(!row.some((id) => invalid.includes(id)))
    seen.add([row.indexOf('malady'), ...row.toSorted()].join())
  }
  assert.equal(seen.size, 68)
  for (const id of [...invalid, base[0], 'unknown']) assert.equal(index.indexOf([...base, id]), -1n)
  assert.equal(index.indexOf([...base.slice(1), ...cursed]), -1n)
  assert.equal(index.indexOf(base), -1n)
  assert.equal(index.indexOf([]), -1n)
})

test('the fallback keeps recorded slots and skips all permutations of a reserved build', () => {
  const hero = 'kira'
  const first = [...buildPool(db, 'fit', [hero])][0][0]
  const p = first.player
  const base = ordinary.slice(0, 5)
  p.items = ['malady', ...base]
  const reduced = {
    ...db,
    ...shop([...p.items, p.crest]),
    crestPaths: [{ finals: [p.crest] }],
    eternals: new Map([[p.eternal, {}]]),
    blessings: { eternals: { [p.eternal]: { minor: p.minors.map((id) => [{ id }]) } } },
    augments: { [hero]: [{ id: p.augment }] },
  }
  const reversed = { player: { ...p, items: ['malady', ...base.toReversed()] }, name: 'Early' }
  const second = { player: { ...p, items: [...base, 'malady'] }, name: 'Late' }
  const all = fullSpace(reduced, hero, [reversed, first, second, { player: { ...p, items: [] } }])
  assert.equal(all.length, 6n)
  assert.equal(all.at(0n).name, 'Early')
  assert.deepEqual(all.at(0n).player.items, p.items)
  assert.equal(all.at(1n).name, 'Late')
  assert.equal(all.at(1n).player.items.indexOf('malady'), 5)
  assert.equal(all.at(all.length), undefined)
  const visited = new Set()
  for (let n = 0n; n < all.length; n++) {
    const { player, name } = all.at(n)
    if (n >= 2n) {
      assert.equal(player.items[0], 'malady')
      assert.doesNotMatch(name, /timing/i)
    }
    visited.add([player.role, player.items.indexOf('malady')].join())
  }
  assert.equal(visited.size, 6)
  const manta = fullSpace({ ...reduced, ...shop(['manta-scythe', ...base, p.crest]) }, hero)
  assert.equal(manta.length, 4n)
  for (let n = 0n; n < manta.length; n++) assert.notEqual(manta.at(n).player.role, 'Support')
})

test('the full schedule uses exact integer totals and starts without materializing the roster product', () => {
  const groups = Array.from(db.heroes.keys(), (hero) => [{ player: loadouts(db, hero).at(0) }])
  const run = createRun(db, { groups, mode: 'all', fight: fightSettings() })
  const lengths = groups.map(([e]) => fullSpace(db, e.player.hero).length)
  let pairs = 0n
  for (const [i, n] of lengths.entries()) for (const m of lengths.slice(i + 1)) pairs += m * n
  assert.ok(pairs > BigInt(Number.MAX_SAFE_INTEGER))
  assert.equal(run.total, pairs)
  assert.equal(
    run.builds,
    lengths.reduce((a, b) => a + b),
  )
  assert.equal(run.start().rows.length, 0)
  assert.throws(() => createRun(db, { groups: [], mode: 'all' }))
  assert.throws(() => createRun(db, { groups: [], mode: 'saved' }))
})

test('a frozen fit run excludes other heroes and resumes from committed scores', () => {
  const groups = Array.from(buildPool(db, 'fit', ['akeron', 'murdock', 'kira']))
  const config = { groups, mode: 'fit', fight: fightSettings({ seconds: 5 }) }
  const run = createRun(db, config)
  assert.equal(run.builds, 3)
  assert.equal(run.total, 3)
  assert.equal(run.entrant(0).player.hero, 'akeron')
  const first = checkpoint(null, { expected: null, progress: { state: run.start() } })
  const next = checkpoint(first, {
    expected: first.revision,
    progress: { state: run.batch(structuredClone(first.state), 1) },
  })
  assert.equal(first.state.done, 0)
  assert.equal(next.state.done, 1)
  assert.throws(() => checkpoint(next, { expected: first.revision, discard: true }), /Another tab/)
  assert.equal(checkpoint(next, null), next)
  assert.equal(checkpoint(next, { expected: next.revision, discard: true }), null)
  assert.throws(() => checkpoint(null, { expected: next.revision, progress: next }))
  const resumed = createRun(db, structuredClone(config))
  assert.deepEqual(resumed.batch(next.state, 2), run.batch(first.state, 3))
})

test('balance keys cover catalogue maps and simulation code but ignore changing Ranked snapshots', async () => {
  const v = rulesVersion(fileURLToPath(new URL('../', import.meta.url)))
  const input = { heroes: new Map([['kira', { build: 'marksman' }]]), scaling: { kira: [10] } }
  const key = await balanceKey(input, v)
  assert.equal(await balanceKey({ ...input, form: { new: true } }, v), key)
  assert.notEqual(await balanceKey(input, `${v}2`), key)
  assert.notEqual(await balanceKey({ ...input, scaling: { kira: [15] } }, v), key)
  input.heroes.get('kira').build = 'fighter'
  assert.notEqual(await balanceKey(input, v), key)
})
