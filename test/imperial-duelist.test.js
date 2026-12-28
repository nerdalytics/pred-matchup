import { strict as assert } from 'node:assert'
import test from 'node:test'
import { cleanse } from '../cc.js'
import { basic } from '../combat-effects.js'
import { close, fighter, fire } from '../qa/fight-fixture.js'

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
