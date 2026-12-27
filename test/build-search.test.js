import assert from 'node:assert/strict'
import test from 'node:test'
import { planBuild } from '../build-plan.js'
import { buildChallenges, searchBuild } from '../build-search.js'
import { isCandidate } from '../advice.js'
import { db } from '../qa/fight-fixture.js'
import { laneMatch } from '../qa/lane-match.js'
import { player } from '../match.js'
import { progress } from '../loadout.js'

test('the search compares legal builds in matched fights without overwriting purchases or draft choices', () => {
  const m = laneMatch()
  m.players[0] = {
    ...player('wraith'),
    level: 12,
    crest: 'marksman-crest',
    eternal: 'krix',
    minors: ['bulk', ''],
  }
  m.players[0].items[2] = 'sky-splitter'
  const plan = planBuild(db, m, 0)
  const before = structuredClone([m, plan])
  const updates = []
  const result = searchBuild(db, m, 0, plan, (n) => updates.push(n))
  assert.deepEqual([m, plan], before)
  assert.deepEqual(
    updates,
    updates.toSorted((a, b) => a - b),
  )
  assert.equal(updates[0], 0)
  assert.equal(updates.at(-1), 100)
  const { player: p, search: s } = result
  assert.equal(p.level, 12)
  assert.equal(p.crest, m.players[0].crest)
  assert.deepEqual(result.futureCrest, plan.futureCrest)
  assert.equal(p.eternal, 'krix')
  assert.equal(p.minors[0], 'bulk')
  assert.equal(progress(db, p), 4)
  assert.equal(p.items[2], 'sky-splitter')
  for (const [slot, id] of p.items.entries()) {
    if (slot === 2) continue
    assert.ok(isCandidate(db, { ...p, items: p.items.with(slot, '') }, db.items.get(id)), id)
    assert.ok(result.reasons[slot])
  }
  assert.ok(s.tested > 8 && s.tested <= 18)
  assert.equal(s.trials, 12)
  assert.deepEqual(s.focusSeats, [0, 5])
  assert.equal(s.sampled, 0)
  assert.equal(s.filled, 9)
  for (const key of ['focus', 'team']) {
    assert.ok(s.after[key] >= 0 && s.after[key] <= 100)
    assert.ok(s.after[key] >= s.before[key] - 3)
  }
  if (s.changed) assert.ok(s.after.focus + s.after.team > s.before.focus + s.before.team + 2)
  else assert.deepEqual(p, plan.player)
})

test('custom fights and both scores use the edited side, even if everyone already has a full build', () => {
  const m = laneMatch()
  m.players = m.players.map((_, i) => planBuild(db, m, i).player)
  m.fight.group = { seats: [0, 1, 6], plans: { 6: { target: 0 }, 1: { at: 2 } } }
  const run = (seat) => searchBuild(db, m, seat, planBuild(db, m, seat))
  const enemy = run(6)
  const ally = run(0)
  assert.equal(enemy.search.filled, 0)
  assert.equal(enemy.search.tested, 1)
  assert.equal(enemy.search.changed, false)
  assert.deepEqual(enemy.search.focusSeats, m.fight.group.seats)
  assert.deepEqual(enemy.player, m.players[6])
  for (const key of ['focus', 'team'])
    assert.ok(Math.abs(ally.search.before[key] + enemy.search.before[key] - 100) < 1e-8)
})

test('unknown heroes are sampled without changing a custom group that excludes the subject', () => {
  const m = laneMatch()
  m.players = m.players.map((_, i) => planBuild(db, m, i).player)
  m.players[9] = player()
  m.players[6].augment = ''
  m.fight.group = { seats: [0, 5], plans: { 0: { target: 5 } } }
  const plan = planBuild(db, m, 6)
  const result = searchBuild(db, m, 6, plan)
  assert.deepEqual(result.search.focusSeats, [1, 6])
  assert.deepEqual(m.fight.group.seats, [0, 5])
  assert.deepEqual(result.player.items, m.players[6].items)
  assert.equal(result.search.sampled, 1)
  assert.equal(result.search.filled, 1)
  assert.ok(result.search.tested > 1)
  assert.deepEqual(searchBuild(db, m, 6, plan), result)
})

test('multi-item challengers keep locked slots and explore distinct purchases across the class list', () => {
  const m = laneMatch()
  m.players[2] = { ...player('wraith'), role: 'Midlane', level: 12 }
  m.players[2].items[1] = 'combustion'
  m.players[2].items[4] = 'caustica'
  const original = structuredClone(m)
  const quick = planBuild(db, m, 2)
  const variants = buildChallenges(db, m, 2, quick)
  assert.deepEqual(m, original)
  assert.equal(variants.length, 3)
  assert.ok(
    variants.some(({ player: p }) => p.items.filter((id) => !quick.player.items.includes(id)).length >= 2),
  )
  for (const { player: p } of variants) {
    assert.equal(p.level, 12)
    assert.equal(p.items[1], 'combustion')
    assert.equal(p.items[4], 'caustica')
    for (const [slot, id] of p.items.entries()) {
      assert.ok(isCandidate(db, { ...p, items: p.items.with(slot, '') }, db.items.get(id)), id)
    }
  }
  m.players[2] = quick.player
  assert.deepEqual(buildChallenges(db, m, 2, quick), [])
})
