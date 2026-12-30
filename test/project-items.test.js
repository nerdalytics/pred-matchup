import assert from 'node:assert/strict'
import test from 'node:test'
import { progressionText } from '../progression-text.js'
import { killBonuses } from '../kills.js'
import { player } from '../match.js'
import { projectItems } from '../project-items.js'
import { close, db } from '../qa/fight-fixture.js'
import { buildStats } from '../stats.js'

// Known rates isolate item rules from the planner's lane and jungle assumptions.
const rates = { units: 5, leaders: 0.2, siege: 0.5, takedowns: 0.4, kills: 0.2, wards: 0.25 }
function trial(
  items,
  {
    hero = 'wraith',
    ranks = {},
    minutes = [25, 20, 15, 9, 5, 0],
    factor = 1,
    conditions = {},
    farm = rates,
  } = {},
) {
  const p = { ...player(hero), level: 18, items: [...items], ranks, conditions: { ...conditions } }
  const timeline = {
    observed: new Set(Object.keys(conditions)),
    factor,
    duration: 30,
    slots: minutes.map((time) => ({ start: 30 - time, minutes: time })),
    events: (kind, time) => Math.floor((farm[kind] ?? 0) * time * factor),
  }
  const lines = []
  projectItems(db, p, timeline, (owner, id, detail, source) =>
    lines.push({ id, text: progressionText(db, owner, id, detail), source }),
  )
  return { p, lines, b: killBonuses(p), stats: buildStats(db, p).total }
}

test('progress reports use only registered bonus formatters and preserve crest timing', () => {
  const p = player('gadget')
  for (const id of ['unknown', 'constructor', 'toString', '__proto__']) {
    assert.equal(progressionText(db, p, id, { value: 3 }), '—')
    assert.equal(progressionText(db, p, id, { final: id, start: 5, value: 3 }), 'from 5m')
  }
  assert.equal(
    progressionText(db, p, 'obelisk', { final: 'obelisk', start: 5, value: 3 }),
    'from 5m · 3 souls · +3 magical power · +18 Condemn damage',
  )
})

test('buying the same item set earlier changes which progress and evolutions are available', () => {
  const ids = ['orb-of-growth', 'alternator', 'catalytic-drive', 'soulbinder', 'manta-scythe', 'malady']
  const early = trial(ids)
  const late = trial(ids.toReversed())
  assert.deepEqual(early.p.items.slice(0, 3), ['orb-of-enlightenment', 'alternata', 'cybernetic-drive'])
  assert.deepEqual(late.p.items.slice(3), ['catalytic-drive', 'alternator', 'orb-of-growth'])
  assert.ok(late.p.conditions.demise > early.p.conditions.demise)
  assert.ok(late.p.conditions.farseer > early.p.conditions.farseer)
  assert.ok(late.b.harvest > early.b.harvest)
  assert.equal(early.p.conditions.demise, 0)
  assert.equal(early.lines.length, 6)
  assert.ok(early.lines.every((row) => row.source === 'estimated'))
  assert.match(early.lines[1].text, /Alternata/)
  assert.equal(early.lines[1].id, 'alternator')
})

test('farm events are partitioned by kind, and bonus power and health reach combat stats', () => {
  const { p, b, stats } = trial(['manta-scythe', 'overlord', 'luxforge-lantern'], { minutes: [20, 20, 20] })
  assert.equal(b.harvest, 7)
  assert.equal(b.stacks, 100 + 10 + 3 * 4 + 5 * 4)
  assert.equal(b.health, b.stacks + 125)
  assert.equal(b.lumos, 26)
  const noFarm = buildStats(db, { ...p, conditions: {} }).total
  close(stats.physicalPower - noFarm.physicalPower, b.harvest + b.lumos)
  close(stats.health - noFarm.health, b.health)
  assert.equal(trial(['luxforge-lantern']).b.lumos, 30)
})

test('both Font families count each unit once from the earliest acquisition, including components', () => {
  const { b, lines, p } = trial(
    ['resolution', 'alchemical-rod', 'azure-core', 'soul-chalice', 'soul-chalice'],
    { minutes: [1, 25, 4, 0, 10] },
  )
  assert.equal(lines.length, 2)
  assert.equal(b.magic, 400)
  assert.equal(b.physical, 4 * (50 + 5 + 2) + 15 * 2)
  assert.equal(p.conditions.fontLeaders, 5)
  assert.equal(p.conditions.potentLeaders, 2)
  assert.equal(trial(['resolution'], { hero: 'eden' }).b.physical, 0)
  assert.equal(trial(['azure-core'], { hero: 'scarlett' }).b.magic, 400)
})

test('an explicit count locks its item, including zero and partial breakdowns', () => {
  const conditions = { demise: 0, farseer: 2, overlord: 0, mantaLeaders: 1, lanternWards: 0, fontUnits: 99 }
  const { p, lines, b } = trial(
    ['malady', 'soulbinder', 'overlord', 'manta-scythe', 'luxforge-lantern', 'azure-core'],
    { conditions },
  )
  assert.deepEqual(p.conditions, conditions)
  assert.ok(lines.every((row) => row.source === 'recorded'))
  assert.equal(b.magic, 396)
  assert.equal(b.health, 0)
  assert.equal(b.harvest, 0.5)
  assert.equal(b.lumos, 0)
  assert.equal(trial(['overlord'], { conditions: { overlord: 102, devourerUnits: 8 } }).b.health, 227)
  assert.equal(trial(['overlord'], { conditions: { overlord: 0, devourerUnits: 8 } }).b.health, 8)
})

test('recorded milestones evolve exactly at the threshold and existing evolved choices stay intact', () => {
  const items = ['orb-of-growth', 'alternator', 'catalytic-drive']
  const evolved = ['orb-of-enlightenment', 'alternata', 'cybernetic-drive']
  const conditions = { growthUnits: 83, alternatorHits: 14, driveExecutions: 19 }
  const before = trial(items, { conditions })
  assert.deepEqual(before.p.items, items)
  const after = trial(items, {
    conditions: {
      growthUnits: 70,
      growthLeaders: 2,
      growthTakedowns: 1,
      alternatorHits: 15,
      driveExecutions: 20,
    },
  })
  assert.deepEqual(after.p.items, evolved)
  assert.deepEqual(trial(evolved).p.items, evolved)
  close(after.stats.magicalPower - before.stats.magicalPower, 54)
  close(after.stats.health - before.stats.health, 216)
  assert.ok(after.stats.magicalArmor > before.stats.magicalArmor)
  assert.ok(after.stats.physicalPenetration > before.stats.physicalPenetration)
})

test('a spell must deal damage and a farm-dependent execution must have a target', () => {
  const items = ['alternator', 'catalytic-drive']
  assert.deepEqual(trial(items, { hero: 'zinx', farm: { leaders: 12 } }).p.items, items)
  assert.equal(trial(items, { ranks: { alternative: 0 } }).p.items[0], 'alternator')
  assert.equal(trial(['soulbinder'], { hero: 'steel' }).p.conditions.farseer, 0)
  assert.equal(trial(['soulbinder'], { hero: 'gadget' }).p.conditions.farseer, 25)
  const slow = trial(items, { factor: 0.6, minutes: [12, 12] })
  const fast = trial(items, { factor: 1.4, minutes: [12, 12] })
  assert.deepEqual(slow.p.items, items)
  assert.deepEqual(fast.p.items, ['alternata', 'cybernetic-drive'])
})

test('Auto uses a middle rank rather than crediting final rank throughout ownership', () => {
  const counts = (ranks) => trial(['alternator'], { minutes: [10], ranks }).p.conditions.alternatorHits
  assert.equal(counts({}), counts({ alternative: 3 }))
  assert.equal(counts({ alternative: 5 }), 15)
  assert.equal(counts({}), 14)
  assert.equal(counts({ alternative: 0 }), 0)
})

test('item records take precedence over a total and mixed estimates are distinguished', () => {
  const { lines } = trial(['manta-scythe', 'azure-core', 'soulbinder', 'luxforge-lantern', 'overlord'], {
    conditions: { unitKills: 140, takedowns: 6, mantaLeaders: 0, overlord: 0 },
  })
  assert.deepEqual(
    lines.map((row) => row.source),
    ['recorded', 'mixed', 'estimated', 'mixed', 'recorded'],
  )
})
