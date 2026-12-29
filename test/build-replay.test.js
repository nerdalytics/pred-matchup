import assert from 'node:assert/strict'
import test from 'node:test'
import { fightHistory, replayFights } from '../build-fight-cache.js'
import { planBuild } from '../build-plan.js'
import { rankingFinalists, searchBuild } from '../build-search.js'
import { db } from '../qa/fight-fixture.js'
import { laneMatch } from '../qa/lane-match.js'
import { newMatch, player } from '../match.js'

test('search loads only the matching profile and known opposing heroes in the focus', async () => {
  const match = laneMatch()
  const requested = []
  const open = async () => ({
    async load(goal, opponent) {
      requested.push([goal, opponent])
      if (opponent === 'boris') throw new Error('Ranking unavailable')
      return { rows: match.players.map((player) => ({ player, goal, opponent })) }
    },
  })
  const load = (goal, seat = 0) => rankingFinalists(db, match, seat, goal, 'balance', open)
  assert.deepEqual(
    (await load('tank')).map((r) => r.player.hero),
    ['murdock', 'murdock'],
  )
  assert.deepEqual(requested.splice(0), [
    ['anti-tank', ''],
    ['opponent', 'akeron'],
  ])
  match.fight.group = { seats: [0, 1, 5, 6], plans: {} }
  assert.equal((await load('frontline')).length, 3)
  assert.deepEqual(requested.splice(0), [
    ['tank', ''],
    ['tank-mixed', ''],
    ['opponent', 'akeron'],
    ['opponent', 'boris'],
  ])
  assert.equal((await load('burst', 6)).length, 3)
  assert.deepEqual(requested.splice(0), [
    ['burst', ''],
    ['opponent', 'murdock'],
    ['opponent', 'bayle'],
  ])
  const empty = newMatch()
  empty.players[0] = player('kira')
  await rankingFinalists(db, empty, 0, 'fit', 'balance', open)
  assert.deepEqual(requested, [['overall', '']])
  for (const unavailable of [
    async () => null,
    async () => {
      throw new Error('Balance changed')
    },
  ])
    assert.deepEqual(await rankingFinalists(db, match, 0, 'fit', 'balance', unavailable), [])
})

test('reuse requires matching projected players, tactics, sides, terrain, seeds and initiative', () => {
  const match = laneMatch()
  const profiles = match.players.map((p) => ({ p }))
  const options = { split: false, reverse: false }
  const group = { seats: [0, 5], plans: {} }
  const history = new Map()
  const side = { alive: 1, health: 0.8 }
  const { fight, counts } = replayFights(0, history, () => ({ score: 0.5, ours: side, theirs: side }))
  const run = (seed = 42, flags = options) => fight(profiles, match.fight, seed, group, flags)
  run()
  run()
  profiles[1].p.items[0] = 'imperator'
  run()
  assert.deepEqual(counts, { simulated: 1, reused: 2 })
  profiles[0].p.conditions['item-malady-stacks'] = 0
  run()
  profiles[5].p.crest = 'obelisk'
  run()
  group.plans[0] = { target: 5 }
  run()
  match.fight.sides[1].kite = false
  run()
  match.fight.terrain = 'jungle'
  run()
  run(43)
  run(42, { ...options, reverse: true })
  run(42, { ...options, split: true })
  assert.deepEqual(counts, { simulated: 9, reused: 2 })
  for (const variants of history.values()) for (const result of variants.values()) result.ours.health = NaN
  run()
  assert.equal(counts.simulated, 10)
  for (let i = 0; i < 60; i++) run(i)
  assert.equal(history.size, 44)
})

test('a live finalist is tested once, scores come from fights, and a focus change preserves team trials', async () => {
  const m = laneMatch()
  const base = planBuild(db, m, 0)
  m.players[0] = structuredClone(base.player)
  m.players[0].items[5] = ''
  const plan = planBuild(db, m, 0)
  const rows = [0, 1].map((score) => ({ goal: 'overall', score, player: base.player }))
  const cache = await fightHistory(base.player.hero, 'test')
  const run = (history) => searchBuild(db, m, 0, plan, undefined, undefined, { rows, history }).search
  const cold = run(cache.history)
  assert.equal(cold.tournament, 1)
  assert.equal(cold.comparisons.filter((r) => r.tournament?.label === 'Overall').length, 1)
  assert.ok(cold.fights.simulated > 0)
  await cache.save()
  const warm = run(structuredClone(cache.history))
  assert.deepEqual(warm.fights, { simulated: 0, reused: cold.fights.simulated + cold.fights.reused })
  assert.deepEqual(warm, { ...cold, fights: warm.fights })
  m.fight.enemy = 6
  const mixed = run(cache.history)
  assert.ok(mixed.fights.simulated > 0 && mixed.fights.reused > 0)
  const clean = run(new Map())
  assert.deepEqual(mixed, { ...clean, fights: mixed.fights })
})
