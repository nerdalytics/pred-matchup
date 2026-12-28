import assert from 'node:assert/strict'
import test from 'node:test'
import { goalLabels, itemGoal } from '../item-goals.js'
import { newMatch, player } from '../match.js'
import { db, fighter, fire } from '../qa/fight-fixture.js'

function matchup(hero = 'kira') {
  const match = newMatch()
  match.players[0] = player(hero)
  return match
}

const tank = (m, seat = 0) => itemGoal(db, m, seat, 'tank')
const gain = (goal, item) => goal.evaluate(0, db.items.get(item)).gain

test('Anti-tank uses a visible example build in an empty draft and accounts for both kinds of armor', () => {
  assert.equal(goalLabels.tank, 'Anti-tank')
  const m = matchup()
  const before = structuredClone(m)
  const goal = tank(m)
  assert.match(goal.context, /example tank.*Steel.*5066 HP.*Lv 18/i)
  assert.ok(gain(goal, 'demolisher') > gain(itemGoal(db, m, 0, 'overpower'), 'demolisher'))
  assert.ok(gain(goal, 'sky-splitter') > gain(goal, 'lifecore'))
  assert.deepEqual(m, before)
  const mage = matchup('argus')
  assert.ok(gain(tank(mage), 'caustica') > gain(itemGoal(db, mage, 0, 'overpower'), 'caustica'))
  assert.ok(gain(tank(mage), 'megacosm') > gain(tank(mage), 'lifecore'))
})

test('Anti-tank follows defensive gear across lanes and respects explicit targets and team sides', () => {
  const m = matchup()
  m.players[5] = { ...player('murdock'), role: 'Carry' }
  m.players[6] = player('steel')
  const current = tank(m)
  assert.match(current.context, /Steel/)
  assert.match(itemGoal(db, m, 0, 'overpower').context, /Murdock/)
  assert.match(tank(m, 6).context, /Kira/)
  m.players[5].items[0] = 'stonewall'
  m.players[5].items[1] = 'frostguard'
  assert.match(tank(m).context, /Murdock/)
  assert.match(current.context, /Steel/)
  m.players[0].opponent = 'steel'
  assert.match(tank(m).context, /Steel/)
  m.fight.enemy = 5
  assert.match(tank(m).context, /Murdock/)
  m.fight.group = { seats: [0, 5, 6], plans: { 0: { target: 6 } } }
  assert.match(tank(m).context, /Steel/)
})

test('Custom HP isolates max and current health damage from penetration and role guesses', () => {
  const m = matchup()
  const p = m.players[0]
  p.opponent = 'manual'
  m.players[5] = player('steel')
  p.targetMax = 2000
  const low = tank(m)
  p.targetMax = 6000
  const high = tank(m)
  assert.match(high.context, /6000 HP/)
  assert.ok(gain(high, 'mutilator') > gain(low, 'mutilator'))
  assert.ok(gain(high, 'sky-splitter') > gain(low, 'sky-splitter'))
  p.targetHp = 25
  assert.ok(gain(tank(m), 'sky-splitter') < gain(high, 'sky-splitter'))
})

test('An HP value entered before choosing any opponent overrides the tank example', () => {
  const match = matchup('wraith')
  match.view = 'In game'
  assert.match(tank(match).context, /target Lv 18/)
  match.players[0].targetMax = 7750
  assert.match(tank(match).context, /custom target.*7750 HP/)
  match.players[5] = player('steel')
  assert.match(tank(match).context, /Steel/)
})

test('Armor shred builds over time, stays below its cap, and honors fixed stacks without mutating a build', () => {
  for (const [hero, item, key, cap] of [
    ['kira', 'viper', 'corrode', 6],
    ['argus', 'magnify', 'magnify', 5],
  ]) {
    const m = matchup(hero)
    const p = m.players[0]
    p.items[0] = item
    const reference = structuredClone(p)
    const goal = tank(m)
    const at = (n) => goal.value({ ...p, conditions: { [key]: n } })
    assert.ok(at(1) < goal.value(p))
    assert.ok(goal.value(p) < at(cap))
    assert.deepEqual(p, reference)
  }
})

test('Only damaging slots feed Megacosm and Noxia, and Infernum requires fast enough hits', () => {
  // Remove each item's stats to isolate the passive from haste, AP, and penetration.
  const isolated = { ...db, itemStats: { ...db.itemStats, noxia: {}, megacosm: {}, infernum: {} } }
  const damage = (hero, item, primary = 0, secondary = 0) => {
    const m = matchup(hero)
    const goal = itemGoal(isolated, m, 0, 'tank')
    const p = { ...m.players[0], ranks: { primary, secondary, alternative: 0, ultimate: 0 } }
    return goal.value({ ...p, items: [item] }) - goal.value(p)
  }
  assert.equal(damage('argus', 'megacosm'), 0)
  assert.ok(damage('argus', 'megacosm', 5) > 0)
  assert.equal(damage('argus', 'noxia', 5), 0)
  assert.ok(damage('argus', 'noxia', 5, 5) > 0)
  assert.equal(damage('kira', 'noxia', 5, 5), 0)
  assert.equal(damage('argus', 'infernum'), 0)
  assert.ok(damage('eden', 'infernum') > 0)
})

test('Magnify still shreds after three seconds and expires exactly at 3.5 seconds', () => {
  function secondHit(time) {
    const a = fighter(0, 0, 'argus', { items: ['magnify'] })
    const b = fighter(5, 100, 'steel')
    b.stats.magicalArmor = 100
    fire(a, b, 'primary', 0)
    const first = a.damage
    fire(a, b, 'primary', time)
    return { hits: b.magnify, damage: a.damage - first }
  }
  const retained = secondHit(3.375)
  const expired = secondHit(3.5)
  assert.equal(retained.hits, 2)
  assert.equal(expired.hits, 1)
  assert.ok(retained.damage > expired.damage)
})

test('Anti-tank keeps Manta farm power without assuming isolation, and only counts Corrode once', () => {
  // Items with no base stats let us measure each passive independently.
  const isolated = {
    ...db,
    itemStats: { ...db.itemStats, 'manta-scythe': {}, basilisk: {}, 'ruthless-broadsword': {} },
  }
  const m = matchup()
  const p = m.players[0]
  const tankGoal = itemGoal(isolated, m, 0, 'tank')
  const solo = itemGoal(isolated, m, 0, 'overpower')
  const withManta = { ...p, items: ['manta-scythe'] }
  assert.equal(tankGoal.value(withManta), tankGoal.value(p))
  assert.ok(tankGoal.value({ ...withManta, conditions: { mantaSiege: 10 } }) > tankGoal.value(withManta))
  assert.ok(solo.value(withManta) > solo.value(p))
  const one = tankGoal.value({ ...p, items: ['basilisk'] })
  assert.ok(one > tankGoal.value(p))
  assert.equal(tankGoal.value({ ...p, items: ['basilisk', 'ruthless-broadsword'] }), one)
})
