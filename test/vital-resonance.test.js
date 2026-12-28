import assert from 'node:assert/strict'
import test from 'node:test'
import { contribution } from '../attack-chains.js'
import { basic, heal } from '../combat-effects.js'
import { close, fighter, fire } from '../qa/fight-fixture.js'

const noCrit = () => 1

test('Fallen Grace refunds running basics once and Vital Resonance heals from live total power', () => {
  for (const augment of ['', 'vital-resonance']) {
    const a = fighter(0, 0, 'serath', { augment, items: ['greatsword', 'crystal-tear'] })
    const b = fighter(5, 100, 'grux')
    a.hp -= 1000
    a.heroPower = 15
    a.cd = { primary: 12, secondary: 22, alternative: 0, ultimate: 30 }
    basic(a, b, 1, noCrit)
    close(a.healing, 0)
    b.hp = 1
    basic(a, b, 2, noCrit)
    contribution(a, b, 2, heal)
    assert.equal(a.earnedTakedowns, 1)
    close(a.cd.primary, 5.5)
    close(a.cd.secondary, 9)
    close(a.cd.alternative, 0)
    close(a.cd.ultimate, 30)
    const expected = augment ? 1.7 * (a.stats.physicalPower + 15) * 1.12 : 0
    close(a.healing, expected)
    close(a.hp, a.max - 1000 + expected)
  }
})

test('Vital Resonance follows damage assist credit, Blight and the missing-health limit', () => {
  for (const [at, missing, expected] of [
    [5, 500, true],
    [5, 10, true],
    [5.125, 500, false],
  ]) {
    const a = fighter(0, 0, 'serath', { augment: 'vital-resonance' })
    const ally = fighter(1, 0, 'murdock')
    const b = fighter(5, 100, 'grux')
    a.hp -= missing
    a.blight = 6
    basic(a, b, 0, noCrit)
    b.hp = 1
    basic(ally, b, at, noCrit)
    close(a.healing, expected ? Math.min(missing, 1.7 * a.stats.physicalPower * 0.55) : 0)
  }
})

test('Neural Regenesis prevents the pickup, refund and heal when Serath deals lethal damage', () => {
  const a = fighter(0, 0, 'serath', { augment: 'vital-resonance' })
  const zinx = fighter(6, 100, 'zinx')
  const b = fighter(5, 100, 'grux')
  a.hp = b.hp = 1
  a.cd.primary = 12
  fire(zinx, a, 'ultimate', 0, [zinx, b])
  basic(a, b, 1, noCrit)
  close(b.revivalAt, 3.5)
  close(a.healing, 0)
  close(a.cd.primary, 12)
})

test('Two lethal hits in one Heresy grant two separate pickups without another cast', () => {
  const a = fighter(0, 0, 'serath', { augment: 'vital-resonance' })
  const b = fighter(5, 100, 'grux')
  const c = fighter(6, 200, 'murdock')
  a.hp -= 1000
  a.cd.primary = 11
  b.hp = c.hp = 1
  fire(a, b, 'ultimate', 1, [a], [b, c])
  assert.equal(a.casts, 1)
  assert.equal(a.earnedTakedowns, 2)
  close(a.cd.primary, 1 + 10 * 0.35 ** 2)
  close(a.healing, 2 * 1.7 * a.stats.physicalPower)
})
