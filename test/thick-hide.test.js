import { strict as assert } from 'node:assert'
import test from 'node:test'
import { basic } from '../combat-effects.js'
import { advance, close, fighter, fire } from '../qa/fight-fixture.js'

function protectedHero(index = 5, level = 18) {
  const b = fighter(index, 200, 'steel', { level, eternal: 'krix', minors: ['', 'thick-hide'] })
  b.stats.physicalArmor = 0
  return b
}

test('each victim of three kunai gets one level-based reduction before armor and shields', () => {
  const a = fighter(0, 0, 'yurei', { eternal: 'knell' })
  const b = protectedHero()
  const c = protectedHero(6, 10)
  const d = fighter(7, 250, 'steel')
  b.stats.physicalArmor = 100
  b.shields.push({ amount: 10, until: 3 })
  d.stats.physicalArmor = 0
  fire(a, b, 'alternative', 0, [a], [b, c, d])
  close(b.max - b.hp, (3 * 70 - 23) / 2 - 10)
  close(c.max - c.hp, 3 * 70 - 15)
  close(d.max - d.hp, 3 * 70)
  for (const target of [b, c, d]) assert.equal(target.rustStacks, 1)
  fire(a, c, 'alternative', 10)
  close(c.max - c.hp, 2 * (3 * 70 - 15))
})

test('small Energy Lance pulses use up one reduction across the channel, including partial absorption', () => {
  const a = fighter(0, 0, 'phase', { level: 6, ranks: { secondary: 1 }, eternal: 'knell' })
  const b = protectedHero()
  fire(a, b, 'secondary', 0)
  advance(a, 0, 0.5)
  close(a.damage, 0)
  assert.equal(b.rustStacks, undefined)
  advance(a, 0.5, 0.75)
  close(a.damage, 3 * 8 - 23)
  advance(a, 0.75, 2.5)
  close(a.damage, 10 * 8 - 23)
  assert.equal(b.rustStacks, 1)
})

test('delayed impacts keep their cast budget across overlapping spells and basics', () => {
  const a = fighter(0, 0, 'aurora')
  const b = protectedHero()
  fire(a, b, 'alternative', 0)
  fire(a, b, 'alternative', 0.25)
  close(a.damage, 2 * (100 - 23))
  basic(a, b, 0.5, () => 1)
  close(a.damage, 2 * (100 - 23) + a.stats.physicalPower - 23)
  // Keep the emerging Frost Storm out of range of the two stationary eruptions.
  a.x = -1000
  advance(a, 0.5, 1.125)
  close(a.damage, 2 * (300 - 23) + a.stats.physicalPower - 23)
})

test('channelled ultimates and sticky grenades share one reduction across all impacts', () => {
  for (const [hero, slot, duration, damage] of [
    ['narbash', 'ultimate', 3, 100 + 220],
    ['khaimera', 'ultimate', 1.5, 600],
    ['howitzer', 'ultimate', 4, 992],
    ['skylar', 'primary', 0.75, 86.6 + 195],
  ]) {
    const a = fighter(0, 0, hero)
    const b = protectedHero()
    fire(a, b, slot, 0)
    advance(a, 0, duration)
    close(a.damage, damage - 23)
  }
})

test('basic attacks each receive a fresh reduction, with no second deduction from Vermis', () => {
  const a = fighter(0, 0, 'murdock', { eternal: 'vermis' })
  a.combo = []
  a.procs = 0
  const b = protectedHero()
  for (const t of [0, 1, 2]) basic(a, b, t, () => 1)
  close(a.damage, 3 * (a.stats.physicalPower - 23) + 25 + 7 * 18)
  assert.equal(a.procs, 1)
})

test('Hypercharge and Unleash scale Vermis damage and Mechadrive refunds on each qualifying attack', () => {
  for (const [hero, slot, factor] of [
    ['skylar', 'alternative', 0.14],
    ['khaimera', 'primary', 0.65],
    ['murdock', '', 1],
  ]) {
    const a = fighter(0, 0, hero, { eternal: 'vermis', minors: ['mechadrive', ''] })
    Object.assign(a, { combo: [], procs: 0, refunds: 0 })
    const control = fighter(1, 0, hero)
    const b = fighter(5, 200, 'steel')
    b.stats.physicalArmor = 0
    if (slot) {
      fire(a, b, slot, 0)
      fire(control, b, slot, 0)
    }
    let remaining = 10
    a.cd.secondary = remaining
    for (const t of [0.5, 1, 1.5]) {
      basic(a, b, t, () => 1)
      basic(control, b, t, () => 1)
      remaining -= (remaining - t) * 0.1 * factor
      close(a.cd.secondary, remaining)
    }
    close(a.damage - control.damage, (25 + 7 * 18) * factor)
    assert.equal(a.procs, 1)
    assert.equal(a.refunds, 3)
  }
})
