import assert from 'node:assert/strict'
import test from 'node:test'
import { isCandidate } from '../advice.js'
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

test('the exhaustive tail starts at different inventories even for heroes with equal catalogue sizes', () => {
  const spaces = [...db.heroes.keys()].map((hero) => fullSpace(db, hero))
  const largest = [...Map.groupBy(spaces, (space) => space.length).values()].sort(
    (a, b) => b.length - a.length,
  )[0]
  const starts = new Set(largest.map((space) => items(space.at(0n))))
  assert.equal(starts.size, largest.length)
})
