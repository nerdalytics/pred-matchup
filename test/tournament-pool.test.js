import assert from 'node:assert/strict'
import test from 'node:test'
import { rankingGoals } from '../evolution.js'
import { isGrowthItem } from '../item-growth.js'
import { itemGoals } from '../goal-score.js'
import { profileNames } from '../tournament-profiles.js'
import { buildLabel, goalLabels as rankingLabels } from '../ranking-labels.js'
import { goalLabels } from '../item-goals.js'
import { db } from '../qa/fight-fixture.js'
import { loadouts } from '../tournament-loadouts.js'
import { buildPool } from '../tournament-pool.js'

test('all profile and ranking identifiers have display labels', () => {
  assert.deepEqual(new Set(Object.keys(rankingLabels)), new Set(rankingGoals))
  assert.deepEqual(new Set(Object.keys(goalLabels)), new Set(itemGoals))
  assert.deepEqual(new Set(Object.keys(profileNames)), new Set(['fit', ...itemGoals]))
})

function complete(p) {
  assert.equal(p.level, 18)
  assert.equal(p.hp, 100)
  assert.equal(p.targetHp, 100)
  assert.equal(p.items.length, 6)
  assert.ok(p.items.every((id) => db.items.get(id)?.tier === 'complete'))
  assert.ok(loadouts(db, p.hero).indexOf(p) >= 0)
  assert.deepEqual(p.conditions, {})
}

test('Hero fit yields one neutral build per requested hero independently of Ranked form', () => {
  const form = new Proxy({}, { get: () => assert.fail('Read current Ranked form') })
  const ids = ['gadget', 'akeron']
  const pool = buildPool({ ...db, form }, 'fit', ids)
  for (const id of ids) {
    const rows = pool.next().value
    assert.equal(rows.length, 1)
    const [{ name, player: p }] = rows
    complete(p)
    assert.equal(name, 'Hero fit')
    assert.equal(p.hero, id)
    assert.equal(p.role, db.heroes.get(id).roles[0])
  }
  assert.equal(pool.next().done, true)
})

test('Profiles represents each goal once and does not repeat identical builds', () => {
  const [fit] = [...buildPool(db, 'fit', ['gadget'])][0]
  const [rows] = [...buildPool(db, 'profiles', ['gadget'])]
  const names = rows.flatMap((row) => buildLabel(row.name).split(' · '))
  assert.deepEqual(names.sort(), ['Hero fit', ...Object.values(goalLabels)].sort())
  assert.deepEqual(rows[0].player, fit.player)
  assert.equal(new Set(rows.map(({ player }) => JSON.stringify(player))).size, rows.length)
  for (const { player } of rows) {
    complete(player)
    const stacking = player.items.filter(isGrowthItem)
    assert.deepEqual(player.items.slice(0, stacking.length), stacking)
  }
})

// Force a particular stacking purchase into the inventory. Balance changes
// can legitimately change which six items the unrestricted search selects.
for (const growth of ['soulbinder', 'manta-scythe']) {
  test(`profiles buy ${growth} first and merge ordinary item permutations`, () => {
    const available = new Set([growth, 'megacosm', 'world-breaker', 'oblivion-crown', 'lifebinder', 'orion'])
    const fixture = {
      ...db,
      heroes: new Map([['gadget', db.heroes.get('gadget')]]),
      items: new Map(
        [...db.items].map(([id, item]) => [
          id,
          item.tier !== 'complete' || available.has(id) ? item : { ...item, tier: 'component' },
        ]),
      ),
    }
    const [rows] = [...buildPool(fixture, 'profiles')]
    assert.equal(rows.length, 1)
    assert.equal(rows[0].name.split(' · ').length, 9)
    assert.equal(rows[0].player.items[0], growth)
    assert.deepEqual(new Set(rows[0].player.items), available)
    const incomplete = { ...fixture, items: new Map(fixture.items) }
    incomplete.items.delete('orion')
    assert.throws(() => buildPool(incomplete, 'fit').next(), /six different legal Tier 3/)
  })
}
