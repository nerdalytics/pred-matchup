import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { basic } from '../combat-effects.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

function secondary(a, duration) {
  const preview = a.formulas.find((row) => row.kind === 'cooldown' && row.slot === 'secondary')
  close(preview.value, duration)
  close(spell(a, 'secondary').cooldown, duration)
}

test('Ikra’s Sovereigns shorten Hydroclasm at cast time, including with haste, never per basic', () => {
  for (const [eternal, items, duration] of [
    ['xyris', [], 7.5],
    ['vesh', ['astral-catalyst'], 6],
  ]) {
    const a = fighter(0, 0, 'ikra', { eternal, items })
    const b = fighter(5, 100, 'steel')
    secondary(a, duration)
    fire(a, b, 'secondary', 1)
    close(a.cd.secondary, 1 + duration)
    a.cd.alternative = 10
    basic(a, b, 2, () => 1, [b])
    close(a.cd.secondary, 1 + duration)
    close(a.cd.alternative, 10)
  }
})

test('Ikra’s Harbingers refund Brine on hits and leave Hydroclasm alone', () => {
  for (const eternal of ['marrow', 'vermis', 'weald']) {
    const a = fighter(0, 0, 'ikra', { eternal })
    const b = fighter(5, 100, 'steel')
    secondary(a, 10)
    a.combo = []
    a.cd = { alternative: 10, secondary: 11 }
    basic(a, b, 2, () => 1, [b])
    close(a.cd.alternative, 9.5)
    close(a.cd.secondary, 11)
  }
})

test('Rumble cooldown depends on Behemoth when cast, with haste applied once', () => {
  const a = fighter(0, 0, 'rampage', { items: ['astral-catalyst'] })
  const b = fighter(5, 100, 'steel')
  secondary(a, 4)
  fire(a, b, 'ultimate', 1)
  fire(a, b, 'secondary', 2)
  close(a.cd.secondary, 4.6)
  fire(a, b, 'secondary', 11)
  close(a.cd.secondary, 15)
})

test('Manual Behemoth and a simulated cast do not stack the Rumble reduction', () => {
  const a = fighter(0, 0, 'rampage', { conditions: { behemoth: 1 } })
  const b = fighter(5, 100, 'steel')
  secondary(a, 3.25)
  fire(a, b, 'ultimate', 1)
  fire(a, b, 'secondary', 2)
  close(a.cd.secondary, 5.25)
})

test('The Rumbling can still fully refund the shortened cooldown on damage', () => {
  const a = fighter(0, 0, 'rampage', { augment: 'the-rumbling' })
  const b = fighter(5, 100, 'steel')
  fire(a, b, 'ultimate', 1)
  fire(a, b, 'secondary', 2)
  close(a.cd.secondary, 5.25)
  advance(a, 2, 2.25)
  close(a.cd.secondary, 2.25)
})

test('Kwang consumes Energized without a refund when shields fully absorb the bolt', () => {
  const a = fighter(0, 0, 'kwang')
  const b = fighter(5, 100, 'steel')
  fire(a, b, 'primary', 0)
  assert.equal(a.energy, 1)
  const before = a.cd.primary
  b.shields.push({ until: 10, amount: 9000 })
  basic(a, b, 1, () => 1, [b])
  close(a.cd.primary, before)
  assert.equal(a.energyUntil, 0)
  assert.ok(!a.interactions.has('Energized strike refunded cooldowns'))
})

test('Kwang refunds once when the bolt damages multiple nearby heroes beside a shielded target', () => {
  const a = fighter(0, 0, 'kwang')
  const b = fighter(5, 100, 'steel')
  const c = fighter(6, 200, 'steel')
  const d = fighter(7, 300, 'steel')
  b.shields.push({ until: 10, amount: 9000 })
  a.energy = 3
  a.energyUntil = 4
  a.cd = { primary: 13, secondary: 1.2, alternative: 0, ultimate: 90 }
  basic(a, b, 1, () => 1, [b, c, d])
  close(b.hp, b.max)
  assert.ok(c.hp < c.max && d.hp < d.max)
  assert.deepEqual(a.cd, { primary: 11.5, secondary: 1, alternative: 0, ultimate: 90 })
  assert.equal(a.energyUntil, 0)
})
