import assert from 'node:assert/strict'
import test from 'node:test'
import { breed } from '../evolution-breed.js'
import { evolutionProfile } from '../evolution-fights.js'
import { purchaseOrder } from '../item-growth.js'
import { newMatch, player } from '../match.js'
import { affordableFirst, purchaseCosts } from '../purchase-costs.js'
import { db } from '../qa/fight-fixture.js'
import { loadouts } from '../tournament-loadouts.js'
import { inventories } from '../tournament-space.js'

const grim = ['imperator', 'lightning-hawk', 'necrosis', 'plasma-blade', 'syonic-echo', 'tainted-rounds']
const ordered = ['lightning-hawk', 'plasma-blade', 'syonic-echo', 'tainted-rounds', 'necrosis', 'imperator']

test('nested upgrades count only their fees and repeated components cost gold every time', () => {
  const crown = purchaseCosts(db, 'oblivion-crown')
  assert.deepEqual(crown.steps, [
    { id: 'potent-staff', cost: 1150, fee: false },
    { id: 'potent-staff', cost: 1150, fee: false },
    { id: 'oblivion-crown', cost: 1150, fee: true },
  ])
  assert.equal(crown.first, 1150)
  assert.equal(crown.weighted, 1150)
  const sword = purchaseCosts(db, 'imperator')
  assert.deepEqual(
    sword.steps.map((s) => s.cost),
    [350, 450, 450, 1200, 950],
  )
  assert.equal(sword.first, 350)
  assert.equal(sword.largest, 1200)
  assert.equal(sword.total, 3400)
  assert.equal(sword.weighted, (350 ** 2 + 450 ** 2 * 2 + 1200 ** 2 + 950 ** 2) / 3400)
  const ids = [...db.items.values()]
    .filter((item) => item.tier === 'complete' && !item.evolvesFrom)
    .map((item) => item.id)
  for (const id of ids) {
    const costs = purchaseCosts(db, id)
    assert.equal(costs.total, db.items.get(id).cost, id)
    assert.ok(costs.first > 0 && costs.weighted <= costs.largest, id)
  }
  assert.equal(affordableFirst(db, ids).at(-1), 'oblivion-crown')
})

test('expensive indivisible payments matter at any tier, even with equal first and total prices', () => {
  const mock = {
    items: new Map([
      ['leaf', { cost: 350 }],
      ['single', { cost: 1150 }],
      ['easy', { cost: 1850 }],
      ['hard', { cost: 1850 }],
      ['copy', { cost: 1850 }],
    ]),
    recipes: {
      leaf: { tier: 1, parts: [], fee: 0 },
      single: { tier: 2, parts: [], fee: 0 },
      easy: { tier: 3, parts: ['leaf', 'leaf', 'leaf', 'leaf'], fee: 450 },
      copy: { tier: 3, parts: ['leaf', 'leaf', 'leaf', 'leaf'], fee: 450 },
      hard: { tier: 3, parts: ['single', 'leaf'], fee: 350 },
    },
  }
  assert.deepEqual(affordableFirst(mock, ['hard', 'unpriced', 'easy', 'copy']), [
    'easy',
    'unpriced',
    'copy',
    'hard',
  ])
  assert.deepEqual(affordableFirst(mock, ['copy', 'easy']), ['copy', 'easy'])
  assert.equal(purchaseCosts(mock, 'hard').first, 350)
  assert.equal(purchaseCosts(mock, 'hard').largest, 1150)
  const incomplete = { ...mock, items: new Map(mock.items) }
  incomplete.items.delete('single')
  assert.equal(purchaseCosts(incomplete, 'hard'), undefined)
  assert.equal(purchaseCosts(db, 'potent-staff'), undefined)
})

test('Grim buys in smaller steps in both quick and tournament builds before the early fights', () => {
  const hero = 'grim-exe'
  const m = newMatch()
  m.players[0] = player(hero)
  const plan = { player: { ...m.players[0], items: grim }, reasons: { ...grim } }
  const sorted = purchaseOrder(db, m, 0, plan)
  assert.deepEqual(sorted.player.items, ordered)
  assert.deepEqual(Object.values(sorted.reasons), ordered)
  assert.equal(purchaseOrder(db, m, 0, sorted), sorted)
  const gear = inventories(db, hero)
  const rank = gear.indexOf(grim)
  const items = gear.at(rank)
  assert.deepEqual(items, ordered)
  assert.equal(gear.indexOf(items), rank)
  assert.equal(gear.indexOf(items.toReversed()), rank)
  const p = { ...loadouts(db, hero).at(0), items }
  assert.deepEqual(evolutionProfile(db, p, 'early').p.items.filter(Boolean), ordered.slice(0, 1))
  assert.deepEqual(evolutionProfile(db, p, 'behind').p.items.filter(Boolean), ordered.slice(0, 4))
  assert.deepEqual(evolutionProfile(db, p, 'late').p.items.toSorted(), grim.toSorted())
})

test('an earned purchase stays fixed and stacking precedence survives cheaper recipes on either side', () => {
  for (const seat of [0, 5]) {
    const m = newMatch()
    m.players[seat] = { ...player('gadget'), role: 'Midlane', conditions: { farseer: 0 } }
    m.role = 'Midlane'
    m.players[seat].items[1] = 'imperator'
    const items = ['oblivion-crown', 'imperator', 'orion', 'soulbinder', 'megacosm', 'spellbreaker']
    const input = { player: { ...m.players[seat], items }, reasons: { ...items } }
    const before = structuredClone(input)
    const rushed = purchaseOrder(db, m, seat, input)
    assert.equal(rushed.player.items[0], 'soulbinder')
    assert.equal(rushed.player.items[1], 'imperator')
    assert.equal(rushed.player.items.at(-1), 'oblivion-crown')
    assert.equal(rushed.player.conditions.farseer, 0)
    const timed = purchaseOrder(db, m, seat, input, true)
    assert.equal(timed.player.items[1], 'imperator')
    assert.equal(timed.player.items[3], 'soulbinder')
    assert.equal(timed.player.items.at(-1), 'oblivion-crown')
    assert.deepEqual(Object.values(timed.reasons), timed.player.items)
    assert.deepEqual(input, before)
    const gear = inventories(db, 'gadget')
    const tourney = gear.at(gear.indexOf(items))
    assert.equal(tourney[3], 'soulbinder')
    assert.equal(tourney.at(-1), 'oblivion-crown')
    assert.equal(tourney.at(-2), 'imperator')
  }
})

test('changing only the ordinary order does not change the seeded mutation choices', () => {
  const hero = 'grim-exe'
  const parents = [grim, ['malady', 'oblivion-crown', 'spellbreaker', 'prophecy', 'orion', 'megacosm']]
  const drafts = loadouts(db, hero)
  const generation = (shop) => {
    const gear = inventories(shop, hero)
    const ranked = parents.map((items, i) => ({
      name: String(i),
      player: { ...drafts.at(i), role: 'Carry', items: gear.at(gear.indexOf(items)) },
    }))
    return breed(shop, ranked, 2, 47).map(({ name, player }) => [
      name,
      gear.indexOf(player.items),
      player.augment,
      player.crest,
    ])
  }
  assert.deepEqual(generation(db), generation({ ...db, recipes: {} }))
})
