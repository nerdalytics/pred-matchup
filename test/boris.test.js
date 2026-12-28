import assert from 'node:assert/strict'
import test from 'node:test'
import { cleanse } from '../cc.js'
import { basic } from '../combat-effects.js'
import { basicHit } from '../fight-profile.js'
import { speed } from '../hero-timing.js'
import { close, db, fighter, fire, spell } from '../qa/fight-fixture.js'
import { buildStats } from '../stats.js'

const noCrit = () => 0.99
function boris(augment, manual = false) {
  const conditions = manual ? { [`augment-boris-${augment}-active`]: 1 } : {}
  const a = fighter(0, 0, 'boris', { augment, conditions })
  // The shared fixture normally zeroes magic armor. Restore the build value.
  a.stats.magicalArmor = buildStats(db, a.p).total.magicalArmor
  return a
}

function target(index = 5) {
  const b = fighter(index, 100, 'murdock')
  b.stats.physicalArmor = b.stats.magicalArmor = 100
  b.hp = b.max = 10000
  return b
}

// Use a fresh attacker for each check so charged on-hits never affect the result.
function checkArmor(b, t, physical, magical) {
  for (const [hero, armor] of [
    ['murdock', physical],
    ['grim-exe', magical],
  ]) {
    const source = fighter(1, 50, hero)
    source.mana = 0
    basic(source, b, t, noCrit, [b])
    close(source.damage, (basicHit(source, b) * 100) / (100 + armor))
  }
}

test('Savage Shred starts between Chrono Swipe hits and benefits allies on the marked target for five seconds', () => {
  const a = boris('savage-shred')
  const b = target()
  const other = target(6)
  fire(a, b, 'primary', 0)
  checkArmor(b, 0.5, 100, 100)
  fire(a, b, 'alternative', 1)
  const swipe = spell(a, 'alternative').rows[0].value
  close(a.damage, swipe / 2 + (swipe * 100) / 165)
  assert.equal(a.cells, 1)
  assert.equal(a.strideUntil, 1)
  checkArmor(other, 2, 100, 100)
  checkArmor(b, 5.875, 65, 100)
  checkArmor(b, 6, 100, 100)
})

test('Savage Shred requires damage before mark expiry and cleanse removes the reduction', () => {
  const a = boris('savage-shred')
  const b = target()
  fire(a, b, 'primary', 0)
  basic(a, target(6), 1, noCrit)
  b.shields.push({ amount: 1000, until: 3 })
  basic(a, b, 2, noCrit)
  b.shields.length = 0
  checkArmor(b, 3, 100, 100)
  assert.equal(a.scent, b)
  // An allied speed boost may happen to expire at the same time as the trail.
  speed(a, 6, 0.2, 2)
  basic(a, b, 7.875, noCrit)
  assert.equal(a.strideUntil, 8)
  checkArmor(b, 8, 65, 100)
  cleanse(b, 8.5)
  checkArmor(b, 8.5, 100, 100)
  fire(a, b, 'primary', 40)
  basic(a, b, 48, noCrit)
  checkArmor(b, 49, 100, 100)
})

test('manual Savage Shred applies once to Boris and shares only the timed effect with allies', () => {
  const a = boris('savage-shred', true)
  const b = target()
  fire(a, b, 'primary', 0)
  checkArmor(b, 0, 100, 100)
  fire(a, b, 'alternative', 1)
  close(a.damage, (2 * spell(a, 'alternative').rows[0].value * 100) / 165)
  checkArmor(b, 2, 65, 100)
  checkArmor(b, 6, 100, 100)
})

test('Bolster Bearicade protects both armor types only at four active canisters', () => {
  for (const manual of [false, true]) {
    const a = boris('bolster-bearicade', manual)
    const b = target()
    const { physicalArmor, magicalArmor } = a.base
    const initial = manual ? 1.15 : 1
    for (let i = 0; i < 6; i++) basic(a, b, i / 2, noCrit)
    assert.equal(a.cells, 3)
    checkArmor(a, 3, physicalArmor * initial, magicalArmor * initial)
    fire(a, b, 'primary', 3.5)
    basic(a, b, 4, noCrit)
    assert.equal(a.cells, 4)
    checkArmor(b, 4, 100, 100)
    checkArmor(a, 4.5, physicalArmor * 1.15, magicalArmor * 1.15)
    checkArmor(a, 9, physicalArmor * initial, magicalArmor * initial)
  }
})

test('Bolster protects armor gained in combat equally with four canisters or the preview switch', () => {
  function taken(manual) {
    const a = boris('bolster-bearicade', manual)
    const b = target()
    for (let i = 0; i < 8; i++) basic(a, b, i * 0.375, noCrit)
    assert.equal(a.cells, 4)
    a.mosh = 30
    const before = a.hp
    basic(target(6), a, 3, noCrit)
    return before - a.hp
  }
  close(taken(true), taken(false))
})
