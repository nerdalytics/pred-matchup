import test from 'node:test'
import { attackInterval, basic } from '../combat-effects.js'
import { heroSpeed } from '../hero-events.js'
import { advance, close, fighter, fire } from '../qa/fight-fixture.js'

const serath = (conditions = {}) => fighter(0, 0, 'serath', { augment: 'wrath-unleashed', conditions })
const enemy = () => fighter(5, 100, 'grux')
function checkSpeed(a, t, stacks) {
  close(attackInterval(a, t), (100 * a.stats.basicAttackTime) / (a.base.attackSpeed + 0.75 * stacks))
}

test('Wrath Unleashed counts one stack per landed basic or Chastise and expires each after 3s', () => {
  const a = serath()
  const b = enemy()
  basic(a, b, 0, () => 1)
  checkSpeed(a, 0, 1)
  fire(a, b, 'alternative', 1)
  checkSpeed(a, 1, 2)
  checkSpeed(a, 3, 1)
  checkSpeed(a, 4, 0)
  basic(a, b, 5, () => 1)
  checkSpeed(a, 5, 1)
})

test('each successful Heaven’s Fury strike stacks Wrath, while Ascend and missed attacks do not', () => {
  const a = serath()
  const b = enemy()
  fire(a, b, 'secondary', 0)
  fire(a, b, 'alternative', 1, [a], [b], () => 1)
  checkSpeed(a, 1, 0)
  fire(a, b, 'primary', 2)
  advance(a, 2, 2.5)
  checkSpeed(a, 2.5, 2)
  advance(a, 2.5, 3)
  checkSpeed(a, 3, 5)
  checkSpeed(a, 5.5, 3)
  checkSpeed(a, 6, 0)
})

test('entered Wrath stacks are already part of the build and stay fixed during combat', () => {
  const a = serath({ 'augment-serath-wrath-unleashed': 8 })
  basic(a, enemy(), 0, () => 1)
  checkSpeed(a, 0, 8)
  checkSpeed(a, 4, 8)
})

test('Wrath stacks beyond five without counting separate item damage as more contacts', () => {
  const a = fighter(0, 0, 'serath', {
    augment: 'wrath-unleashed',
    items: ['sky-splitter', 'tainted-rounds', 'kingsbane'],
  })
  const b = enemy()
  basic(a, b, 0, () => 1)
  fire(a, b, 'alternative', 0.25)
  fire(a, b, 'primary', 1)
  advance(a, 1, 2)
  close(heroSpeed(a, 2), 7 * 0.75)
})
