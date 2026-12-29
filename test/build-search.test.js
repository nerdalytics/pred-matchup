import assert from 'node:assert/strict'
import test from 'node:test'
import { forecasts } from '../build-progression.js'
import { combatMatch } from '../lanes.js'
import { planBuild } from '../build-plan.js'
import { buildChallenges, communityPlans, searchBuild } from '../build-search.js'
import { extendPairs, pairOptions } from '../build-combinations.js'
import { goalLabels, itemGoal } from '../item-goals.js'
import { isCandidate, suggestItems } from '../advice.js'
import { db } from '../qa/fight-fixture.js'
import { laneMatch } from '../qa/lane-match.js'
import { newMatch, player } from '../match.js'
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
  const path = db.crestPaths.find((branch) => branch.start === p.crest)
  assert.ok(path.finals.includes(result.futureCrest.id))
  assert.deepEqual(s.loadouts, { eternal: 1, blessings: 3, augment: 3, crest: path.finals.length })
  assert.equal(p.eternal, 'krix')
  assert.equal(p.minors[0], 'bulk')
  assert.equal(progress(db, p), 4)
  assert.equal(p.items[2], 'sky-splitter')
  for (const [slot, id] of p.items.entries()) {
    if (slot === 2) continue
    assert.ok(isCandidate(db, { ...p, items: p.items.with(slot, '') }, db.items.get(id)), id)
    assert.ok(result.reasons[slot])
  }
  assert.ok(s.itemSets > 8 && s.itemSets <= s.tested)
  // Separate inventory growth from the new search over the four finals,
  // two open draft fields and purchase timing.
  assert.ok(s.itemSets <= 34)
  assert.ok(s.tested > 18 && s.tested - s.itemSets <= 21)
  assert.equal(s.trials, 16)
  assert.equal(s.comparisons.filter((r) => r.recommended).length, 1)
  assert.deepEqual(s.comparisons.find((r) => r.recommended).player, p)
  assert.deepEqual(s.comparisons.find((r) => r.initial).player, plan.player)
  assert.ok(s.comparisons.some((r) => r.player.items.some((id) => !plan.player.items.includes(id))))
  for (const row of s.comparisons) {
    assert.equal(row.player.items[2], 'sky-splitter')
    assert.equal(row.player.minors[0], 'bulk')
    assert.equal(row.player.crest, 'marksman-crest')
    assert.ok(path.finals.includes(row.futureCrest.id))
    const quest = row.progression.rows.find((entry) => entry.name === 'Marksman Crest')
    assert.ok(quest.values.every((value) => value.includes(db.items.get(row.futureCrest.id).name)))
    assert.ok(row.wins + row.draws <= s.trials)
    if (row.eligible) assert.ok(row.wins <= s.after.wins)
  }
  assert.ok(s.after.wins >= s.before.wins)
  for (const stage of [s.before, s.after]) {
    assert.ok(stage.wins + stage.draws <= s.trials)
    assert.ok(Number.isInteger(stage.wins) && Number.isInteger(stage.draws))
  }
  assert.deepEqual(s.focusSeats, [0, 5])
  assert.equal(s.sampled, 0)
  assert.equal(s.filled, 9)
  for (const key of ['focus', 'team']) {
    assert.ok(s.after[key] >= 0 && s.after[key] <= 100)
  }
  if (!s.changed) assert.deepEqual(p, plan.player)
  else if (s.after.wins === s.before.wins && s.after.draws === s.before.draws) {
    assert.ok(s.after.team >= s.before.team)
    assert.ok(s.after.focus + 3 * s.after.team > s.before.focus + 3 * s.before.team + 4)
  }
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
  assert.equal(enemy.search.itemSets, 1)
  assert.equal(enemy.search.comparisons.length, 1)
  assert.deepEqual(enemy.search.comparisons[0].pairs, [])
  assert.equal(
    enemy.search.before.wins + ally.search.before.wins + ally.search.before.draws,
    enemy.search.trials,
  )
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

test('Kira can discover Mercy combinations outside the quick plan, then add a second interaction', () => {
  const match = newMatch()
  const p = player('kira')
  match.players[0] = p
  const plan = planBuild(db, match, 0, 'fit')
  const loop = ['ashbringer', 'solaris']
  const hasLoop = ({ player }) => loop.every((id) => player.items.includes(id))
  assert.ok(loop.every((id) => !plan.player.items.includes(id)))
  const { pairs, candidates } = pairOptions(db, p, plan)
  const variations = candidates.filter(hasLoop)
  assert.ok(variations.length >= 2)
  // A fresh build around the pair can already buy Imperator. Exercise
  // extension on the alternative that still needs to discover it.
  assert.ok(variations.some((v) => v.player.items.includes('imperator')))
  const without = variations.find((v) => !v.player.items.includes('imperator'))
  assert.ok(without)
  const extra = extendPairs(db, p, without, pairs)
  assert.ok(extra.some((variant) => hasLoop(variant) && variant.player.items.includes('imperator')))
  for (const { player } of [...extra, ...candidates]) {
    assert.equal(new Set(player.items).size, 6)
    for (const [i, id] of player.items.entries()) {
      assert.ok(isCandidate(db, { ...player, items: player.items.with(i, '') }, db.items.get(id)), id)
    }
  }
})

test('one slot can complete a pair, without displacing a recorded exclusive passive', () => {
  const m = newMatch()
  m.players[0] = player('kira')
  const p = m.players[0]
  p.items = ['ashbringer', 'sky-splitter', 'imperator', 'terminus', 'equinox', '']
  const run = () => pairOptions(db, p, planBuild(db, m, 0))
  const { candidates } = run()
  assert.ok(candidates.some((v) => v.player.items[5] === 'solaris'))
  for (const v of candidates) assert.deepEqual(v.player.items.slice(0, 5), p.items.slice(0, 5))
  p.items[1] = 'cursed-ring'
  const pair = { items: ['ashbringer', 'cursed-scroll'] }
  assert.deepEqual(extendPairs(db, p, planBuild(db, m, 0), [pair]), [])
})

test('profiles can produce distinct plans, preserve purchases and keep the selected goal in fresh fights', () => {
  const m = laneMatch()
  m.players[0] = player('kira')
  const p = m.players[0]
  p.items[3] = 'ashbringer'
  const original = structuredClone(m)
  const plans = Object.keys(goalLabels).map((goal) => planBuild(db, m, 0, goal))
  assert.ok(new Set(plans.map((plan) => plan.player.items.toSorted().join())).size >= 3)
  for (const plan of plans) {
    assert.equal(plan.player.items[3], 'ashbringer')
    assert.ok(plan.reasons[0].includes('Lv 18'))
  }
  const plan = plans.find((p) => p.goal === 'overpower')
  const result = searchBuild(db, m, 0, plan)
  const { search, player: best } = result
  const pairs = search.comparisons.flatMap((row) => row.pairs)
  const pair = pairs.find((row) => row.items.includes('ashbringer') && row.items.includes('solaris'))
  assert.match(pair.reason, /Mercy/)
  const core = search.comparisons.find((row) => row.community)
  assert.deepEqual(core.community.items, ['solaris', 'ashbringer', 'imperator'])
  assert.equal(core.community.url, 'https://pred.gg/heroes/kira')
  for (const id of core.community.items) assert.ok(core.player.items.includes(id))
  assert.equal(core.player.items[3], 'ashbringer')
  assert.ok(core.gear.hits >= core.gear.crits && core.gear.bonus > 0)
  assert.ok(core.gear.refunds.alternative > 0 && core.gear.casts.alternative > 0)
  assert.ok(core.wins + core.draws <= search.trials)
  for (const { items } of pairOptions(db, p, plan, undefined, m, 0).pairs)
    assert.ok(
      search.comparisons.some((row) => items.every((id) => row.player.items.includes(id))),
      items.join(' + '),
    )
  assert.equal(best.items[3], 'ashbringer')
  assert.equal(search.goalFloor, 0.8)
  // Compare the same endgame matchup as the search. An empty inventory
  // on the target changes the value of penetration and health-based hits.
  const base = combatMatch(db, { ...m, fight: { ...m.fight, peak: true } })
  const visible = {
    ...base,
    players: base.players.map((p, i) => ({ ...(i === 0 ? plan.player : p), level: 18 })),
  }
  const players = visible.players.map((_, i) => {
    if (i === 0) return base.players[i]
    const other = planBuild(db, visible, i)
    return forecasts(db, visible, i, other.futureCrest)(other.player, 1).player
  })
  const projected = { ...base, players, fight: { ...base.fight, minute: 30 } }
  const meter = itemGoal(db, projected, 0, 'overpower')
  const measure = (row) => meter.value(forecasts(db, base, 0, row.futureCrest)(row.player, 1).player)
  const minimum = measure(plan) * search.goalFloor
  assert.ok(minimum > 0)
  assert.ok(measure(result) >= minimum)
  for (const row of search.comparisons) assert.equal(row.eligible, measure(row) >= minimum)
  assert.ok(search.after.wins >= search.before.wins)
  assert.deepEqual(m, original)
})

test('a community core never replaces a recorded item or forces a conflicting purchase', () => {
  const match = newMatch()
  const p = player('kira')
  match.players[0] = p
  const run = () => communityPlans(db, match, 0, planBuild(db, match, 0, 'fit'))
  p.hero = 'rampage'
  p.items[0] = 'cursed-ring'
  assert.deepEqual(run(), [])
  p.hero = 'kira'
  p.items = ['demolisher', 'sky-splitter', 'terminus', 'equinox', '', '']
  assert.deepEqual(run(), [])
  p.items[2] = 'solaris'
  const [core] = run()
  assert.deepEqual(core.player.items.slice(0, 4), p.items.slice(0, 4))
  assert.deepEqual(core.player.items.slice(4), ['ashbringer', 'imperator'])
})

test('from scratch gives the entered six items the same fresh fights, even on an empty roster', () => {
  const m = newMatch()
  m.players[0] = player('kira')
  m.fight.seconds = 5
  const plan = planBuild(db, m, 0, 'fit')
  const original = {
    ...player('kira'),
    crest: 'sharpshooter-crest',
    conditions: { 'sharpshooter-crestKills': 50 },
    items: ['solaris', 'ashbringer', 'imperator', 'demolisher', 'terminus', 'mesmer'],
  }
  const before = structuredClone([m, original])
  const { search } = searchBuild(db, m, 0, plan, undefined, original)
  const ref = search.comparisons.find((row) => row.reference)
  assert.deepEqual(ref.player.items, original.items)
  assert.equal(ref.player.crest, 'sharpshooter-crest')
  assert.ok(db.crestPaths.find((path) => path.middle === original.crest).finals.includes(ref.futureCrest.id))
  const quest = ref.progression.rows.find((row) => row.name === 'Sharpshooter Crest')
  assert.ok(quest.values.every((value) => value.includes(db.items.get(ref.futureCrest.id).name)))
  assert.equal(progress(db, ref.player), 4)
  assert.equal(search.sampled, 9)
  assert.equal(search.comparisons.filter((row) => row.reference).length, 1)
  assert.ok(ref.wins + ref.draws <= search.trials)
  assert.deepEqual([m, original], before)
})

test('moving Manta from first to last earns separate trials and keeps the recorded slot explanations', () => {
  const m = newMatch()
  m.players[0] = player('kira')
  m.role = 'Carry'
  m.fight.seconds = 5
  const quick = planBuild(db, m, 0, 'fit')
  const recorded = { ...quick.player, items: quick.player.items.toReversed() }
  const before = structuredClone([quick, recorded])
  const result = searchBuild(db, m, 0, quick, undefined, recorded)
  const rows = result.search.comparisons
  const current = rows.find((row) => row.reference)
  const initial = rows.find((row) => row.initial)
  assert.notEqual(current, initial)
  const manta = (row) => row.progression.rows.find((entry) => entry.name.includes('Manta')).values
  assert.match(manta(initial)[1], /17 stacks/)
  assert.doesNotMatch(manta(current)[1], /17 stacks/)
  assert.deepEqual(current.player.items, recorded.items)
  assert.deepEqual(result.player, rows.find((row) => row.recommended).player)
  for (const [slot, id] of recorded.items.entries()) {
    const empty = { ...recorded, items: recorded.items.with(slot, '') }
    const match = { ...m, fight: { ...m.fight, peak: true }, players: m.players.with(0, empty) }
    const pick = suggestItems(db, match, 0, 'fit').find((choice) => choice.entry.id === id)
    const hint = db.items.get(id).hint
    assert.equal(current.reasons[slot], current.recommended ? (pick?.reason ?? hint) : hint)
  }
  assert.deepEqual([quick, recorded], before)
})
