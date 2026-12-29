import assert from 'node:assert/strict'
import test from 'node:test'
import { cleanse } from '../cc.js'
import { basic, heal, towerHit } from '../combat-effects.js'
import { cancelCasts } from '../hero-timing.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

function target(index = 5) {
  const b = fighter(index, 100, 'murdock')
  b.stats.physicalArmor = 0
  b.hp = b.max = 10000
  return b
}
function mawKill(a, t = 0) {
  const enemy = target()
  enemy.hp = 10
  fire(a, enemy, 'alternative', t)
  close(enemy.hp, 0)
}
const swing = (a, b, t) => basic(a, b, t, () => 0.99, [b])

test('hits in both directions refresh one Hunger stream without delaying its next pulse', () => {
  const a = fighter(0, 0, 'akeron')
  const b = target()
  swing(a, b, 0)
  close(a.pact.hunger, 5)
  swing(b, a, 0.25)
  close(a.pact.hunger, 5.5)
  fire(a, b, 'secondary', 0.375)
  close(a.pact.hunger, 10.5)
  advance(a, 0.375, 0.5)
  close(a.pact.hunger, 11.5)
  advance(a, 0.5, 3.375)
  close(a.pact.hunger, 13.5)
  advance(a, 3.375, 4.375)
  close(a.pact.hunger, 10.5)
  swing(a, b, 4.375)
  advance(a, 4.375, 4.875)
  close(a.pact.hunger, 16.5)
  advance(a, 4.875, 15)
  assert.equal(a.pact, null)
})

test('only damaging contacts grant Hunger, including each Hellfire hit, pull and bite', () => {
  const a = fighter(0, 0, 'akeron')
  const b = target()
  b.shields.push({ amount: 1e4, until: 3 })
  swing(a, b, 0)
  assert.equal(a.pact, undefined)
  b.shields.length = 0
  fire(a, b, 'primary', 0)
  advance(a, 0, 1.875)
  close(a.pact.hunger, 11 * 0.5 + 3)
  fire(a, b, 'alternative', 1.875)
  close(a.pact.hunger, 23.5)
  fire(a, b, 'ultimate', 1.875)
  advance(a, 1.875, 2.125)
  close(a.pact.hunger, 28.5)
  const roar = fighter(1, 0, 'akeron', { augment: 'roar-of-torment' })
  fire(roar, b, 'ultimate', 0)
  advance(roar, 0, 0.25)
  close(roar.pact.hunger, 2.5)
})

test('Hunger boosts healing, the hundredth point awakens, and a new life starts empty', () => {
  const a = fighter(0, 0, 'akeron')
  const b = target()
  for (let i = 0; i < 19; i++) swing(a, b, 0)
  close(a.pact.hunger, 95)
  a.hp -= 500
  heal(a, 100, 0)
  close(a.healing, 123.75)
  for (let i = 0; i < 4; i++) swing(b, a, 0)
  close(a.pact.hunger, 97)
  advance(a, 0, 1.375)
  assert.equal(a.pact.awakenedUntil, undefined)
  advance(a, 1.375, 1.5)
  close(a.pact.awakenedUntil, 11.5)
  close(a.pact.hunger, 100)
  swing(a, b, 2)
  close(a.pact.awakenedUntil, 11.5)
  cancelCasts(a, 2.25)
  assert.equal(a.pact, null)
})

test('Crushing Maw kills grant 10s of Awakened mitigation at the listed level 1 and 18 endpoints', () => {
  for (const [level, reduction] of [
    [1, 0.05],
    [18, 0.1775],
  ]) {
    const a = fighter(0, 0, 'akeron', { level, ranks: { alternative: 1 } })
    const enemy = fighter(5, 100, 'akeron')
    mawKill(a)
    a.stats.magicalArmor = 0
    const raw = spell(enemy, 'secondary').rows[0].value
    fire(enemy, a, 'secondary', 9.875)
    close(a.max - a.hp, raw * (1 - reduction))
    const before = a.hp
    fire(enemy, a, 'secondary', 10)
    close(before - a.hp, raw)
    close(a.pact.hunger, 0.5)
  }
})

test('a direct hit reaching 100 awakens immediately, without reducing tower shots or extending on a second kill', () => {
  const a = fighter(0, 0, 'akeron')
  const b = target()
  a.stats.physicalArmor = 0
  for (let i = 0; i < 20; i++) swing(a, b, 0)
  close(a.pact.awakenedUntil, 10)
  close(towerHit(a, 100, 1), 100)
  mawKill(a, 2)
  close(a.pact.awakenedUntil, 10)
  advance(a, 2, 10)
  assert.equal(a.pact, null)
  towerHit(a, 100, 11)
  assert.equal(a.pact, null)
})

test('Awakened Hellfire adds half a volley, keeps diminishing returns and enhances the Web Shot root', () => {
  const a = fighter(0, 0, 'akeron')
  const b = target()
  mawKill(a)
  fire(a, b, 'primary', 1)
  advance(a, 1, 3.5)
  // 15 regular fireballs and one homing hit.
  close(b.max - b.hp, 62 * (1 + 0.8 + 0.6 + 0.4 + 12 * 0.2))
  fire(a, b, 'secondary', 4)
  close(b.rootUntil, 5.5)
  fire(a, b, 'secondary', 10)
  close(b.rootUntil, 11.25)
})

test('Awakened Crushing Maw shreds both armors after the hit for allies until expiry or cleanse', () => {
  const a = fighter(0, 0, 'akeron')
  const ally = fighter(1, 0, 'akeron')
  const b = target()
  b.stats.physicalArmor = b.stats.magicalArmor = 100
  mawKill(a)
  fire(a, b, 'alternative', 1)
  close(b.max - b.hp, (150 * 1.35) / 2)
  const check = (time, armor) => {
    const start = b.hp
    swing(ally, b, time)
    fire(ally, b, 'secondary', time)
    close(start - b.hp, ((135.1 + 170) * 100) / (100 + armor))
  }
  check(1.125, 75)
  check(6, 100)
  fire(a, b, 'alternative', 6.125)
  cleanse(b, 6.25)
  check(6.375, 100)
})

test('a Consume execution fills Hunger and its health reward powers subsequent Crushing Maw hits and healing', () => {
  const a = fighter(0, 0, 'akeron')
  const victim = target()
  victim.hp = 250
  fire(a, victim, 'ultimate', 0)
  advance(a, 0, 0.25)
  close(a.pact.hunger, 100)
  close(a.max, a.stats.health + 150)
  a.hp -= 800
  const b = target()
  const before = a.healing
  fire(a, b, 'alternative', 1)
  close(b.max - b.hp, (150 + 0.045 * 150) * 1.35)
  close(a.healing - before, (24 + 0.0475 * a.max) * 1.25)
})
