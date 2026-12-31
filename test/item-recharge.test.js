import assert from 'node:assert/strict'
import test from 'node:test'
import { basic, cast, upkeep } from '../combat-effects.js'
import { itemArmor } from '../fight-items.js'
import { advance, close, fighter } from '../qa/fight-fixture.js'

// Keep the spell's base damage fixed to isolate magical damage from Malice.
function damage(a, b, t) {
  const spell = {
    slot: 'primary',
    type: 'DAMAGE',
    rank: 1,
    cooldown: 0,
    cost: 0,
    rows: [{ kind: 'true', label: 'Spell', raw: 100, factor: 1, terms: [] }],
  }
  cast(a, b, spell, t, () => 0, 1, [a], 0, [b])
}

test('Malice spends on ability damage, then recovers one charge per elapsed second up to 15', () => {
  const a = fighter(0, 0, 'gideon', { items: ['tainted-scepter'] })
  const b = fighter(5, 100, 'steel')
  a.stats.magicalPower = 100
  assert.equal(a.malice, 15)
  basic(a, b, 0, () => 1, [b])
  assert.equal(a.malice, 15)
  const before = a.damage
  damage(a, b, 0.875)
  close(a.damage - before, 100 + 15 * 2.5)
  assert.equal(a.malice, 0)
  advance(a, 0.875, 1.75)
  assert.equal(a.malice, 0)
  damage(a, b, 1.75)
  advance(a, 1.75, 1.875)
  assert.equal(a.malice, 1)
  advance(a, 1.875, 10.875)
  assert.equal(a.malice, 10)
  damage(a, b, 10.875)
  close(a.damage - before, 300 + 25 * 2.5)
  advance(a, 10.875, 27)
  assert.equal(a.malice, 15)
})

test('Malice keeps its takedown refill whether the spell, Malice, or Combustion deals lethal damage', () => {
  for (const [hp, extra] of [
    [100, []],
    [110, []],
    [150, ['combustion']],
  ]) {
    const a = fighter(0, 0, 'gideon', { items: ['tainted-scepter', ...extra], conditions: { malice: 5 } })
    const b = fighter(5, 100, 'steel')
    a.stats.magicalPower = 100
    b.hp = hp
    assert.equal(a.malice, 5)
    damage(a, b, 0)
    assert.equal(b.takedownAt, 0)
    assert.equal(a.malice, 15)
    advance(a, 0, 0.125)
    assert.equal(a.malice, 15)
  }
})

test('Pendulum spends on a basic and timed charges respect the configured pool at arrival', () => {
  const a = fighter(0, 0, 'gideon', {
    items: ['tainted-scepter', 'solstice'],
    conditions: { malice: 0, pendulum: 12 },
  })
  const b = fighter(5, 100, 'steel')
  a.arrival = 4.875
  upkeep(a, a.arrival, 0.125)
  assert.equal(a.malice, 0)
  assert.equal(a.pendulum, 12)
  advance(a, 4.875, 5.875)
  assert.equal(a.malice, 1)
  assert.equal(a.pendulum, 37)
  basic(a, b, 5.875, () => 1, [b])
  assert.equal(a.malice, 1)
  assert.equal(a.pendulum, 0)
  advance(a, 5.875, 6.375)
  assert.equal(a.pendulum, 12)
  advance(a, 6.375, 10)
  assert.equal(a.pendulum, 100)
})

test('a lethal on-hit effect refills both pools even if Solstice resolves later in the attack', () => {
  const a = fighter(0, 0, 'gideon', {
    items: ['tainted-scepter', 'solstice', 'composite-bow'],
    conditions: { malice: 0, pendulum: 20 },
  })
  const b = fighter(5, 100, 'steel')
  a.basics = [{ kind: 'physical', label: 'Attack', raw: 20, factor: 1, terms: [] }]
  b.stats.physicalArmor = 0
  b.hp = 30 // Composite Bow adds 15 before Solstice.
  basic(a, b, 0, () => 1, [b])
  assert.equal(b.takedownAt, 0)
  assert.equal(a.malice, 15)
  assert.equal(a.pendulum, 100)
})

test('Golem’s Gift recovers all five stacks after five seconds without dealing or taking damage', () => {
  const a = fighter(0, 0, 'gideon', { items: ['golems-gift'] })
  const b = fighter(5, 100, 'gideon')
  function stacks(t, n) {
    upkeep(a, t, 0.125)
    assert.equal(a.stoneSkin, n)
    assert.equal(a.itemMagic, 4 * n)
    assert.equal(itemArmor(b, a, t, 'physical', 0, 'basic'), 4 * n)
  }
  stacks(0, 5)
  basic(b, a, 1, () => 1, [a])
  basic(b, a, 2, () => 1, [a])
  stacks(2.125, 3)
  damage(a, b, 3)
  stacks(3.125, 4)
  damage(b, a, 7)
  stacks(11.875, 4)
  stacks(12, 5)
})

test('manual Stone Skin stacks remain fixed through damage, casts and leaving combat', () => {
  for (const golem of [0, 3]) {
    const a = fighter(0, 0, 'gideon', { items: ['golems-gift'], conditions: { golem } })
    const b = fighter(5, 100, 'gideon')
    upkeep(a, 0, 0.125)
    basic(b, a, 1, () => 1, [a])
    assert.equal(a.stoneSkin, undefined)
    damage(a, b, 2)
    advance(a, 2, 8)
    assert.equal(a.stoneSkin, undefined)
    assert.equal(a.itemMagic, 0)
  }
})
