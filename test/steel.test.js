import assert from 'node:assert/strict'
import test from 'node:test'
import { applyControl } from '../cc.js'
import { basic } from '../combat-effects.js'
import { skirmish } from '../fight.js'
import { fightSettings } from '../match.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'
import { shieldBlocks, steelEngageDistance, steelReady } from '../steel.js'

const steel = (options = {}) => fighter(0, 0, 'steel', options)
const foe = (i = 5, x = 600) => fighter(i, x, 'murdock')

test('Rush sweeps the charge once, keeps the victim in front and lines up a frontal stun', () => {
  const a = steel(),
    b = foe(),
    c = foe(6, 250),
    d = foe(7, 300),
    e = foe(8, -100)
  c.y = 140
  d.y = 151
  fire(a, b, 'primary', 0, [a], [b, c, d, e])
  assert.equal(applyControl(b, a, { stun: 1 }, 0.125), false)
  advance(a, 0, 0.375)
  close(a.x, 850)
  close(b.x, 975)
  close(c.x, 975)
  close(c.y, 140)
  close(a.damage, 490)
  close(b.ccUntil, 1.125)
  close(c.ccUntil, 0.875)
  assert.equal(d.hp, d.max)
  assert.equal(e.hp, e.max)
  d.x = 800
  fire(a, b, 'alternative', 1, [a], [b, c, d])
  close(b.ccUntil, 1.75)
  close(c.ccUntil, 1.75)
  assert.equal(d.hp, d.max)
  assert.ok(a.interactions.has('Shield Bash · chained stun'))
  assert.ok(applyControl(b, a, { stun: 1 }, 1))
})

test('Rush can miss, respect a ward or deal damage without dragging an immune enemy', () => {
  for (const mode of ['miss', 'immune', 'ward', 'channel']) {
    const a = steel(),
      b = foe()
    if (mode === 'immune') b.immuneUntil = 1
    if (mode === 'ward') b.fengWard = 1
    if (mode === 'channel') b.obliteratorUntil = b.channelUntil = 1
    fire(a, b, 'primary', 0, [a], [b], () => (mode === 'miss' ? 1 : 0))
    advance(a, 0, 0.375)
    close(b.x, 600)
    assert.equal(b.hp < b.max, mode === 'immune' || mode === 'channel')
    assert.equal(b.ccUntil > 0, mode === 'channel')
  }
})

test('Steel leaps to peel for his ally or push back toward the team', () => {
  for (const protect of [true, false]) {
    const a = steel(),
      ally = fighter(1, -100, 'kira'),
      b = foe(5, 1000)
    a.support = protect
    a.style = protect ? 'protect' : 'pressure'
    a.allies = [a, ally]
    assert.equal(steelEngageDistance(a, 0), 1300)
    fire(a, b, 'ultimate', 0, [a, ally])
    advance(a, 0, 0.875)
    close(a.x, 0)
    close(b.ccUntil, 0)
    advance(a, 0.875, 1)
    close(a.x, protect ? 820 : 1180)
    close(b.ccUntil, 2.75)
    fire(a, b, 'primary', 2.25)
    advance(a, 2.25, 2.625)
    assert.equal(b.x > 1000, protect)
    close(b.x, protect ? 1375 : 625)
  }
})

test('Slam lands at a committed location after one second and checks its radius at impact', () => {
  const a = steel(),
    b = foe(),
    edge = foe(6, 1300),
    late = foe(7, 1500)
  fire(a, b, 'ultimate', 0, [a], [b, edge, late])
  b.y = 701
  late.x = 500
  advance(a, 0, 1)
  close(b.ccUntil, 0)
  close(edge.ccUntil, 2.75)
  close(late.ccUntil, 2.75)
  const crash = steel({ augment: 'colossal-crash' })
  assert.equal(steelEngageDistance(crash, 0), 1430)
  assert.equal(steelReady(crash, spell(crash, 'ultimate'), b, 0, 1431), false)
})

test('Force Shield blocks incoming shots across the segment but not friendly fire, melee or attacks past its edge', () => {
  const a = steel(),
    b = foe(),
    ally = fighter(1, -100, 'kira')
  fire(a, b, 'secondary', 0, [a, ally])
  basic(b, ally, 0, () => 0.8, [a, ally])
  assert.equal(ally.hp, ally.max)
  assert.equal(b.shots, 0)
  basic(ally, b, 0, () => 0.8, [b])
  assert.ok(b.hp < b.max)
  b.x = 200
  assert.equal(shieldBlocks(b, a, 0, [], 'basic'), false)
  b.x = 600
  b.y = 1100
  assert.equal(shieldBlocks(b, a, 0, [], 'basic'), false)
  b.y = 0
  assert.ok(shieldBlocks(b, a, 3.875, [], 'basic'))
  assert.equal(shieldBlocks(b, a, 4, [], 'basic'), false)
  assert.equal(shieldBlocks(fighter(5, 600, 'grux'), a, 1, [], 'basic'), false)
  assert.equal(shieldBlocks(b, a, 0, [], 'secondary'), false)
})

test('Crossing a Force Shield deals damage and slows once per victim, with no free damage on cast', () => {
  const a = steel(),
    b = foe(),
    c = foe(6, 800)
  fire(a, b, 'secondary', 0, [a], [b, c])
  close(a.damage, 0)
  b.x = 120
  advance(a, 0, 0.125)
  close(a.damage, 150)
  close(b.slow, 0.45)
  close(b.slowUntil, 1.125)
  b.x = 900
  c.x = 100
  advance(a, 0.125, 0.25)
  close(a.damage, 300)
  close(b.slowUntil, 1.125)
  close(c.slowUntil, 1.25)
})

test('Adaptive Force uses shorter walls and a spare charge after the first expires', () => {
  const a = steel({ augment: 'adaptive-force' }),
    b = foe()
  const barrier = spell(a, 'secondary')
  fire(a, b, 'secondary', 0)
  // The wall is halfway between them. The shot crosses at half the y offset.
  b.y = 300
  assert.ok(shieldBlocks(b, a, 1, [], 'basic'))
  b.y = 302
  assert.equal(shieldBlocks(b, a, 1, [], 'basic'), false)
  close(a.cd.secondary, 0)
  assert.equal(steelReady(a, barrier, b, 1, 900), false)
  assert.ok(steelReady(a, barrier, b, 4, 900))
  fire(a, b, 'secondary', 4)
  close(a.cd.secondary, 13)
})

test('A wall blocks a projectile after payment. Knock Knock still hits a nearer interceptor on the same side', () => {
  const a = steel(),
    b = fighter(5, 800, 'wraith'),
    c = fighter(1, 600, 'kira'),
    r = fighter(6, 700, 'rampage')
  fire(a, b, 'secondary', 0)
  const mana = r.mana
  fire(r, a, 'primary', 0.125)
  assert.ok(r.mana < mana)
  assert.ok(r.cd.primary > 0)
  close(a.ccUntil, 0)
  close(r.damage, 0)
  fire(b, a, 'alternative', 0.25, [b], [a, c])
  assert.ok(c.hp < c.max)
  assert.equal(a.hp, a.max)
  fire(b, a, 'alternative', 1)
  assert.equal(a.hp, a.max)
})

test('Automatic Steel keeps Rush and Bash together before spending the longer Slam windup', () => {
  const profiles = [steel()]
  profiles[5] = foe()
  profiles[5].spells = []
  const side = { aim: 100, blink: 'off' }
  const fight = fightSettings({ seconds: 6, sides: [side, side] })
  const result = skirmish(profiles, fight, 1, { seats: [0, 5], plans: {} })
  assert.deepEqual(
    result.fighters[0].openingCasts.map((e) => e.slot),
    ['primary', 'alternative', 'ultimate', 'secondary'],
  )
  assert.ok(result.fighters[0].interactions.includes('Shield Bash · chained stun'))
  assert.ok(result.fighters[1].disabled > result.fighters[1].longest)
})
