import assert from 'node:assert/strict'
import test from 'node:test'
import { isCandidate } from '../advice.js'
import { isGrowthItem } from '../item-growth.js'
import { db } from '../qa/fight-fixture.js'
import { evolve, explore } from '../tournament-candidates.js'
import { buildPool } from '../tournament-pool.js'
import { fullSpace } from '../tournament-space.js'

const ids = ['grim-exe', 'kira', 'phase']
const profiles = [...buildPool(db, 'profiles', ids)]
const items = (entry) => entry.player.items.toSorted().join(',')

test('exploration uses hero interactions, preserves profiles and adds distinct inventories', () => {
  const opening = structuredClone(profiles)
  const groups = explore(db, opening)
  assert.deepEqual(opening, profiles)
  assert.deepEqual(explore(db, profiles.toReversed()), groups.toReversed())
  for (const [i, group] of groups.entries()) {
    assert.equal(group.length, 20)
    const start = opening[i].length
    assert.deepEqual(group.slice(0, start), profiles[i])
    const seen = new Set(group.slice(0, start).map(items))
    for (const row of group.slice(start)) {
      assert.ok(!seen.has(items(row)))
      seen.add(items(row))
      assert.equal(row.player.hero, ids[i])
      assert.equal(row.player.role, opening[i][0].player.role)
    }
    assert.equal(fullSpace(db, ids[i], group).prefix, 20)
  }
  for (const [i, pair] of [
    [0, ['imperator', 'plasma-blade']],
    [1, ['ashbringer', 'solaris']],
  ]) {
    assert.ok(
      groups[i].slice(profiles[i].length).some(({ player }) => pair.every((id) => player.items.includes(id))),
    )
  }
  for (const { player } of groups[2].slice(profiles[2].length)) {
    assert.ok(!player.items.includes('warp-stream'))
    assert.ok(!player.items.includes('manta-scythe'))
  }
})

test('mages test magical lifesteal on the Hero fit draft without displacing profiles or synergies', () => {
  const opening = [...buildPool(db, 'profiles', ['countess', 'gadget'])]
  const groups = explore(db, opening)
  const seeded = ({ name }) => name.endsWith(' · Magical lifesteal')
  assert.deepEqual(explore(db, opening.toReversed()), groups.toReversed())
  assert.deepEqual(explore(db, groups), groups)
  assert.ok(!explore(db, opening, false).flat().some(seeded))
  assert.ok(!explore(db, profiles).flat().some(seeded))
  for (const [i, group] of groups.entries()) {
    const fit = opening[i][0].player
    assert.deepEqual(group.slice(0, opening[i].length), opening[i])
    assert.equal(group.filter(({ name }) => name.endsWith(' · Synergy')).length, 8)
    assert.equal(group.length, 20)
    assert.equal(new Set(group.map(items)).size, 20)
    assert.equal(fullSpace(db, fit.hero, group).prefix, 20)
    for (const { player } of group.filter(seeded)) {
      assert.deepEqual({ ...player, items: fit.items }, fit)
      const buyer = { ...player, items: [] }
      for (const id of player.items) {
        assert.ok(isCandidate(db, buyer, db.items.get(id)), id)
        buyer.items.push(id)
      }
      const growth = player.items.filter(isGrowthItem)
      assert.deepEqual(player.items.slice(0, growth.length), growth)
    }
  }
  const [countess, gadget] = groups
  const [single, double] = countess.filter(seeded)
  const expected = countess[0].player.items.map((id) => (id === 'plasma-blade' ? 'lifebinder' : id))
  assert.deepEqual(new Set(single.player.items), new Set(expected))
  for (const id of ['lifebinder', 'overseer']) assert.ok(double.player.items.includes(id))
  // Gadget's Hero fit already owns Lifebinder. Keep the spare slot for exploration.
  assert.ok(gadget[0].player.items.includes('lifebinder'))
  assert.equal(gadget.filter(seeded).length, 1)
  assert.ok(gadget.find(seeded).player.items.includes('overseer'))
})

test('two generations select champions by their own scores and never re-enter old challengers', () => {
  const opening = explore(db, profiles)
  const original = structuredClone(opening)
  const votes = Array.from({ length: 20 * ids.length }, () => [0, 0])
  votes[0] = [1, 0]
  votes[12 * ids.length] = [0, 3]
  votes[10 * ids.length + 1] = [2, 0]
  const first = evolve(db, opening, votes)
  assert.deepEqual(opening, original)
  assert.deepEqual(evolve(db, structuredClone(opening), votes), first)
  for (const [i, lead] of [12, 10, 0].entries()) {
    const group = first[i]
    assert.equal(group.length, 30)
    assert.deepEqual(group.slice(0, 20), original[i])
    const leader = original[i][lead].player
    const changes = group.slice(20)
    for (const name of ['Crest', 'Eternal', 'Blessing 1', 'Blessing 2', 'Augment']) {
      const row = changes.find((entry) => entry.name.endsWith(`G1 · ${name}`))
      assert.deepEqual(row.player.items, leader.items)
    }
    assert.ok(changes.some((entry) => entry.name.endsWith('G1 · Crossover')))
  }
  const scores = votes.concat(Array(10 * ids.length).fill([0, 0]))
  scores[20 * ids.length] = [3, 0]
  const final = evolve(db, first, scores)
  assert.deepEqual(
    final[0].find((row) => row.name.endsWith('G2 · Crest')).player.items,
    first[0][20].player.items,
  )
  for (const [i, group] of final.entries()) {
    assert.equal(group.length, 40)
    assert.deepEqual(group.slice(0, 30), first[i])
    for (const { player } of group.slice(20)) {
      const empty = { ...player, items: [] }
      assert.ok(player.items.every((id) => isCandidate(db, empty, db.items.get(id))))
      if (player.role === 'Support') assert.ok(!player.items.includes('manta-scythe'))
    }
    const space = fullSpace(db, ids[i], group)
    assert.equal(space.prefix, 40)
    const players = new Set()
    for (let n = 0n; n < 60n; n++) players.add(JSON.stringify(space.at(n).player))
    assert.equal(players.size, 60)
  }
})

test('later generations keep scored slots and rank eligible parents by original round and role', () => {
  const votes = (rounds) => Array(rounds * ids.length).fill([0, 0])
  let groups = explore(db, profiles)
  for (let depth = 20; depth < 60; depth += 10) groups = evolve(db, groups, votes(depth))
  const fifth = evolve(db, groups, votes(60))
  const sixth = evolve(db, fifth, votes(70))
  for (const [i, group] of sixth.entries()) {
    assert.deepEqual(group.slice(0, 60), groups[i])
    assert.equal(fullSpace(db, ids[i], group).prefix, 80)
    assert.match(group[60].name, /^Round 61 · G5 · /)
    assert.match(group[79].name, /^Round 80 · G6 · /)
  }

  // Model an old search where the first 14 tail rounds all outscore the
  // best eligible parent at round 75. Phase's support build cannot farm Manta.
  const mixed = groups.map((group, i) => {
    const tail = group
      .slice(0, 14)
      .map(({ name, player }) => ({ name, player: { ...player, role: 'Jungle', crest: 'pacifier' } }))
    const p = group[0].player
    if (p.role === 'Support') tail[0].player = { ...p, items: p.items.with(0, 'manta-scythe') }
    return group.concat(tail, fifth[i][60])
  })
  const scores = votes(75)
  scores.fill([100, 0], 60 * ids.length)
  scores.fill([99, 0], 74 * ids.length)
  assert.throws(() => evolve(db, mixed, scores), /generation/)
  assert.throws(() => evolve(db, mixed, scores.slice(1), true, 5), /complete round/)
  const extended = evolve(db, mixed, scores, true, 5)
  for (const [i, group] of extended.entries()) {
    assert.deepEqual(group.slice(0, 75), mixed[i])
    assert.equal(fullSpace(db, ids[i], group).prefix, 85)
    const children = group.slice(75)
    assert.match(children[0].name, /^Round 76 · G5 · /)
    assert.ok(children.every(({ player }) => player.role === group[0].player.role))
    const crest = children.find(({ name }) => name.endsWith('G5 · Crest'))
    assert.deepEqual(crest.player.items, group[74].player.items)
  }
})

test('new suggestions move stackers forward while previous schedules keep their original slots', () => {
  const votes = Array(20 * ids.length).fill([0, 0])
  votes[ids.length + 1] = [2, 0]
  const old = evolve(db, explore(db, profiles, false), votes, false)
  const current = evolve(db, explore(db, profiles), votes)
  // Phase's synergy purchase and Kira's crossover both arrived in late slots.
  assert.equal(old[2][10].player.items[5], 'soulbinder')
  assert.equal(current[2][10].player.items[0], 'soulbinder')
  assert.equal(old[1][28].player.items[2], 'manta-scythe')
  assert.equal(current[1][28].player.items[0], 'manta-scythe')
  assert.deepEqual(current[1][27], old[1][27])
  assert.match(current[1][27].name, /Purchase timing/)
  assert.equal(current[1][27].player.items[1], 'manta-scythe')
  for (const { name, player } of current.flat()) {
    if (name.endsWith('Purchase timing')) continue
    const growth = player.items.filter(isGrowthItem)
    assert.deepEqual(player.items.slice(0, growth.length), growth, name)
  }
})

test('the exhaustive tail starts at different inventories even for heroes with equal catalogue sizes', () => {
  const spaces = [...db.heroes.keys()].map((hero) => fullSpace(db, hero))
  const largest = [...Map.groupBy(spaces, (space) => space.length).values()].sort(
    (a, b) => b.length - a.length,
  )[0]
  const starts = new Set(largest.map((space) => items(space.at(0n))))
  assert.equal(starts.size, largest.length)
})
