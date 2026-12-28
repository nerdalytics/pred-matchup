import assert from 'node:assert/strict'
import test from 'node:test'
import { basic, upkeep } from '../combat-effects.js'
import { itemRebirth } from '../fight-items.js'
import { magic } from '../item-helpers.js'
import { close, fighter, fire } from '../qa/fight-fixture.js'

const augment = 'nothin-but-net'

test('Stasis Bomb reads prior hits once and earns power for each damaged hero after the explosion', () => {
  const conditions = Object.freeze({ 'augment-dekker-nothin-but-net': 3 })
  const a = fighter(0, 0, 'dekker', { augment, conditions })
  const stats = Object.freeze(a.stats)
  const b = fighter(5, 500, 'grux')
  const c = fighter(6, 825, 'murdock')
  const outside = fighter(7, 826, 'murdock')
  close(magic(a), 6)
  fire(a, b, 'alternative', 0, [a], [b, c, outside])
  close(b.max - b.hp, 170 + 0.45 * 6)
  close(c.max - c.hp, 170 + 0.45 * 6)
  close(outside.hp, outside.max)
  close(magic(a), 10)
  const target = fighter(8, 500, 'murdock')
  fire(a, target, 'primary', 1)
  close(target.max - target.hp, 250 + 0.8 * 10)
  close(magic(a), 10)
  upkeep(a, 13, 0.125)
  const hp = b.hp
  fire(a, b, 'alternative', 13)
  close(hp - b.hp, 170 + 0.45 * 10)
  close(magic(a), 12)
  close(stats.magicalPower, 6)
  close(magic(fighter(0, 0, 'dekker', { augment, conditions })), 6)
})

test('A missed, blocked or fully absorbed Stasis Bomb earns no power. Lethal damage counts once.', () => {
  const a = fighter(0, 0, 'dekker', { augment })
  const b = fighter(5, 500, 'grux')
  const warded = fighter(6, 600, 'feng-mao')
  const shielded = fighter(7, 700, 'murdock')
  fire(a, b, 'alternative', 0, [a], [b], () => 1)
  close(magic(a), 0)
  warded.fengWard = 14
  shielded.shields.push({ amount: 500, until: 14 })
  b.hp = 1
  fire(a, b, 'alternative', 13, [a], [warded, b, shielded])
  close(warded.hp, warded.max)
  close(shielded.hp, shielded.max)
  close(b.hp, 0)
  close(magic(a), 2)
  const plain = fighter(1, 0, 'dekker')
  fire(plain, warded, 'alternative', 15)
  close(magic(plain), 0)
})

test('Stasis Bomb power survives Rebirth and a temporary power change expiring', () => {
  const a = fighter(0, 0, 'dekker', { augment, items: ['rebirth'] })
  const b = fighter(5, 500, 'grux')
  a.expiries = [{ at: 1, magic: 8, power: 0 }]
  upkeep(a, 0, 0)
  close(magic(a), 8)
  fire(a, b, 'alternative', 0)
  close(magic(a), 10)
  upkeep(a, 1, 0.125)
  close(magic(a), 2)
  a.hp = 1
  basic(b, a, 2, () => 1)
  close(a.hp, 0)
  itemRebirth(a, 5)
  assert.ok(a.hp > 0)
  upkeep(a, 5, 0.125)
  close(magic(a), 2)
  const next = fighter(6, 500, 'murdock')
  fire(a, next, 'primary', 5)
  close(next.max - next.hp, 250 + 0.8 * 2)
})

test('New Stasis Bomb power also reaches Prophecy on the next basic attack', () => {
  const a = fighter(0, 0, 'dekker', { augment, items: ['prophecy'] })
  const target = fighter(5, 500, 'grux')
  const shot = (time) => {
    const hp = target.hp
    basic(a, target, time, () => 1)
    return hp - target.hp
  }
  const initial = shot(0)
  fire(a, target, 'alternative', 1)
  close(shot(2) - initial, 0.15 * 2)
})
