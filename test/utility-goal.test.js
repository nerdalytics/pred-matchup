import assert from 'node:assert/strict'
import test from 'node:test'
import { profileFor } from '../fight-profile.js'
import { itemGoal } from '../item-goals.js'
import { newMatch, player } from '../match.js'
import { close, db } from '../qa/fight-fixture.js'
import { utilityValue } from '../utility-goal.js'

const profile = (hero, items = [], extra = {}) =>
  profileFor(db, { ...player(hero), level: 18, items, ...extra })
const points = (hero, items, targets = [], extra) =>
  utilityValue(db, profile(hero, items, extra), targets, 20)

test('Utility favors haste and a usable spell shield, counting only one blocking effect', () => {
  const magic = (...items) => points('gadget', items)
  const physical = (...items) => points('kira', items)
  assert.ok(magic('timewarp') > magic('combustion'))
  assert.ok(magic('spellbreaker') > magic('noxia'))
  assert.ok(physical('mesmer') > physical('spellbreaker'))
  close(magic('mesmer', 'spellbreaker'), magic('spellbreaker'))
  const extra = physical('mesmer', 'spellbreaker') - physical('mesmer')
  assert.ok(extra > 0 && extra < physical('spellbreaker'))
  assert.ok(points('gadget', ['spellbreaker'], [profile('steel')]) > magic('spellbreaker'))
  assert.equal(points('kira', ['elysia'], [], { level: 1 }), 0)
  assert.ok(points('kira', ['elysia']) > 0)
})

test('Utility reacts to visible heroes, inventory and blessings without stacking the same counter', () => {
  const enemy = profile('kira')
  const healer = profile('kira', ['terminus'])
  const score = (items, targets) => points('gadget', items, targets)
  const blight = ['tainted-scepter']
  const withSecond = [...blight, 'tainted-totem']
  assert.ok(score(blight, [healer]) > score(blight, [enemy]))
  close(score(blight, [healer, profile('narbash')]), score(blight, [healer]))
  close(score(withSecond, [healer]) - score(blight, [healer]), score(withSecond, []) - score(blight, []))
  assert.ok(score(['astral-catalyst'], [healer]) > score(['astral-catalyst'], [enemy]))
  assert.ok(
    score(['demon-edge'], [profile('kira', [], { eternal: 'idrisil' })]) > score(['demon-edge'], [enemy]),
  )
  const converted = profile('kira', ['imperator'], {
    eternal: 'demiurge',
    minors: ['tri-core', 'cursed-corrupted'],
  })
  assert.ok(score(['wardens-faith'], [enemy]) > score(['wardens-faith'], [converted]))
  assert.ok(score(['giants-ring'], [enemy]) > score(['giants-ring'], [profile('gadget')]))
})

test('Utility respects damage and distance requirements for anti-heal', () => {
  const healer = profile('khaimera')
  const idle = (id, item) => points(id, [item])
  const benefit = (id, item, enemy = healer) => points(id, [item], [enemy]) - idle(id, item)
  close(benefit('kira', 'tainted-scepter'), 0)
  close(benefit('grim-exe', 'tainted-trident'), 0)
  assert.ok(benefit('kira', 'tainted-trident') > 0)
  assert.ok(benefit('grim-exe', 'tainted-scepter') > 0)
  assert.ok(benefit('kira', 'tainted-bastion', profile('narbash')) > 0)
  close(benefit('kira', 'tainted-bastion'), 0)
  const distant = profile('kira', ['terminus'])
  assert.ok(benefit('adele', 'tainted-charm', distant) > benefit('gadget', 'tainted-charm', distant))
})

test('a trained anti-heal option in the draft removes the duplicate Blight bonus', () => {
  const targets = [profile('khaimera')]
  const bonus = (hero, draft) => {
    const gain = (foes) => points(hero, ['tainted-totem'], foes, draft) - points(hero, [], foes, draft)
    return gain(targets) - gain([])
  }
  const wounds = { eternal: 'krix', minors: ['festering-wounds', 'thick-hide'] }
  close(bonus('steel', wounds), 0)
  assert.ok(bonus('greystone', wounds) > 0)
  close(bonus('greystone', { augment: 'tainted-oath' }), 0)
  assert.equal(utilityValue(db, profile('kira', ['elysia']), [], 0), 0)
})

test('cleanse, tenacity, peel and ally buffs depend on the matchup and selected augment', () => {
  const mobile = [profile('kira')]
  const engage = [profile('steel')]
  assert.ok(points('muriel', ['legacy'], engage) > points('muriel', ['legacy'], mobile))
  assert.ok(points('muriel', ['enras-blessing'], engage) > points('muriel', ['enras-blessing'], mobile))
  assert.ok(points('gadget', ['dreambinder'], mobile) > points('gadget', ['dreambinder']))
  assert.ok(points('gadget', ['dawnstar'], engage) > points('gadget', ['dawnstar'], mobile))
  const tear = ['crystal-tear']
  assert.ok(points('dekker', tear, [], { augment: 'polarity-strike' }) > points('dekker', tear))
})

test('Utility measures new casts from the rotation model and leaves the match unchanged', () => {
  const m = newMatch()
  m.view = 'In game'
  m.players[0] = { ...player('gadget'), level: 18 }
  const timewarp = db.items.get('timewarp')
  const short = structuredClone(m)
  short.fight.seconds = 5
  const original = structuredClone(m)
  const goal = (match) => itemGoal(db, match, 0, 'utility')
  const gain = (match) => goal(match).evaluate(0, timewarp).gain
  assert.ok(gain(m) > gain(short))
  const noxia = db.items.get('noxia')
  close(gain(short), goal(short).evaluate(0, noxia).gain)
  assert.deepEqual(m, original)
  m.players[0].items[0] = timewarp.id
  assert.ok(goal(m).evaluate(0, noxia).gain < 0)
})
