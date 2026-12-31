import assert from 'node:assert/strict'
import { test } from 'node:test'
import { breed, populationSize } from '../evolution-breed.js'
import { growthFirst, isGrowthItem } from '../item-growth.js'
import { player } from '../match.js'
import { db } from '../qa/fight-fixture.js'
import { loadouts } from '../tournament-loadouts.js'
import { heroSeed, inventories } from '../tournament-space.js'
import { buildPool } from '../tournament-pool.js'

const first = ['soulbinder', 'lifebinder', 'oblivion-crown', 'orion', 'megacosm', 'spellbreaker']
const second = ['imperator', 'nuclear-rounds', 'plasma-blade', 'prophecy', 'sky-splitter', 'tainted-rounds']

function parents(hero, role) {
  const gear = inventories(db, hero)
  const draft = loadouts(db, hero, role)
  return [first, second].map((items, i) => ({
    name: i ? 'Runner-up' : 'Leader',
    player: { ...draft.at(i ? draft.length - 1 : 0), items: gear.at(gear.indexOf(items)) },
  }))
}

function check(children, hero, role) {
  const gear = inventories(db, hero)
  const draft = loadouts(db, hero)
  const seen = new Set()
  assert.equal(children.length, 12)
  for (const { player: p } of children) {
    assert.equal(p.hero, hero)
    assert.equal(p.role, role)
    assert.equal(p.level, 18)
    assert.equal(p.potion, player(hero).potion)
    assert.deepEqual(p.conditions, {})
    const rank = gear.indexOf(p.items)
    assert.ok(rank >= 0n)
    assert.deepEqual(p.items, gear.at(rank))
    assert.ok(draft.indexOf(p) >= 0)
    seen.add(`${rank}/${draft.indexOf(p)}`)
  }
  assert.equal(seen.size, populationSize)
}

test('Murdock G4 draws Crest and Exploration directly from his selected role', () => {
  const hero = 'murdock'
  const support = db.crestPaths
    .filter((path) => ['consort-crest', 'guardian-crest'].includes(path.start))
    .flatMap((path) => path.finals)
  for (const role of ['Carry', 'Support']) {
    const [ranked] = buildPool(db, 'fit', [hero], role)
    // This seed previously gave Carry Pygmy Dust on the Crest mutation and
    // Reclamation on a whole-shop explorer.
    const children = breed(db, ranked, 4, heroSeed(hero))
    check(children, hero, role)
    const crest = children.find((c) => c.name === 'G4 · Crest').player.crest
    assert.ok(children.some((c) => c.name === 'G4 · Exploration'))
    if (role === 'Support') assert.equal(crest, 'pygmy-dust')
    else {
      assert.notEqual(crest, ranked[0].player.crest)
      assert.ok(children.every(({ player }) => !support.includes(player.crest)))
    }
  }
})

test('repeating a generation from checkpoint data preserves both elites and every candidate', () => {
  const ranked = parents('gadget', 'Midlane')
  const original = structuredClone(ranked)
  const children = breed(db, ranked, 2, 47)
  check(children, 'gadget', 'Midlane')
  assert.deepEqual(children.slice(0, 2), ranked)
  assert.deepEqual(children, breed(db, JSON.parse(JSON.stringify(original)), 2, 47))
  assert.notDeepEqual(children, breed(db, ranked, 3, 47))
  assert.notDeepEqual(children, breed(db, ranked, 2, 76))
  const reversed = breed(db, ranked.toReversed(), 2, 47)
  assert.deepEqual(reversed.slice(0, 2), ranked.toReversed())
  assert.notDeepEqual(reversed.slice(2), children.slice(2))
  children[0].player.minors.pop()
  children[1].player.items.pop()
  assert.deepEqual(ranked, original)
})

test('draft experiments change one factor at a time and switch both blessings with their Eternal', () => {
  const ranked = parents('gadget', 'Support')
  const children = breed(db, ranked, 2, 22)
  check(children, 'gadget', 'Support')
  const leader = ranked[0].player
  const get = (label) => children.find((c) => c.name === `G2 · ${label}`).player
  for (const [label, field] of [
    ['Crest', 'crest'],
    ['Augment', 'augment'],
  ]) {
    const p = get(label)
    assert.notEqual(p[field], leader[field])
    assert.deepEqual({ ...p, [field]: leader[field] }, leader)
  }
  for (const slot of [0, 1]) {
    const p = get(`Blessing ${slot + 1}`)
    assert.notEqual(p.minors[slot], leader.minors[slot])
    assert.deepEqual({ ...p, minors: p.minors.with(slot, leader.minors[slot]) }, leader)
  }
  const p = get('Eternal')
  assert.notEqual(p.eternal, leader.eternal)
  for (const [i, group] of db.blessings.eternals[p.eternal].minor.entries())
    assert.ok(group.some((entry) => entry.id === p.minors[i]))
  assert.deepEqual({ ...p, eternal: leader.eternal, minors: leader.minors }, leader)
})

test('item swaps, purchase timing, parent crossover and whole-shop exploration remain distinct', () => {
  const ranked = parents('kira', 'Carry')
  const children = breed(db, ranked, 2, 42)
  const [a, b] = ranked.map((c) => c.player)
  const get = (label) => children.find((c) => c.name === `G2 · ${label}`).player
  for (const [label, count] of [
    ['One item', 1],
    ['Two items', 2],
  ]) {
    const p = get(label)
    assert.equal(p.items.filter((id) => !a.items.includes(id)).length, count)
    assert.deepEqual({ ...p, items: a.items }, a)
  }
  const timing = get('Purchase timing')
  assert.notEqual(timing.items.indexOf('soulbinder'), a.items.indexOf('soulbinder'))
  assert.deepEqual(timing.items.toSorted(), a.items.toSorted())
  const cross = get('Crossover')
  assert.equal(cross.items.filter((id) => a.items.includes(id)).length, 3)
  assert.equal(cross.items.filter((id) => b.items.includes(id)).length, 3)
  assert.equal(cross.eternal, b.eternal)
  assert.deepEqual(cross.minors, b.minors)
  assert.equal(cross.augment, a.augment)
  assert.ok(get('Exploration').items.some((id) => !a.items.includes(id) && !b.items.includes(id)))
})

test('new mutations move growth purchases forward while preserving elites and deliberate timing', () => {
  const ranked = parents('grim-exe', 'Carry')
  const items = ['scattershot', 'ruination', 'tainted-rounds', 'equinox', 'imperator', 'manta-scythe']
  ranked[0].player.items = items
  const original = structuredClone(ranked)
  const old = breed(db, ranked, 4, 42, false)
  const children = breed(db, ranked, 4, 42)
  check(children, 'grim-exe', 'Carry')
  assert.deepEqual(ranked, original)
  assert.deepEqual(children.slice(0, 2), original)
  const timing = children.find((row) => row.name === 'G4 · Purchase timing')
  assert.equal(timing.player.items[2], 'manta-scythe')
  for (const [i, child] of children.entries()) {
    if (i < 2 || child === timing) continue
    assert.deepEqual(child.player.items, growthFirst(old[i].player.items), child.name)
  }
  // A previous challenger already tried this placement. Find another slot.
  const retry = breed(db, [...ranked, timing], 4, 42)
  check(retry, 'grim-exe', 'Carry')
  const alternative = retry.find((row) => row.name === timing.name)
  assert.notDeepEqual(alternative.player.items, timing.player.items)
  assert.deepEqual(alternative.player.items.toSorted(), items.toSorted())
})

test('stacking and evolving purchases retain their relative order, including mana components', () => {
  const items = Object.freeze(['imperator', 'alternator', 'equinox', 'soul-chalice', 'manta-scythe', 'orion'])
  assert.deepEqual(growthFirst(items), [
    'alternator',
    'soul-chalice',
    'manta-scythe',
    'imperator',
    'equinox',
    'orion',
  ])
})

test('a single non-stacking parent can evolve and every generation respects special item and role rules', () => {
  let generation = parents('phase', 'Jungle').slice(1)
  assert.ok(!generation[0].player.items.some(isGrowthItem))
  for (let n = 2; n < 10; n++) {
    generation = breed(db, generation, n, 0)
    check(generation, 'phase', 'Jungle')
    assert.ok(generation.some((c) => c.player.items.some(isGrowthItem)))
    assert.ok(generation.every((c) => !c.player.items.includes('warp-stream')))
    generation = generation.toReversed()
  }
  assert.throws(() => breed(db, [...generation, ...parents('phase', 'Support')], 10, 0), /one hero and role/)
})
