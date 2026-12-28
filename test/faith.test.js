import assert from 'node:assert/strict'
import test from 'node:test'
import { basic } from '../combat-effects.js'
import { basicHit } from '../fight-profile.js'
import { cancelCasts } from '../hero-timing.js'
import { advance, close, fighter, fire } from '../qa/fight-fixture.js'

const noCrit = () => 0.99
const faith = (options = {}) => fighter(0, 0, 'faith', { augment: 'libellus', ...options })
function target(index = 5) {
  const b = fighter(index, 100, 'steel')
  b.stats.physicalArmor = 0
  return b
}

test('Libellus primes on cast even when Binding Verse misses and only shortens running basics', () => {
  const a = faith()
  const b = target()
  a.cd = { secondary: 1.5, alternative: 0, ultimate: 30 }
  fire(a, b, 'primary', 0, [a], [b], noCrit)
  close(b.hp, b.max)
  close(a.cd.primary, 11)
  basic(a, b, 1, noCrit)
  assert.deepEqual(a.cd, { primary: 10, secondary: 1, alternative: 0, ultimate: 30 })
  close(b.max - b.hp, basicHit(a, b) + 76)
  assert.equal(a.itemRefunds, undefined)
  assert.ok(a.interactions.has('Libellus refunded cooldowns'))
  const before = b.hp
  basic(a, b, 2, noCrit)
  close(before - b.hp, basicHit(a, b))
  close(a.cd.primary, 10)
})

test('Libellus adds one magical hit using current power without copying a basic crit or item proc', () => {
  const a = faith({ items: ['ashbringer'] })
  const b = target()
  b.stats.magicalArmor = 100
  fire(a, b, 'primary', 0, [a], [b], noCrit)
  a.itemMagic = 100
  const before = a.cd.primary
  basic(a, b, 1, () => 0)
  close(b.max - b.hp, basicHit(a, b) * 1.5 + (76 + 20) / 2)
  close(a.itemRefunds.primary, 0.12 * (before - 2))
  close(a.cd.primary, before - 1 - a.itemRefunds.primary)
  assert.equal(a.shots, 1)
  assert.equal(a.combatCritHits, 1)
})

test('Libellus stores at most two tomes and uses the oldest live tome on each basic', () => {
  for (const [firstShot, hits] of [
    [4.5, 2],
    [5, 1],
    [6, 0],
  ]) {
    const a = faith()
    const b = target()
    fire(a, b, 'primary', 0)
    fire(a, b, 'ultimate', 1)
    fire(a, b, 'secondary', 2)
    const before = b.hp
    for (let i = 0; i < 3; i++) {
      basic(a, b, firstShot + 0.875 * i, noCrit)
      const count = Math.min(i + 1, hits)
      close(a.cd.primary, 11 - count)
      close(before - b.hp, basicHit(a, b) * (i + 1) + 76 * count)
    }
    close(a.cd.ultimate, 116)
  }
})

test('a later cast can refill expired slots and send a tome to a different target', () => {
  const a = faith()
  const b = target()
  const c = target(6)
  fire(a, b, 'primary', 0)
  fire(a, b, 'ultimate', 1)
  fire(a, b, 'alternative', 6)
  basic(a, c, 7, noCrit)
  close(c.max - c.hp, basicHit(a, c) + 76)
  close(a.cd.primary, 10)
  close(a.cd.alternative, 13)
  close(a.cd.ultimate, 116)
  basic(a, c, 8, noCrit)
  close(a.cd.alternative, 13)
})

test('a lone ultimate can prime a tome without creating a cooldown or claiming a refund', () => {
  const a = faith()
  const b = target()
  fire(a, b, 'ultimate', 0)
  const before = b.hp
  basic(a, b, 1, noCrit)
  close(before - b.hp, basicHit(a, b) + 76)
  assert.deepEqual(a.cd, { ultimate: 115 })
  assert.ok(!a.interactions.has('Libellus refunded cooldowns'))
})

test('Kindred Light grants a single tome per cast regardless of the number of healing ticks', () => {
  const a = faith()
  const ally = fighter(1, 25, 'kira')
  const b = target()
  ally.hp -= 500
  a.aidFocus = ally.index
  fire(a, b, 'secondary', 0, [a, ally])
  advance(a, 0, 1.5)
  assert.ok(ally.hp > ally.max - 500)
  basic(a, b, 2, noCrit)
  basic(a, b, 3, noCrit)
  close(a.cd.secondary, 7)
  close(b.max - b.hp, 2 * basicHit(a, b) + 76)
})

test('a blocked basic preserves a tome and a full damage shield absorbs it on contact', () => {
  const a = faith()
  const b = target()
  fire(a, b, 'primary', 0, [a], [b], noCrit)
  b.forceWall = { x: 50, y: 0, dir: { x: 1, y: 0 }, halfWidth: 100, until: 2 }
  b.shields.push({ amount: 1000, until: 4 })
  basic(a, b, 1, noCrit)
  close(a.cd.primary, 11)
  close(b.shields[0].amount, 1000)
  basic(a, b, 2, noCrit)
  close(b.hp, b.max)
  close(b.shields[0].amount, 1000 - basicHit(a, b) - 76)
  close(a.cd.primary, 10)
})

test('a finishing tome grants a refund while a finishing basic spends the tome without hitting again', () => {
  for (const tomeKill of [false, true]) {
    const a = faith()
    const b = target()
    const c = target(6)
    fire(a, b, 'primary', 0, [a], [b], noCrit)
    b.hp = tomeKill ? basicHit(a, b) + 1 : 1
    basic(a, b, 1, noCrit)
    close(b.hp, 0)
    close(a.cd.primary, tomeKill ? 10 : 11)
    basic(a, c, 2, noCrit)
    close(c.max - c.hp, basicHit(a, c))
  }
})

test('stored tomes never carry over into a new life or another Faith loadout', () => {
  for (const augment of ['libellus', 'book-buddy']) {
    const a = faith({ augment })
    const b = target()
    fire(a, b, 'primary', 0, [a], [b], noCrit)
    if (augment === 'libellus') cancelCasts(a, 1)
    basic(a, b, 4, noCrit)
    close(b.max - b.hp, basicHit(a, b))
    close(a.cd.primary, 11)
  }
})
