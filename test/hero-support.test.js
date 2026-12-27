import { strict as assert } from 'node:assert'
import test from 'node:test'
import { basic, heal } from '../combat-effects.js'
import {
  supportArmor,
  supportFence,
  supportMove,
  supportReduction,
  supportReturn,
  supportSpeed,
} from '../hero-support.js'
import { advance, close, fighter, fire } from '../qa/fight-fixture.js'

test('Zinx chooses the endangered ally, waits 2.5 seconds after lethal damage and only revives once', () => {
  const a = fighter(1, 0, 'zinx'),
    ally = fighter(0, 200, 'murdock'),
    foe = fighter(5, 500, 'murdock')
  ally.hp = 1
  ally.mana = 0
  fire(a, foe, 'ultimate', 0, [a, ally])
  assert.equal(ally.hp, 1)
  close(supportMove(ally, 2), 1.225)
  basic(foe, ally, 1, () => 1)
  assert.equal(ally.hp, 0)
  close(ally.revivalAt, 3.5)
  supportReturn(ally, 3.375)
  assert.equal(ally.hp, 0)
  supportReturn(ally, 3.5)
  close(ally.hp, 1300)
  close(ally.mana, 550)
  ally.hp = 1
  basic(foe, ally, 3.625, () => 1)
  assert.equal(ally.hp, 0)
  assert.equal(ally.revivalAt, 0)
})

test('Zinx favors her directed endangered ally and Revival expires unused after four seconds', () => {
  const a = fighter(1, 0, 'zinx'),
    ally = fighter(0, 200, 'murdock'),
    foe = fighter(5, 500, 'murdock')
  ally.hp = 2
  a.hp = 1
  a.aidFocus = 0
  fire(a, foe, 'ultimate', 0, [a, ally])
  assert.equal(ally.revival.until, 4)
  basic(foe, ally, 4, () => 1)
  assert.ok(!ally.hp && !ally.revivalAt)
})

test('Zinx stacks Triage from basics and two-stage Bad Medicine, empowering Infuse for five seconds', () => {
  const a = fighter(1, 0, 'zinx'),
    ally = fighter(0, 200, 'murdock'),
    foe = fighter(5, 500, 'murdock')
  ally.hp = ally.max / 2
  for (let i = 0; i < 3; i++) basic(a, foe, i, () => 1)
  fire(a, foe, 'secondary', 3, [a, ally])
  const opening = foe.hp
  assert.ok(!a.triageUntil)
  advance(a, 3, 3.75)
  close(opening - foe.hp, 175)
  close(a.triageUntil, 8.75)
  fire(a, foe, 'alternative', 4, [a, ally])
  close(ally.healing, 210 * 1.25 * 1.75)
})

test('Mourn attaches seven Contagion ticks to nearby heroes, Eclipse refreshes and reaches distant targets', () => {
  const a = fighter(1, 0, 'mourn'),
    ally = fighter(0, 100, 'steel'),
    foe = fighter(5, 200, 'murdock'),
    far = fighter(6, 2500, 'muriel')
  ally.hp -= 500
  fire(a, foe, 'primary', 0, [a, ally], [foe, far])
  close(ally.healing, 14.5)
  close(supportArmor(ally, 0, 100, 'physical'), 105 + 0.08 * ally.stats.physicalArmor)
  close(supportArmor(foe, 0, 100, 'physical'), 95)
  advance(a, 0, 1)
  close(far.hp, far.max)
  close(ally.healing, 43.5)
  fire(a, foe, 'ultimate', 1, [a, ally], [foe, far])
  advance(a, 1, 4)
  close(ally.healing, 145)
  close(supportArmor(ally, 4, 100, 'physical'), 100)
  assert.ok(far.hp < far.max)
})

test('Beguile grants damage reduction during the channel and checks radius at completion', () => {
  const a = fighter(0, 0, 'mourn'),
    b = fighter(5, 600, 'murdock'),
    far = fighter(6, 500, 'muriel')
  fire(a, b, 'secondary', 0, [a], [b, far])
  close(supportReduction(a, 1), 0.8)
  far.x = 1000
  advance(a, 0, 1.5)
  close(supportReduction(a, 1.5), 1)
  close(b.ccUntil, 3)
  close(far.ccUntil, 0)
})

test('Muriel zone applies opposing speed changes, healing and anti-heal only during contact', () => {
  const a = fighter(1, 0, 'muriel'),
    ally = fighter(0, 200, 'murdock'),
    foe = fighter(5, 500, 'murdock')
  ally.hp -= 500
  a.aidFocus = 0
  fire(a, foe, 'primary', 0, [a, ally])
  close(supportSpeed(ally, 0), 1.2)
  close(supportSpeed(foe, 0), 0.84)
  advance(a, 0, 1)
  close(foe.max - foe.hp, 35)
  close(ally.healing, (160 / 6) * 1.172)
  heal(foe, 20, 1, foe)
  close(foe.healing, 11)
  foe.x = 1500
  advance(a, 1, 6)
  close(foe.max - foe.hp, 24)
  close(supportSpeed(foe, 6), 1)
  close(supportSpeed(ally, 6), 1)
})

test('Reversal of Fortune shields immediately, then Muriel lands on the moving ally with knockup', () => {
  const a = fighter(1, 0, 'muriel'),
    ally = fighter(0, 2500, 'murdock'),
    foe = fighter(5, 3200, 'murdock')
  a.aidFocus = 0
  fire(a, foe, 'ultimate', 0, [a, ally])
  close(ally.shields[0].amount, 680)
  close(supportReduction(ally, 1), 0.8)
  ally.x = 3200
  close(foe.ccUntil, 0)
  advance(a, 0, 1.5)
  close(a.x, 3200)
  close(foe.ccUntil, 2.25)
  close(foe.max - foe.hp, 220)
})

test('Maco Fly refunds Ferocious Flight per hit and shields only the leaping caster', () => {
  const a = fighter(0, 0, 'maco', { augment: 'ferocious-flight' }),
    b = fighter(5, 400, 'murdock'),
    c = fighter(6, 600, 'steel')
  fire(a, b, 'secondary', 0, [a], [b, c])
  close(a.shields[0].amount, 305 + 0.04 * a.max + 2 * (100 + 0.01 * a.max))
  close(a.cd.secondary, 9)
  close(c.slowUntil, 1.5)
  close(a.x, 400)
})

test('Dekker catches multiple heroes in a Stasis Bomb and fences their movement until expiry', () => {
  const a = fighter(0, 0, 'dekker'),
    b = fighter(5, 1750, 'murdock'),
    c = fighter(6, 1900, 'muriel')
  fire(a, b, 'alternative', 0, [a], [b, c])
  close(b.ccUntil, 1.3)
  assert.ok(c.ccUntil > 1.3)
  fire(a, b, 'secondary', 1, [a], [b, c])
  c.x = 3000
  supportFence(c, 3)
  close(c.x, 2200)
  c.x = 3000
  supportFence(c, 4.2)
  close(c.x, 3000)
})
