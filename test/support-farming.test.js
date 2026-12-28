import assert from 'node:assert/strict'
import test from 'node:test'
import { forecasts } from '../build-progression.js'
import { earlyPurchases, purchaseOrder } from '../item-growth.js'
import { killBonuses } from '../kills.js'
import { newMatch, player } from '../match.js'
import { scenarioFactors, timelineFor } from '../progress-timeline.js'
import { db } from '../qa/fight-fixture.js'

function matchup(seat, role = 'Support') {
  const match = newMatch()
  match.players[seat] = player('adele')
  if (seat === 0) match.role = role
  else match.players[seat].role = role
  return match
}

test('Support Adele leaves siege minions and leaders to teammates on both sides, even with a unit total', () => {
  for (const seat of [0, 4, 9]) {
    const match = matchup(seat)
    const p = match.players[seat]
    p.items[0] = 'manta-scythe'
    for (const minute of [0, 43]) {
      match.fight.minute = minute
      for (const conditions of [{}, { unitKills: 105 }, { unitKills: 168, takedowns: 30 }]) {
        p.conditions = conditions
        const original = structuredClone(p)
        const project = forecasts(db, match, seat)
        for (const pace of scenarioFactors) {
          const { player: simulated, rows } = project(p, pace)
          assert.equal(killBonuses(simulated).harvest, 0)
          assert.equal(simulated.items[0], 'manta-scythe')
          assert.equal(rows.get('manta-scythe').source, 'estimated')
        }
        assert.deepEqual(p, original)
      }
    }
  }
})

test('direct Manta observations win, including zero and partial counts when comparing from scratch', () => {
  const match = matchup(9)
  const p = match.players[9]
  const candidate = { ...p, items: p.items.with(5, 'manta-scythe') }
  for (const [conditions, power] of [
    [{ mantaSiege: 4, mantaLeaders: 3 }, 3.5],
    [{ mantaLeaders: 1, unitKills: 0 }, 0.5],
    [{ mantaSiege: 0, unitKills: 201 }, 0],
  ]) {
    const project = forecasts(db, match, 9, undefined, { conditions })
    for (const pace of scenarioFactors) {
      const { player: simulated, rows } = project(candidate, pace)
      assert.equal(killBonuses(simulated).harvest, power)
      assert.equal(rows.get('manta-scythe').source, 'recorded')
    }
  }
})

test('support projections count hero kills, takedowns and wards without inventing farm', () => {
  const m = matchup(0)
  const p = m.players[0]
  p.items = ['luxforge-lantern', 'overlord', 'catalytic-drive', 'azure-core', '', '']
  const { player: projected } = forecasts(db, m, 0)(p, 1.4)
  const c = projected.conditions
  assert.ok(c.lanternTakedowns > 0 && c.lanternWards > 0)
  assert.ok(c.devourerHeroes > 0)
  assert.equal(c.devourerUnits, 0)
  assert.equal(c.devourerLeaders, 0)
  assert.equal(c.driveExecutions, 0)
  assert.equal(projected.items[2], 'catalytic-drive')
  assert.equal(c.fontLeaders, 0)
  const count = (conditions) => timelineFor(db, { ...p, conditions, role: m.role }, p, 0, 1).events
  const recorded = count({ unitKills: 35 })
  assert.equal(recorded('kills'), count({})('kills'))
  assert.equal(recorded('kills') + recorded('units'), 35)
  assert.equal(count({ unitKills: 0 })('kills'), 0)
  assert.equal(count({ riverBuffs: 2 })('river'), 2)
  p.conditions = { driveExecutions: 20, fontLeaders: 4 }
  const next = forecasts(db, m, 0)(p)
  assert.equal(next.player.items[2], 'cybernetic-drive')
  assert.equal(killBonuses(next.player).magic, 60)
})

test('ally charges and takedowns can still unlock support crests and Orb without any last hits', () => {
  const m = matchup(9)
  const p = m.players[9]
  p.conditions = { unitKills: 0, takedowns: 20 }
  p.items[0] = 'orb-of-growth'
  p.items[1] = 'catalytic-drive'
  for (const crest of ['tranquility', 'sanctification']) {
    const { player: simulated } = forecasts(db, m, 9)({ ...p, crest })
    assert.equal(simulated.crest, crest)
    assert.equal(simulated.items[0], 'orb-of-enlightenment')
    assert.equal(simulated.items[1], 'catalytic-drive')
  }
  p.conditions = { unitKills: 40, takedowns: 0 }
  const { player: farming } = forecasts(db, m, 9)(p)
  assert.equal(farming.items[0], 'orb-of-growth')
  assert.equal(farming.items[1], 'cybernetic-drive')
})

test('Manta timing still benefits farming roles and gets no early preference on Support', () => {
  const items = ['terminus', 'sky-splitter', 'tainted-rounds', 'imperator', 'equinox', 'manta-scythe']
  const m = matchup(0)
  const plan = { player: { ...m.players[0], items }, reasons: { ...items } }
  const rush = earlyPurchases(db, { ...m.players[0], role: m.role })
  assert.equal(rush(db.items.get('manta-scythe')), 0)
  assert.equal(purchaseOrder(db, m, 0, plan).player.items.at(-1), 'manta-scythe')
  for (const role of ['Carry', 'Jungle', 'Midlane', 'Offlane']) {
    m.role = role
    const project = forecasts(db, m, 0)
    const early = project({ ...plan.player, items: items.toReversed() })
    assert.ok(killBonuses(early.player).harvest > killBonuses(project(plan.player).player).harvest)
  }
})
