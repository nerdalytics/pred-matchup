import { strict as assert } from 'node:assert'
import { itemGoal } from '../item-goals.js'
import { newMatch, player } from '../match.js'
import { candidateRotation } from '../rotation-estimate.js'
import test from 'node:test'
import { cleanse } from '../cc.js'
import { basic } from '../combat-effects.js'
import { close, db, fighter, fire } from '../qa/fight-fixture.js'

function feng(seat = 0, fixed = false) {
  return fighter(seat, 0, 'feng-mao', {
    augment: 'imperial-duelist',
    conditions: { 'augment-feng-mao-imperial-duelist-active': Number(fixed) },
  })
}
const enemy = (seat = 5) => fighter(seat, 200, 'murdock')
function hit(a, b, t) {
  const before = b.hp
  basic(a, b, t, () => 1, [b])
  return before - b.hp
}

test('Imperial Duelist tracks both directions separately for each pair and refreshes on contact', () => {
  const a = feng()
  const b = enemy()
  const c = enemy(6)
  const ally = feng(1)
  const outgoing = hit(a, b, 0)
  const incoming = hit(c, a, 0)
  close(hit(b, a, 0.1), incoming * 0.95)
  close(hit(b, ally, 0.2), incoming)
  close(hit(ally, b, 0.3), outgoing)
  close(hit(a, b, 2), 1.05 * outgoing)
  close(hit(a, c, 2.5), outgoing)
  close(hit(b, a, 4), incoming * 0.95)
  close(hit(b, a, 5), incoming)
  close(hit(c, a, 5), incoming * 0.95)
  close(hit(a, b, 5), outgoing)
})

test('Imperial Duelist boosts a follow-up ability until the mark is cleansed', () => {
  const a = feng()
  const b = enemy()
  const c = enemy(6)
  const d = enemy(7)
  hit(a, b, 0)
  hit(a, c, 0)
  cleanse(c, 0.5)
  const before = [b.hp, c.hp, d.hp]
  fire(a, b, 'secondary', 1, [a], [b, c, d])
  const base = before[2] - d.hp
  assert.ok(base > 0)
  close(before[0] - b.hp, base * 1.05)
  close(before[1] - c.hp, base)
})

test('a fixed Imperial Duelist preview applies once, including protection before the first swing', () => {
  const a = feng(0, true)
  const b = enemy()
  const incoming = hit(enemy(), feng(), 0)
  const outgoing = hit(feng(), enemy(), 0)
  close(hit(b, a, 0), incoming * 0.95)
  close(hit(a, b, 1), outgoing * 1.05)
  close(hit(a, b, 2), outgoing * 1.05)
})

test('a forced mark matches an earned mark on item and ability damage', () => {
  for (const id of ['prophecy', 'overlord', 'mutilator', 'cursed-ring']) {
    function compare(fixed) {
      const a = fighter(0, 0, 'feng-mao', {
        items: [id], augment: 'imperial-duelist',
        conditions: { 'augment-feng-mao-imperial-duelist-active': Number(fixed) },
      })
      const b = enemy()
      hit(a, b, 0)
      b.hp = b.max
      const basicDamage = hit(a, b, 1)
      const before = b.hp
      fire(a, b, 'secondary', 2)
      return [basicDamage, before - b.hp]
    }
    const automatic = compare(false)
    const forced = compare(true)
    close(automatic[0], forced[0])
    close(automatic[1], forced[1])
  }
})

test('fixed Imperial Duelist still boosts both build rankings after moving its trigger to impact', () => {
  const m = newMatch()
  const p = { ...player('feng-mao'), level: 18, augment: 'imperial-duelist' }
  m.players[0] = p
  const forced = { ...p, conditions: { 'augment-feng-mao-imperial-duelist-active': 1 } }
  const quick = itemGoal(db, m, 0, 'burst').value
  close(quick(forced), 1.05 * quick(p))
  const rank = (x) => candidateRotation(db, x, [{ physicalArmor: 90, magicalArmor: 40 }], false)
  close(rank(forced), 1.05 * rank(p))
})
