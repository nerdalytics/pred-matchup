import assert from 'node:assert/strict'
import test from 'node:test'
import { arcaneMoveSpeed } from '../argus.js'
import { attackInterval, basic } from '../combat-effects.js'
import { cancelCasts } from '../hero-timing.js'
import { close, fighter, fire } from '../qa/fight-fixture.js'

const target = (seat = 5) => {
  const b = fighter(seat, 200, 'murdock')
  b.max = b.hp = b.stats.health = 100000
  return b
}
const crunch = (count = 0) => fighter(0, 0, 'crunch', {
  augment: 'combo-crunch', conditions: { 'augment-crunch-combo-crunch': count },
})
const argus = (count = 0) => fighter(0, 0, 'argus', {
  augment: 'arcane-engine', conditions: { 'augment-argus-arcane-engine': count },
})
function punch(a, b, t) {
  fire(a, b, 'primary', t)
  basic(a, b, t + 0.125, () => 1, [b])
}

test('Combo Crunch stacks only on empowered damage, caps at four and expires after the last hit', () => {
  const a = crunch()
  const b = target()
  const initial = attackInterval(a, 0)
  basic(a, b, 0, () => 1, [b])
  close(attackInterval(a, 0), initial)
  for (let i = 1; i <= 5; i++) {
    punch(a, b, i)
    close(attackInterval(a, i + 0.125), initial / (1 + 0.075 * Math.min(i, 4)))
  }
  close(attackInterval(a, 8), initial / 1.3)
  close(attackInterval(a, 8.125), initial)
  punch(a, b, 9)
  close(attackInterval(a, 10), initial / 1.075)
  cancelCasts(a, 10)
  close(attackInterval(a, 10), initial)
})

test('shields prevent a Combo Crunch stack and manually entered stacks remain fixed', () => {
  const b = target()
  b.shields.push({ amount: 9000, until: 5 })
  const a = crunch()
  const initial = attackInterval(a, 0)
  punch(a, b, 0)
  close(attackInterval(a, 0.125), initial)
  const fixed = crunch(2)
  punch(fixed, b, 6)
  close(attackInterval(fixed, 6.125), initial / 1.15)
})

test('Arcane Engine shares one 0.15s trigger across area hits and ignores basic damage', () => {
  const a = argus()
  const b = target()
  const c = target(6)
  basic(a, b, 0, () => 1, [b])
  assert.ok(!a.arcaneEngine)
  fire(a, b, 'primary', 1, [a], [b, c])
  assert.equal(a.arcaneEngine?.stacks, 1)
  fire(a, b, 'primary', 1.125)
  assert.equal(a.arcaneEngine.stacks, 1)
  fire(a, b, 'primary', 1.25)
  assert.equal(a.arcaneEngine.stacks, 2)
  close(arcaneMoveSpeed(a, 2.625), a.base.movementSpeed * 0.035)
  close(arcaneMoveSpeed(a, 2.75), 0)
  fire(a, b, 'primary', 2.75)
  assert.equal(a.arcaneEngine.stacks, 1)
  cancelCasts(a, 3)
  assert.ok(!a.arcaneEngine)
})

test('Arcane Engine ignores absorbed damage and respects a fixed stack count', () => {
  const a = argus()
  const b = target()
  b.shields.push({ amount: 9000, until: 3 })
  fire(a, b, 'primary', 0)
  assert.ok(!a.arcaneEngine)
  const fixed = argus(3)
  fire(fixed, target(), 'primary', 0)
  assert.ok(!fixed.arcaneEngine)
  close(fixed.stats.movementSpeed, a.stats.movementSpeed * 1.0525)
})

test('fixed and earned attack speed stacks include the same temporary flat and percentage bonuses', () => {
  for (const hero of ['crunch', 'howitzer']) {
    const augment = hero === 'crunch' ? 'combo-crunch' : 'sniper-shells'
    const make = (count) => fighter(0, 0, hero, {
      augment, conditions: { [`augment-${hero}-${augment}`]: count },
      minors: ['furor'],
    })
    const earned = make(0)
    const fixed = make(1)
    earned.buff.speed = fixed.buff.speed = 40
    punch(earned, target(), 0)
    punch(fixed, target(), 0)
    close(attackInterval(earned, 1), attackInterval(fixed, 1))
  }
})
