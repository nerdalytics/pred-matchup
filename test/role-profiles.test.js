import assert from 'node:assert/strict'
import test from 'node:test'
import { suggestItems } from '../advice.js'
import { planBuild } from '../build-plan.js'
import { communityPlans, searchBuild } from '../build-search.js'
import { goalLabels, itemGoal } from '../item-goals.js'
import { newMatch, player } from '../match.js'
import { db } from '../qa/fight-fixture.js'
import { laneMatch } from '../qa/lane-match.js'
import { decodeMatch, encodeMatch } from '../share.js'
import { rememberShop, shopFor } from '../shop.js'
import { results } from '../view.js'

const scythe = 'manta-scythe'
const hasManta = (p) => p.items.includes(scythe)
const five = ['mutilator', 'sky-splitter', 'syonic-echo', 'onixian-quiver', 'terminus', '']
function support() {
  const match = newMatch()
  match.players[0] = player('adele')
  match.role = 'Support'
  return match
}
function lane() {
  const m = laneMatch()
  m.active = 9
  m.players[9].role = 'Support'
  m.players[4] = { ...player('muriel'), role: 'Support' }
  m.players[3].role = 'Carry'
  return m
}

test('Tank values regeneration over time and armor against the whole enemy damage mix', () => {
  const m = support()
  const tank = () => itemGoal(db, m, 0, 'frontline')
  const gain = (id) => tank().evaluate(0, db.items.get(id)).gain
  assert.match(tank().context, /mixed damage/)
  assert.ok(gain('banded-emerald') > 0)
  assert.equal(gain('imperator'), 0)
  const recovery = gain('life-stream')
  assert.ok(recovery > 0)
  m.fight.seconds = 60
  assert.ok(gain('life-stream') > recovery)
  m.fight.seconds = 20
  m.players[5] = player('murdock')
  m.fight.enemy = 5
  const armor = () => gain('steel-mail') - gain('nullifying-mask')
  assert.ok(armor() > 0)
  const physical = gain('steel-mail')
  m.players[6] = player('gideon')
  assert.match(tank().context, /vs 2 enemies/)
  assert.ok(gain('steel-mail') < physical)
  m.players[5] = player('gideon')
  m.players[6] = player('')
  assert.ok(armor() < 0)
  m.players[5] = player('grim-exe')
  assert.ok(armor() < 0)
  assert.match(tank().evaluate(0, db.items.get('nullifying-mask')).label, /% effective HP/)
})

test('links preserve each profile and keep existing Anti-tank selections separate from Tank', async () => {
  const m = lane()
  for (const [order, label] of Object.entries({
    tank: 'Anti-tank',
    frontline: 'Tank',
    support: 'Support',
    utility: 'Utility',
  })) {
    assert.equal(goalLabels[order], label)
    rememberShop(m, 'suggested', 9, { order })
    const restored = await decodeMatch(db, await encodeMatch(m))
    assert.equal(shopFor(restored, 'item', 9).order, order)
    assert.equal(shopFor(restored, 'suggested', 9).order, order)
    assert.equal(shopFor(restored, 'item', 4).order, undefined)
  }
})

test('only five confirmed finished items open Manta to automatic Support suggestions', () => {
  const m = support()
  const p = m.players[0]
  const available = () => suggestItems(db, m, 0, 'sustain').some((x) => x.entry.id === scythe)
  assert.equal(available(), false)
  const picker = results(db, m, { type: 'item', seat: 0, slot: 0 }, 'manta', 'Tier 3', {})
  assert.match(picker, /data-value="manta-scythe"/)
  assert.match(picker, /Leave siege minions and camp leaders/)
  p.items = five.with(2, 'steel-mail')
  assert.equal(available(), false)
  p.items = five.slice()
  p.planned = { 2: p.items[2] }
  assert.equal(available(), false)
  delete p.planned
  assert.equal(available(), true)
  p.items[2] = ''
  assert.equal(available(), false)
  m.role = 'Carry'
  assert.equal(available(), true)
  m.role = 'Support'
  assert.equal(available(), false)
})

test('a change to Support retires a dashed Manta while keeping a recorded one and its stacks', () => {
  const m = support()
  const p = m.players[0]
  p.items = five.with(5, scythe)
  p.planned = { ...p.items }
  const before = structuredClone(m)
  const revised = planBuild(db, m, 0, 'sustain').player
  assert.ok(!hasManta(revised))
  assert.ok(revised.items.every(Boolean))
  assert.deepEqual(revised.items.slice(0, 5), five.slice(0, 5))
  assert.deepEqual(m, before)
  delete p.planned[5]
  p.conditions = { mantaSiege: 2, mantaLeaders: 1 }
  const confirmed = planBuild(db, m, 0, 'support').player
  assert.equal(confirmed.items[5], scythe)
  assert.deepEqual(confirmed.conditions, p.conditions)
})

test('supporting is a lane assignment independent of the selected build profile and community cores', () => {
  const m = lane()
  for (const goal of ['fit', ...Object.keys(goalLabels)]) {
    const plan = planBuild(db, m, 9, goal)
    assert.ok(plan.player.items.every(Boolean), goal)
    assert.ok(!hasManta(plan.player), goal)
  }
  m.players[9] = { ...player('feng-mao'), role: 'Jungle' }
  m.players[6].role = 'Support'
  const includesCore = () =>
    communityPlans(db, m, 9, planBuild(db, m, 9, 'support')).some((x) => hasManta(x.player))
  assert.ok(includesCore())
  m.players[9].role = 'Support'
  m.players[6].role = 'Jungle'
  assert.ok(!includesCore())
})

test('Find best build keeps unearned Manta purchases out of the enemy Support Adele finalists', () => {
  const m = lane()
  const original = structuredClone(m)
  const quick = planBuild(db, m, 9, 'sustain')
  const items = five.with(5, scythe)
  const outdated = { ...m.players[9], items, planned: { ...items } }
  const result = searchBuild(db, m, 9, quick, undefined, outdated)
  assert.ok(!result.search.comparisons.some((row) => row.reference))
  assert.ok(result.search.comparisons.length > 1)
  assert.ok(!hasManta(result.player))
  for (const challenger of result.search.comparisons) assert.ok(!hasManta(challenger.player))
  assert.deepEqual(m, original)
})
