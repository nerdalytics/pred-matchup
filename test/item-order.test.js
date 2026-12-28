import assert from 'node:assert/strict'
import test from 'node:test'
import { fillBuild, recorded } from '../build-context.js'
import { forecasts } from '../build-progression.js'
import { reorderItems } from '../item-order.js'
import { killBonuses } from '../kills.js'
import { newMatch, player } from '../match.js'
import { db } from '../qa/fight-fixture.js'
import { decodeMatch, encodeMatch } from '../share.js'
import { buildStats } from '../stats.js'

test('moving an item inserts it in either direction without changing purchases or stack progress', async () => {
  const match = newMatch()
  const bought = player('wraith')
  bought.items[1] = 'manta-scythe'
  bought.items[4] = 'solaris'
  bought.conditions = { mantaSiege: 4, mantaLeaders: 0 }
  const p = fillBuild(db, bought, {
    ...player('wraith'),
    eternal: 'xyris',
    minors: ['furor', 'bone-collector'],
    augment: 'mystic-marksman',
    crest: 'liberator',
    items: ['stonewall', '', 'orion', 'plasma-blade', '', 'vanquisher'],
  })
  match.players[8] = p
  const before = structuredClone(p)
  const { items, planned, conditions } = p
  assert.ok(reorderItems(p, 0, 5))
  assert.deepEqual(p.items, ['manta-scythe', 'orion', 'plasma-blade', 'solaris', 'vanquisher', 'stonewall'])
  assert.deepEqual(p.planned, {
    1: 'orion',
    2: 'plasma-blade',
    4: 'vanquisher',
    5: 'stonewall',
    eternal: 'xyris',
    first: 'furor',
    second: 'bone-collector',
    augment: 'mystic-marksman',
    crest: 'liberator',
  })
  assert.deepEqual(recorded(db, p).items, ['manta-scythe', '', '', 'solaris', '', ''])
  assert.equal(p.conditions, conditions)
  assert.deepEqual(buildStats(db, p).total, buildStats(db, before).total)
  assert.deepEqual(items, before.items)
  assert.deepEqual(planned, before.planned)
  const restored = await decodeMatch(db, await encodeMatch(match))
  assert.deepEqual(restored.players[8], p)
  assert.ok(reorderItems(p, 5, 0))
  assert.deepEqual(p, before)
})

test('an empty destination moves the item directly, including across gaps', () => {
  const p = player('faith')
  p.items = ['tunic', '', 'tunic', 'timewarp', '', 'xenia']
  p.planned = { 3: 'timewarp', 5: 'xenia' }
  assert.ok(reorderItems(p, 5, 1))
  assert.deepEqual(p.items, ['tunic', 'xenia', 'tunic', 'timewarp', '', ''])
  assert.deepEqual(p.planned, { 1: 'xenia', 3: 'timewarp' })
  assert.ok(reorderItems(p, 0, 4))
  assert.deepEqual(p.items, ['', 'xenia', 'tunic', 'timewarp', 'tunic', ''])
  assert.deepEqual(p.planned, { 1: 'xenia', 3: 'timewarp' })
})

test('invalid drags and unchanged duplicate components leave the original inventory intact', () => {
  const p = player('faith')
  p.items = ['tunic', 'tunic', '', '', '', 'timewarp']
  const before = structuredClone(p)
  const { items } = p
  for (const n of [-1, 6, 1.5, '1', null, undefined, Number.NaN]) {
    assert.equal(reorderItems(p, n, 5), false)
    assert.equal(reorderItems(p, 5, n), false)
  }
  assert.equal(reorderItems(p, 0, 1), false)
  assert.equal(reorderItems(p, 5, 5), false)
  assert.equal(reorderItems(p, 3, 5), false)
  assert.equal(p.items, items)
  assert.deepEqual(p, before)
  assert.ok(reorderItems(p, 5, 0))
  assert.deepEqual(p.items, ['timewarp', 'tunic', 'tunic', '', '', ''])
  assert.equal(p.planned, undefined)
})

test('forecasting uses the new order within proposals and leaves recorded progress authoritative', () => {
  const m = newMatch()
  m.role = 'Carry'
  const p = player('kira')
  m.players[0] = p
  p.items = ['sky-splitter', 'imperator', 'solaris', 'terminus', 'manta-scythe', 'stonewall']
  p.planned = { ...p.items }
  delete p.planned[5]
  const forecast = () => forecasts(db, m, 0)(p)
  const late = forecast()
  assert.ok(reorderItems(p, 4, 0))
  const early = forecast()
  assert.ok(early.slots[5].complete <= early.slots[0].start)
  assert.ok(early.slots[0].minutes > late.slots[4].minutes)
  assert.ok(killBonuses(early.player).harvest > killBonuses(late.player).harvest)
  assert.deepEqual(p.conditions, {})
  p.conditions = { mantaSiege: 0, mantaLeaders: 3 }
  assert.ok(reorderItems(p, 0, 5))
  assert.equal(killBonuses(forecast().player).harvest, 1.5)
  assert.deepEqual(p.conditions, { mantaSiege: 0, mantaLeaders: 3 })
})
