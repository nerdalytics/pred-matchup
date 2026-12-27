import assert from 'node:assert/strict'
import test from 'node:test'
import { basic, cast, upkeep } from '../combat-effects.js'
import { player } from '../match.js'

// Each baseline hit deals 10 physical damage before armor. An ability
// contains two damage rows to catch accidental double triggers.
const row = { kind: 'physical', label: 'Hit', raw: 10, terms: [], factor: 1 }
const spell = { slot: 'primary', cost: 0, cooldown: 1, rows: [row, row] }
const strike = (a, b, t) => basic(a, b, t, () => 0.99)
const ability = (a, b, t, aim = 1) => cast(a, b, spell, t, () => 0.5, aim, [a], 0)

function actor(...items) {
  const stats = { physicalPower: 200, physicalArmor: 100 }
  return {
    p: { ...player('test-fighter'), items },
    stats,
    build: { total: stats, effects: [] },
    base: { physicalPower: 100, physicalArmor: 50 },
    basics: [row],
    hp: 3000,
    max: 4000,
    mana: 100,
    itemFactor: 1,
    shots: 0,
    casts: 0,
    damage: 0,
    healing: 0,
    cd: {},
    aion: [],
    buff: {},
    debuff: {},
    shields: [],
    burns: [],
    buffs: [],
  }
}

test('Mutilator deals uncapped hero damage once per successful basic or damaging ability', () => {
  const a = actor('mutilator')
  const b = actor()
  strike(a, b, 0)
  assert.equal(a.damage, (10 + 40) / 2)
  ability(a, b, 1)
  assert.equal(a.damage, (10 + 40 + 20 + 140) / 2)
  ability(a, b, 2, 0)
  assert.equal(a.damage, 105)
  b.hp = 1
  strike(a, b, 3)
  assert.equal(a.damage, 106)
})

test('Infernum needs four recent hits by the same attacker on the same target', () => {
  const a = actor('infernum')
  const b = actor()
  const other = actor('infernum')
  for (const t of [0, 0.25, 0.5]) strike(a, b, t)
  strike(other, b, 0.75)
  strike(a, other, 1)
  ability(a, b, 1.5, 0)
  ability(a, b, 2.5)
  assert.equal(b.burns.length, 0)
  strike(a, b, 2.625)
  assert.equal(b.burns.length, 1)
  assert.equal(other.burns.length, 0)
})

test('Cinder burns over two seconds with bonus power and armor, blocking stacks until expiry', () => {
  const a = actor('infernum', 'mutilator')
  const b = actor()
  a.itemFactor = 1.1
  for (const t of [0, 0.5, 1]) strike(a, b, t)
  ability(a, b, 1.5)
  const total = 4000 * 0.055 * 1.4 * 1.1
  assert.equal(b.burns.length, 1)
  assert.ok(Math.abs(b.burns[0].dps - total / 2) < 1e-8)
  let burnDamage = 0
  for (let tick = 1; tick <= 16; tick++) {
    const t = 1.5 + tick / 8
    const before = b.hp
    upkeep(b, t, 1 / 8)
    burnDamage += before - b.hp
    if (tick % 4 === 0) strike(a, b, t)
  }
  assert.ok(Math.abs(burnDamage - total / 2) < 1e-8)
  assert.equal(b.burns.length, 0)
  for (const t of [4, 4.5, 5]) strike(a, b, t)
  assert.equal(b.burns.length, 1)
})
