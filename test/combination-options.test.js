import assert from 'node:assert/strict'
import test from 'node:test'
import { suggestItems } from '../advice.js'
import { extendPairs, pairOptions } from '../build-combinations.js'
import { planBuild } from '../build-plan.js'
import { fightRanks } from '../fight-profile.js'
import { newMatch, player } from '../match.js'
import { db } from '../qa/fight-fixture.js'

const key = (option) => option.player.items.toSorted().join(',')
const loop = ['ashbringer', 'solaris']
const withLoop = (option) => loop.every((id) => option.player.items.includes(id))

test('an enemy build starts with the interaction and reranks every open slot against the opposing lineup', () => {
  const match = newMatch()
  const seat = 8
  const p = { ...player('kira'), role: 'Carry', level: 7, ranks: { alternative: 3 } }
  match.players[seat] = p
  p.items[3] = 'solaris'
  const plan = planBuild(db, match, seat, 'fit')
  // Only the projected enemy team has the anti-healing signal.
  const projected = structuredClone(match)
  projected.players[0] = player('khaimera')
  const before = structuredClone([match, plan, projected])
  const { pairs, candidates } = pairOptions(db, p, plan, undefined, projected, seat)
  const seeded = candidates.find(withLoop)
  assert.ok(seeded)
  assert.ok(seeded.player.items.some((id) => db.items.get(id).tags.includes('antiheal')))
  const actor = {
    ...plan.player,
    level: 18,
    ranks: fightRanks(p, true),
    items: p.items.with(0, 'ashbringer'),
  }
  const check = { ...projected, players: projected.players.with(seat, actor) }
  for (const [slot, id] of actor.items.entries()) {
    if (id) continue
    actor.items[slot] = suggestItems(db, check, seat)[0].entry.id
  }
  assert.deepEqual(seeded.player.items, actor.items)
  assert.ok(candidates.length <= 2 * pairs.length)
  assert.equal(new Set(candidates.map(key)).size, candidates.length)
  for (const candidate of candidates) {
    assert.equal(candidate.player.items[3], 'solaris')
    assert.equal(candidate.player.level, p.level)
    assert.deepEqual(candidate.player.ranks, p.ranks)
  }
  assert.deepEqual([match, plan, projected], before)
})

test('the goal score picks supporting gear for both the rebuild and the insertion', () => {
  const match = newMatch()
  const p = player('kira')
  match.players[0] = p
  const plan = planBuild(db, match, 0, 'fit')
  const wanted = plan.player.items.slice(-3)
  let calls = 0
  const value = ({ items }) => {
    calls++
    return wanted.filter((id) => items.includes(id)).length
  }
  const { candidates, pairs } = pairOptions(db, p, plan, value, match, 0)
  const variants = candidates.filter(withLoop)
  assert.ok(variants.length >= 2)
  for (const candidate of variants.slice(0, 2)) {
    assert.ok(wanted.every((id) => candidate.player.items.includes(id)))
  }
  // At most 4 supporting slots × (8 shortlisted + 6 original) and 15 insertions per pair.
  assert.ok(calls > 0 && calls <= pairs.length * (4 * 14 + 15))
})

test('a recorded interaction is retained and considered once alongside new purchases', () => {
  const m = newMatch()
  const p = player('kira')
  m.players[0] = p
  p.items = ['solaris', 'sky-splitter', 'imperator', 'ashbringer', 'scattershot', '']
  const plan = planBuild(db, m, 0, 'fit')
  const { pairs, candidates } = pairOptions(db, p, plan, undefined, m, 0)
  assert.equal(pairs.filter((pair) => pair.items.every((id) => p.items.includes(id))).length, 1)
  assert.ok(candidates.length > 1)
  assert.equal(new Set(candidates.map(key)).size, candidates.length)
  for (const candidate of candidates)
    assert.deepEqual(candidate.player.items.slice(0, 5), p.items.slice(0, 5))
  const complete = plan.player
  assert.deepEqual(pairOptions(db, complete, plan), { pairs: [], candidates: [] })
})

test('extending a leading combination preserves its successful pair in addition to recorded gear', () => {
  const saved = player('kira')
  saved.items.splice(0, 2, ...loop)
  const lead = ['sky-splitter', 'scattershot']
  const extra = ['terminus', 'imperator']
  const plan = { player: { ...saved, items: [...loop, ...lead, 'equinox', 'lightning-hawk'] } }
  const pairs = [loop, lead, extra].map((items) => ({ items }))
  const variants = extendPairs(db, saved, plan, pairs)
  assert.equal(variants.length, 1)
  assert.deepEqual(variants[0].player.items, [...loop, ...lead, ...extra])
})
