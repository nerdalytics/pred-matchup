import assert from 'node:assert/strict'
import test from 'node:test'
import { attackInterval, basic } from '../combat-effects.js'
import { drainRatio } from '../fight-profile.js'
import { shoot } from '../fight.js'
import { advance, close, fighter, fire } from '../qa/fight-fixture.js'

const noCrit = () => 0.99
const stacks = 'augment-howitzer-sniper-shells'
const gunner = (options = {}) => fighter(0, 0, 'howitzer', { augment: 'sniper-shells', ...options })

test('Sniper Shells stacks once per landed attack and refreshes the cap until the exact deadline', () => {
  const a = gunner({ items: ['redwood-shortbow', 'bloodletter'] })
  const b = fighter(5, 400, 'riktor')
  const initial = attackInterval(a, 0)
  const stats = { ...a.stats }
  a.hp /= 2
  for (let t = 0; t < 6; t++) {
    const hp = a.hp
    const damage = a.damage
    basic(a, b, t, noCrit)
    close(a.hp - hp, (a.damage - damage) * (0.04 + 0.015 * t))
    const count = Math.min(t + 1, 5)
    close(attackInterval(a, t), initial / (1 + 0.04 * count))
    close(drainRatio(a, 'magical', 'primary', t), 0.04 + 0.015 * count)
  }
  close(attackInterval(a, 9.499), initial / 1.2)
  close(drainRatio(a, 'physical', 'basic', 9.499), 0.115)
  close(attackInterval(a, 9.5), initial)
  close(drainRatio(a, 'physical', 'basic', 9.5), 0.04)
  basic(a, b, 9.5, noCrit)
  close(attackInterval(a, 9.5), initial / 1.04)
  assert.deepEqual(a.stats, stats)
})

test('Armed Salvo can hit several heroes but only the Cannon shot grants a stack', () => {
  const a = gunner()
  const b = fighter(5, 400, 'murdock')
  const c = fighter(6, 425, 'murdock')
  a.hp /= 2
  basic(a, b, 0, noCrit, [b, c])
  assert.ok(c.hp < c.max)
  close(a.healing, 0)
  const damage = a.damage
  fire(a, b, 'primary', 1)
  advance(a, 1, 2)
  assert.ok(a.damage > damage)
  close(a.healing, (a.damage - damage) * 0.015)
  close(drainRatio(a, 'magical', 'primary', 4.5), 0)
})

test('missed and deflected shots earn no stacks while a shielded hit grants one', () => {
  const a = gunner()
  const b = fighter(5, 400, 'greystone')
  b.settings = { jumps: false }
  a.attempts = a.next = 0
  shoot(a, b, 0, noCrit, 0, [b])
  assert.equal(a.attempts, 1)
  basic(a, b, 2, noCrit, [b])
  assert.equal(a.shots, 0)
  close(drainRatio(a, 'physical', 'basic', 2), 0)
  b.shields.push({ amount: 1000, until: 10 })
  basic(a, b, 4, noCrit, [b])
  close(a.damage, 0)
  close(drainRatio(a, 'physical', 'basic', 4), 0.015)
})

test('a positive entered stack count stays fixed, and other augments give no bonus', () => {
  const b = fighter(5, 400, 'riktor')
  const initial = attackInterval(gunner(), 0)
  for (const [options, count] of [
    [{ augment: 'blast-off' }, 0],
    [{ conditions: { [stacks]: 2 } }, 2],
    [{ conditions: { [stacks]: 5 } }, 5],
  ]) {
    const a = gunner(options)
    basic(a, b, 0, noCrit)
    for (const t of [0, 6]) {
      close(attackInterval(a, t), initial / (1 + 0.04 * count))
      close(drainRatio(a, 'physical', 'basic', t), 0.015 * count)
    }
  }
})

test('total attack speed includes temporary bonuses and respects the attack rate cap', () => {
  const a = gunner({ conditions: { [stacks]: 0 } })
  const b = fighter(5, 400, 'riktor')
  a.buff.speed = 40
  const initial = attackInterval(a, 0)
  basic(a, b, 0, noCrit)
  close(attackInterval(a, 0), initial / 1.04)
  a.buff.speed = 1000
  close(attackInterval(a, 0), 1 / 3)
})

test('the next scheduled interval uses the existing stack and a miss leaves its deadline unchanged', () => {
  const a = gunner()
  const b = fighter(5, 400, 'riktor')
  b.settings = { jumps: false }
  a.attempts = a.next = 0
  const initial = attackInterval(a, 0)
  shoot(a, b, 0, noCrit, 1, [b])
  close(a.next, initial)
  shoot(a, b, Math.ceil(a.next * 8) / 8, noCrit, 0, [b])
  assert.equal(a.shots, 1)
  close(a.next, initial + initial / 1.04)
  close(attackInterval(a, 4.5), initial)
})
