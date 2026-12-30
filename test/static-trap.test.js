import assert from 'node:assert/strict'
import test from 'node:test'
import { assassinMovement } from '../hero-events.js'
import { advance, close, fighter, fire } from '../qa/fight-fixture.js'
import { watchTraps } from '../static-trap.js'

test('walking back into a trap consumes Safeguard and doubles both bonuses on contact', () => {
  const a = fighter(0, 0, 'murdock')
  const b = fighter(5, 500, 'feng-mao')
  fire(a, b, 'primary', 0)
  b.x = 800
  advance(b, 0, 0.75)
  const base = b.heroPower
  assert.ok(base > 0)
  fire(b, a, 'primary', 0.75)
  b.x = 650
  advance(b, 0.75, 0.875)
  assert.equal(a.traps.length, 0)
  assert.equal(b.fengWard, 0)
  assert.equal(b.rootUntil, undefined)
  close(b.hp, b.max)
  close(b.heroPower, 2 * base)
  close(assassinMovement(b, 0.875), 1.12)
  advance(b, 0.875, 5.875)
  close(b.heroPower, base)
  close(assassinMovement(b, 5.875), 1.06)
  close(b.hp, b.max)
})

test('a different hero can consume a trap once, including a late arrival', () => {
  for (const late of [false, true]) {
    const a = fighter(0, 0, 'murdock')
    const b = fighter(5, 500, 'steel')
    const c = fighter(6, 500, 'morigesh')
    fire(a, b, 'primary', 0, [a], late ? [b] : [b, c])
    b.x = 800
    advance(b, 0, 1)
    if (late) watchTraps(c, a)
    advance(c, 1, 1.125)
    assert.ok(c.hp < c.max)
    close(c.rootUntil, 2.625)
    b.x = 500
    advance(b, 1, 1.25)
    close(b.hp, b.max)
    assert.equal(b.rootUntil, undefined)
  }
})

test('Sting Operation adds two reserve charges and 20% radius, keeping the original recharge deadline', () => {
  for (const augment of ['', 'sting-operation']) {
    const a = fighter(0, 0, 'murdock', { augment })
    const b = fighter(5, 500, 'morigesh')
    fire(a, b, 'primary', 0)
    const cooldown = a.cd.primary
    assert.equal(a.trapCharges, augment ? 3 : 1)
    b.x = 680
    advance(b, 0, 1)
    assert.equal(b.hp < b.max, Boolean(augment))
    fire(a, b, 'primary', 1)
    close(a.cd.primary, cooldown)
    assert.equal(a.trapCharges, augment ? 2 : 0)
    fire(a, b, 'primary', cooldown)
    close(a.cd.primary, 2 * cooldown)
    assert.equal(a.trapCharges, augment ? 2 : 0)
    fire(a, b, 'primary', 4 * cooldown)
    close(a.cd.primary, 5 * cooldown)
    assert.equal(a.trapCharges, augment ? 3 : 1)
  }
})

test('the oldest trap retires at the placement cap and the last trap expires even without contact', () => {
  const a = fighter(0, 0, 'murdock', { augment: 'sting-operation', ranks: { primary: 1 } })
  const b = fighter(5, 0, 'morigesh')
  for (let i = 0; i < 4; i++) {
    b.x = 350 * i
    fire(a, b, 'primary', i)
  }
  assert.deepEqual(
    a.traps.map((trap) => trap.x),
    [350, 700, 1050],
  )
  b.x = 0
  advance(b, 3, 43)
  close(b.hp, b.max)
  assert.equal(a.traps.length, 1)
  b.x = 1050
  advance(b, 43, 43.125)
  assert.equal(a.traps.length, 0)
  close(b.hp, b.max)
})
