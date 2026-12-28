import assert from 'node:assert/strict'
import test from 'node:test'
import { basic } from '../combat-effects.js'
import { basicHit } from '../fight-profile.js'
import { close, fighter } from '../qa/fight-fixture.js'

test('Acacia estimates true damage from level and bonus power without multiplying it on a crit', () => {
  for (const level of [1, 9, 18]) {
    const a = fighter(0, 0, 'adele', { level, items: ['greatsword'] })
    const b = fighter(5, 100, 'murdock')
    b.stats.physicalArmor = 100
    const base = 5 + level - 1
    const row = a.basics.find((r) => r.kind === 'true')
    assert.equal(row?.partial, true)
    close(row.value, base + 0.3 * 30)
    a.heroPower = 10
    for (const crit of [false, true]) {
      a.stats.critChance = crit ? 100 : 0
      const before = b.hp
      basic(a, b, a.shots, () => 0.5, [b])
      const physical = (a.base.physicalPower + 0.3 * 40) * (crit ? 1.5 : 1)
      close(before - b.hp, physical / 2 + base + 0.3 * 40)
    }
  }
})

test('Acacia grants one set of item triggers and leaves Thorns for an ally', () => {
  const a = fighter(0, 0, 'adele', { items: ['earthshaker', 'ashbringer'] })
  const ally = fighter(1, 0, 'murdock')
  const b = fighter(5, 100, 'murdock')
  a.side = ally.side = 0
  b.stats.physicalArmor = 0
  a.cd.primary = 11
  basic(a, b, 1, () => 0, [b])
  const expected = basicHit(a, b) * 1.5 + 22 + 0.3 * (50 + 45)
  close(a.damage, expected)
  assert.equal(a.combatCritHits, 1)
  close(a.itemRefunds.primary, 1.2)
  assert.equal(a.battleborn.count, 2)
  assert.equal(b.thornsOwner, a)
  basic(ally, b, 2, () => 0.9, [b])
  close(a.damage, expected + 0.05 * ally.damage)
})

test('deflection blocks both portions and a shield can absorb part of Acacia’s true damage', () => {
  const a = fighter(0, 0, 'adele', { minors: ['fragrance'] })
  const b = fighter(5, 100, 'greystone')
  b.stats.physicalArmor = 0
  basic(a, b, 1, () => 0.9, [b])
  close(a.damage, 0)
  assert.equal(b.thornsOwner, undefined)
  b.shields.push({ amount: basicHit(a, b) + 10, until: 3 })
  basic(a, b, 2, () => 0.9, [b])
  close(a.damage, 22 * 1.12 - 10)
  assert.equal(b.thornsOwner, a)
  assert.equal(a.shots, 1)
})
