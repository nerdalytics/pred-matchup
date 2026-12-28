import assert from 'node:assert/strict'
import test from 'node:test'
import { rateBuild } from '../build-rating.js'
import { newMatch, player } from '../match.js'
import { db } from '../qa/fight-fixture.js'

function carry() {
  return {
    goal: 'fit',
    data: {
      ...player('murdock'),
      role: 'Carry',
      items: ['manta-scythe', 'ashbringer', 'imperator', 'sky-splitter', 'tainted-rounds', 'storm-breaker'],
    },
  }
}

test('a saved build and quick build with the same items get identical trials and combat inputs', () => {
  const m = newMatch()
  const initial = rateBuild(db, m, carry(), 'steel')
  const input = carry()
  input.data.items = initial.quick.items
  const result = rateBuild(db, m, input, 'steel')
  assert.deepEqual(result.quick, result.saved)
  assert.equal(result.enemyRecorded, false)
  assert.equal(result.enemy.hero, 'steel')
  assert.ok(result.enemy.items.every(Boolean))
  assert.ok(result.filled.includes('Crest'))
  assert.ok(result.enemyFilled.includes('Item 6'))
  assert.equal(result.trials, 24)
  for (const key of ['damage', 'healing', 'health', 'enemyHealth'])
    assert.ok(Number.isFinite(result.saved[key]))
  assert.ok(result.saved.damage > 0)
  assert.ok(result.saved.wins + result.saved.draws <= result.trials)
  assert.equal(result.minute, 30)
  assert.deepEqual(m, newMatch())
})

test('the chosen scoreboard opponent keeps real gear, progress and settings against both alternatives', () => {
  const m = newMatch()
  m.fight.minute = 36
  m.fight.seconds = 8
  m.fight.enemy = 5
  m.players[5] = player('grux')
  m.players[8] = {
    ...player('gadget'),
    role: 'Midlane',
    crest: 'obelisk',
    items: ['soulbinder', 'azure-core', 'spellbreaker', '', '', ''],
    conditions: { obeliskSouls: 27, farseer: 0, fda: 5 },
    planned: { 2: 'spellbreaker' },
  }
  const input = carry()
  Object.assign(input.data, {
    eternal: 'krix',
    minors: ['bulk', 'feeding-frenzy'],
    augment: 'martial-law',
    crest: 'ortus',
    conditions: { ortusTakedowns: 0, mantaLeaders: 4, mantaSiege: 0 },
  })
  const original = structuredClone({ m, input })
  const result = rateBuild(db, m, input, 'gadget')
  assert.deepEqual(rateBuild(db, m, input, 'gadget'), result)
  assert.deepEqual({ m, input }, original)
  assert.equal(result.enemyRecorded, true)
  assert.equal(result.enemy.role, 'Midlane')
  assert.equal(result.enemy.conditions.obeliskSouls, 27)
  assert.equal(result.enemy.conditions.farseer, 0)
  assert.equal(result.enemy.conditions.fda, 5)
  assert.equal(result.enemyProgression.duration, 36)
  assert.deepEqual(result.enemy.items.slice(0, 3), m.players[8].items.slice(0, 3))
  assert.ok(!result.enemyFilled.includes('Item 1'))
  assert.ok(result.enemyFilled.includes('Item 3'))
  assert.ok(result.enemyFilled.includes('Item 4'))
  assert.deepEqual(result.filled, [])
  assert.equal(result.seconds, 8)
  assert.equal(result.minute, 36)
  assert.equal(result.saved.player.conditions.mantaLeaders, 4)
  assert.ok(result.saved.synergies.some((text) => text.includes('Imperator')))
  for (const { player: p, progression } of [result.saved, result.quick]) {
    assert.equal(p.level, 18)
    assert.equal(p.conditions.ortusTakedowns, 0)
    assert.equal(progression.duration, 36)
    for (const key of ['hero', 'role', 'eternal', 'minors', 'augment', 'crest'])
      assert.deepEqual(p[key], input.data[key])
  }
})

test('purchase order changes the projected stacking window and provides a specific tradeoff', () => {
  const m = newMatch()
  m.fight.minute = 12
  const build = carry()
  const early = rateBuild(db, m, build, 'sevarog')
  build.data.items.push(build.data.items.shift())
  const late = rateBuild(db, m, build, 'sevarog')
  assert.equal(late.minute, 30)
  assert.ok(early.saved.player.conditions.mantaSiege > late.saved.player.conditions.mantaSiege)
  assert.ok(late.saved.timing.some((s) => s.includes('Manta Scythe')))
  assert.ok(late.saved.counters.some((s) => s.includes('Sevarog')))
  assert.deepEqual(early.quick, late.quick)
  build.data.role = 'Support'
  const support = rateBuild(db, m, build, 'sevarog')
  assert.equal(support.saved.player.conditions.mantaSiege, 0)
  assert.ok(support.saved.timing.some((s) => s.includes('Support')))
})

test('a scanned build keeps its original purchases alongside projected evolutions and inferred roles', () => {
  const m = newMatch()
  m.role = 'Jungle'
  m.players[9] = player('murdock')
  const data = {
    ...player('gadget'),
    items: ['orb-of-growth', 'soulbinder', 'azure-core', 'spellbreaker', 'orion', 'lifebinder'],
    crest: 'obelisk',
    conditions: { fda: 9 },
  }
  const result = rateBuild(db, m, { data, goal: 'burst' }, 'murdock')
  assert.equal(result.goal, 'burst')
  assert.equal(result.role, db.heroes.get('gadget').roles[0])
  assert.equal(result.enemy.role, 'Carry')
  assert.ok(result.filled.includes('Role'))
  assert.ok(result.enemyFilled.includes('Role'))
  assert.equal(result.saved.items[0], 'orb-of-growth')
  assert.equal(result.saved.player.items[0], 'orb-of-enlightenment')
  assert.equal(result.saved.player.conditions.fda, 9)
  assert.equal(result.quick.player.conditions.fda, 9)
  assert.ok(result.saved.player.conditions.obeliskSouls > 0)
  assert.equal(result.saved.player.conditions.obeliskSouls, result.quick.player.conditions.obeliskSouls)
})

test('rating requires a selected opponent, known hero and six legal finished items', () => {
  const m = newMatch()
  const input = carry()
  for (const enemy of [undefined, '', 'unknown'])
    assert.throws(() => rateBuild(db, m, input, enemy), /opponent/)
  for (const item of ['', 'obsolete', 'tunic', 'imperator', 'obelisk']) {
    input.data.items[0] = item
    assert.throws(() => rateBuild(db, m, input, 'steel'), /six/)
  }
  input.data.hero = 'missing'
  assert.throws(() => rateBuild(db, m, input, 'steel'), /hero/)
})

test('Eden gets no advice to rush a mana stack and the duel discloses active fight settings', () => {
  const match = newMatch()
  match.fight.objectives = { prime: 'us' }
  match.fight.terrain = 'enemy-tower'
  const build = carry()
  build.data.hero = 'eden'
  build.data.items[3] = 'resolution'
  const result = rateBuild(db, match, build, 'steel')
  assert.ok(!result.saved.timing.some((s) => s.includes('Resolution')))
  assert.equal(result.fight.terrain, 'enemy-tower')
  assert.equal(result.fight.objectives.prime, 'us')
})

test('rating an enemy keeps the hero on the right against recorded allies, including the player', () => {
  const match = newMatch()
  match.fight.terrain = 'ally-tower'
  match.role = 'Support'
  match.players[0] = {
    ...player('steel'),
    items: ['overlord', '', '', '', '', ''],
    conditions: { devourerUnits: 0 },
  }
  const build = { ...carry(), seat: 8 }
  match.players[8] = build.data
  const result = rateBuild(db, match, build, 'steel')
  assert.equal(result.enemyRecorded, true)
  assert.equal(result.enemy.role, 'Support')
  assert.equal(result.enemy.items[0], 'overlord')
  assert.equal(result.enemy.conditions.devourerUnits, 0)
  assert.equal(result.subject, 8)
  assert.equal(result.fight.ally, 0)
  assert.equal(result.fight.enemy, 8)
  assert.equal(result.fight.terrain, 'ally-tower')
  const flipped = rateBuild(db, match, { data: result.enemy, seat: 0 }, 'murdock')
  assert.equal(flipped.enemy.hero, 'murdock')
  assert.ok(result.saved.damage > 0)
  assert.ok(flipped.saved.damage > 0)
  match.fight.objectives = { mini: 'p0', prime: 'us', primeLost: [0] }
  const sample = rateBuild(db, match, build, 'gadget')
  assert.equal(sample.enemyRecorded, false)
  assert.equal(sample.fight.objectives.mini, undefined)
  assert.deepEqual(sample.fight.objectives.primeLost, [])
  assert.deepEqual(match.fight.objectives.primeLost, [0])
})
