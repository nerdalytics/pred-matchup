import { strict as assert } from 'node:assert'
import test from 'node:test'
import { basic, cast, upkeep } from '../combat-effects.js'
import { fighter as actor, close, spell, fire as use } from '../qa/fight-fixture.js'

function fighter(x = 0, options = {}) {
  const a = actor(0, x, 'howitzer', options)
  a.stats.physicalArmor = 0
  a.mana = 0
  return a
}
const fire = (a, b, slot, t = 0, enemies = [b], aim = 1) => use(a, b, slot, t, [a], enemies, () => 1 - aim)
const strike = (a, b, t, enemies = [b]) => basic(a, b, t, () => 0.99, enemies)

test('Armed Salvo splashes once, restores only damage dealt to heroes and recharges five seconds per cast', () => {
  const a = fighter()
  const b = fighter(500)
  const near = fighter(700)
  const far = fighter(701)
  near.hp = 10
  strike(a, b, 0, [b, near, far])
  close(a.mana, 115)
  assert.equal(near.hp, 0)
  assert.equal(far.hp, far.max)
  assert.equal(a.salvoReady, 7.5)
  assert.deepEqual([...a.interactions], ['Armed Salvo hit'])
  const hp = b.hp
  strike(a, b, 1)
  close(hp - b.hp, a.basics[0].value)
  fire(a, b, 'alternative', 1, [b], 0)
  close(a.salvoReady, 2.5)
  fire(a, b, 'secondary', 2, [b], 0)
  close(a.salvoReady, 2)
  a.mana = a.stats.mana - 10
  strike(a, b, 2)
  close(a.mana, a.stats.mana)
  close(a.salvoReady, 9.5)
})

test('R2000 charges before travel and hits an area fixed at release even if the primary target blinks away', () => {
  const a = fighter()
  const b = fighter(1000)
  const near = fighter(1320)
  const far = fighter(1321)
  fire(a, b, 'primary', 0, [b, near, far])
  upkeep(a, 0.5, 0.125)
  assert.equal(a.damage, 0)
  assert.equal(a.hoverSpeed, 0.6)
  upkeep(a, 0.625, 0.125)
  assert.equal(a.damage, 0)
  b.x = 300
  upkeep(a, 0.875, 0.125)
  close(near.max - near.hp, 280)
  assert.equal(b.hp, b.max)
  assert.equal(far.hp, far.max)
})

test('R2000 can fire early against a fleeing target or lose the charge to a stun', () => {
  const a = fighter()
  const b = fighter(1750)
  fire(a, b, 'primary')
  b.x = 1900
  upkeep(a, 0.25, 0.125)
  upkeep(a, 0.75, 0.125)
  close(a.damage, 280 * (0.65 + (0.35 * 0.25) / 0.6))
  const other = fighter()
  fire(other, b, 'primary')
  other.ccUntil = 1
  upkeep(other, 0.25, 0.125)
  upkeep(other, 2, 0.125)
  assert.equal(other.damage, 0)
})

test('H11 slows again on a different mine, uses the reduced repeat damage and cannot reuse spent mines', () => {
  const a = fighter(0, { eternal: 'knell' })
  const b = fighter(600)
  const near = fighter(920)
  near.immuneUntil = 2
  fire(a, b, 'alternative', 0, [b, near])
  close(b.max - b.hp, 120)
  close(b.slow, 0.46)
  b.x = 920
  upkeep(a, 0.125, 0.125)
  upkeep(a, 0.25, 0.125)
  close(b.max - b.hp, 156)
  close(b.slowUntil, 1.625)
  close(near.max - near.hp, 120)
  assert.equal(near.slowUntil, undefined)
  assert.equal(b.rustStacks, 1)
  b.x = 280
  upkeep(a, 7, 0.125)
  close(b.max - b.hp, 156)
})

test('Land Mine detonates on arrival, respects immunity, and expires if no target steps into range', () => {
  const a = fighter(0, { augment: 'blast-off' })
  const b = fighter(1200)
  const immune = fighter(1300)
  immune.immuneUntil = 3
  fire(a, b, 'secondary', 0, [b, immune])
  upkeep(a, 0.375, 0.125)
  assert.equal(a.damage, 0)
  upkeep(a, 0.5, 0.125)
  close(b.max - b.hp, 230)
  close(b.ccUntil, 1)
  close(b.x, 1915)
  close(immune.x, 1300)
  close(immune.ccUntil, 0)
  const missed = fighter()
  fire(missed, b, 'secondary')
  b.x = 800
  upkeep(missed, 1, 0.125)
  upkeep(missed, 4, 0.125)
  assert.equal(missed.landMine, null)
  close(missed.damage, 0)
})

test('Make It Rain rolls each missile, applies one proc per target and tracks moving opponents for four seconds', () => {
  const a = fighter(0, { eternal: 'knell', augment: 'combat-thrusters' })
  const b = fighter(600)
  const near = fighter(800)
  let rolls = 0
  cast(a, b, spell(a, 'ultimate'), 0, () => rolls++ % 2, 0.5, [a], 0, [b, near])
  close(a.hoverUntil, 4)
  close(a.hoverSpeed, 1.95)
  assert.equal(a.damage, 0)
  upkeep(a, 1, 0.125)
  close(b.max - b.hp, 124)
  near.x = 1300
  upkeep(a, 4, 0.125)
  assert.equal(rolls, 32)
  close(b.max - b.hp, 496)
  close(near.max - near.hp, 124)
  assert.equal(b.rustStacks, 1)
  assert.equal(a.barrage, null)
})

test('Make It Rain can switch to a surviving target and loses the remaining salvos to an interrupt', () => {
  const a = fighter()
  const b = fighter(400)
  const other = fighter(900)
  const far = fighter(1400)
  b.hp = 5
  fire(a, b, 'ultimate', 0, [b, far, other])
  upkeep(a, 1, 0.125)
  upkeep(a, 2, 0.125)
  assert.equal(b.hp, 0)
  assert.equal(far.hp, far.max)
  close(other.max - other.hp, 248)
  a.silenceUntil = 3
  upkeep(a, 2.5, 0.125)
  upkeep(a, 4, 0.125)
  close(other.max - other.hp, 248)
  close(a.hoverUntil, 2.5)
})
