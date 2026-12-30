import { strict as assert } from 'node:assert'
import test from 'node:test'
import { applyControl } from '../cc.js'
import { advance, close, fighter, fire } from '../qa/fight-fixture.js'

function target(index = 5, x = 1000, y = 0) {
  const b = fighter(index, x, 'murdock')
  b.stats.physicalArmor = 0
  b.y = y
  return b
}

const artillery = () => fighter(0, 0, 'skylar', { augment: 'atomised-artillery' })

test('Atomiser charges before launch and uses the missing health at impact', () => {
  const a = fighter(0, 0, 'skylar')
  const b = target()
  fire(a, b, 'ultimate', 0)
  close(a.channelUntil, 0.6)
  advance(a, 0, 0.875)
  assert.equal(b.hp, b.max)
  b.hp -= 100
  advance(a, 0.875, 1)
  close(b.max - b.hp, 100 + 480 + 30)
})

test('a stun during the charge disables Skylar without cancelling Atomiser', () => {
  const a = fighter(0, 0, 'skylar')
  const b = target()
  fire(a, b, 'ultimate', 0)
  advance(a, 0, 0.25)
  applyControl(b, a, { stun: 1 }, 0.25)
  close(a.channelUntil, 0.6)
  advance(a, 0.25, 1)
  assert.ok(a.ccUntil > 1)
  close(b.max - b.hp, 480)
  assert.ok(!a.interactions.has('Channel interrupted'))
})

test('Artillery fires three 60% blasts through silence and recalculates missing health per blast', () => {
  const a = artillery()
  const b = target()
  fire(a, b, 'ultimate', 0)
  advance(a, 0, 0.75)
  assert.equal(b.hp, b.max)
  applyControl(b, a, { rank: 1, control: { kind: 'silence', duration: [2] } }, 0.75)
  close(a.channelUntil, 1.9)
  let lost = 0
  let start = 0.75
  for (const impact of [1, 1.625, 2.375]) {
    advance(a, start, impact - 0.125)
    close(b.max - b.hp, lost)
    advance(a, impact - 0.125, impact)
    assert.ok(a.silenceUntil > impact)
    lost += 0.6 * (480 + 0.3 * lost)
    close(b.max - b.hp, lost)
    start = impact
  }
})

test('a sidestep dodges a released orb and a missed second aim does not cancel the third', () => {
  const a = artillery()
  const b = target()
  const rolls = [0, 1, 0]
  fire(a, b, 'ultimate', 0, [a], [b], () => rolls.shift())
  advance(a, 0, 0.625)
  b.y = 400
  advance(a, 0.625, 2)
  assert.equal(b.hp, b.max)
  assert.equal(rolls.length, 0)
  advance(a, 2, 3)
  close(b.max - b.hp, 288)
})

test('Artillery can aim subsequent shots at another enemy after a kill', () => {
  const a = artillery()
  const b = target()
  const other = target(6, 0, 700)
  b.hp = 1
  fire(a, b, 'ultimate', 0, [a], [b, other])
  advance(a, 0, 1)
  assert.equal(b.hp, 0)
  advance(a, 1, 3)
  close(other.max - other.hp, 288 + 0.6 * (480 + 0.3 * 288))
})

test('a warded first hero intercepts Atomiser and the 450-unit splash affects nearby enemies', () => {
  const a = fighter(0, 0, 'skylar')
  const b = target()
  const front = fighter(6, 250, 'feng-mao')
  const edge = target(7, 250, 450)
  const outside = target(8, 250, 451)
  const behind = target(9, 400)
  fire(a, b, 'ultimate', 0, [a], [b, behind, front, edge, outside])
  advance(a, 0, 0.625)
  fire(front, a, 'primary', 0.625)
  advance(a, 0.625, 2)
  assert.equal(front.fengWard, 0)
  assert.equal(front.hp, front.max)
  assert.equal(b.hp, b.max)
  assert.equal(outside.hp, outside.max)
  close(edge.max - edge.hp, 480)
  close(behind.max - behind.hp, 480)
})

test('a Force Shield placed after launch stops the orb before contact', () => {
  const a = fighter(0, 0, 'skylar')
  const b = target()
  const steel = fighter(6, 700, 'steel')
  steel.y = 300
  fire(a, b, 'ultimate', 0, [a], [b, steel])
  advance(a, 0, 0.75)
  steel.forceWall = { x: 700, y: 0, dir: { x: 1, y: 0 }, halfWidth: 400, until: 3 }
  advance(a, 0.75, 2)
  assert.ok(steel.interactions.has('Force Shield · projectile blocked'))
  assert.equal(a.damage, 0)
})
