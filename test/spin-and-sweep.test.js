import assert from 'node:assert/strict'
import test from 'node:test'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

const noRoll = () => assert.fail('Unexpected accuracy roll')
const miss = () => 0.99
const enemy = (index, x, items = []) => fighter(index, x, 'murdock', { items })

test('Ashen Vow checks the outer edge on release and hits behind Scarlett', () => {
  const a = fighter(0, 0, 'scarlett')
  const edge = enemy(5, 600)
  const behind = enemy(6, -100)
  const escaped = enemy(7, 300)
  const warded = enemy(8, -400, ['mesmer'])
  fire(a, edge, 'primary', 0, [a], [edge, behind, escaped, warded], noRoll)
  edge.x = 560
  escaped.x = 561
  advance(a, 0, 0.25)
  assert.ok(edge.hp < behind.hp && behind.hp < behind.max)
  close(edge.slowUntil, 1.75)
  close(a.cindaraUntil, 4.25)
  close(escaped.hp, escaped.max)
  close(warded.hp, warded.max)
  close(warded.veilReady, 60.25)
})

test('Yurei marks and heals on an in-range spin, but an aimed dash can miss that mark', () => {
  const a = fighter(0, 0, 'yurei')
  const b = enemy(5, -550)
  const warded = enemy(6, -400, ['mesmer'])
  a.hp /= 2
  fire(a, b, 'primary', 0, [a], [b, warded], noRoll)
  close(a.healing, 100)
  close(a.soulRip.get(b), 4)
  assert.ok(!a.soulRip.has(warded))
  const hp = b.hp
  fire(a, b, 'secondary', 1, [a], [b], miss)
  close(b.hp, hp)
  close(a.soulRip.get(b), 4)
  close(a.resets, 0)
})

test('Soulstorm picks up late entrants and only pulls enemies still in range', () => {
  const a = fighter(0, 0, 'yurei')
  const b = enemy(5, 600)
  const escaped = enemy(6, -550)
  fire(a, b, 'ultimate', 0, [a], [b, escaped], noRoll)
  advance(a, 0, 0.5)
  close(b.hp, b.max)
  assert.ok(escaped.hp < escaped.max)
  const hp = escaped.hp
  b.x = 450
  escaped.x = -551
  advance(a, 0.5, 1.5)
  assert.ok(b.hp < b.max)
  close(b.x, a.x)
  close(escaped.x, -551)
  close(escaped.hp, hp)
})

test('Ruthless Assault spins freely, then aims each forward strike once', () => {
  const a = fighter(0, 0, 'terra')
  a.hersir = 5
  const front = enemy(5, 300)
  const other = enemy(6, 250)
  const behind = enemy(7, -100)
  const rolls = [0.99, 0]
  fire(a, front, 'primary', 0, [a], [front, other, behind], () => rolls.shift())
  advance(a, 0, 0.125)
  assert.equal(rolls.length, 2)
  assert.ok(behind.hp < behind.max)
  close(front.hp, behind.hp)
  advance(a, 0.125, 0.375)
  close(front.hp, behind.hp)
  advance(a, 0.375, 0.75)
  assert.ok(front.hp < behind.hp)
  close(other.hp, front.hp)
  close(a.cd.primary, 0.8 * spell(a, 'primary').cooldown)
})

test('a single aimed swing or area uses one placement roll with separate defenses', () => {
  for (const [hero, slot, delay = 0] of [
    ['riktor', 'primary'],
    ['riktor', 'ultimate'],
    ['sevarog', 'primary'],
    ['sevarog', 'secondary'],
    ['zarus', 'primary', 1.5],
  ]) {
    for (const lands of [true, false]) {
      const a = fighter(0, 0, hero)
      const b = enemy(5, 300)
      const c = enemy(6, 330)
      const warded = enemy(7, 310, ['mesmer'])
      let rolls = 0
      fire(a, b, slot, 0, [a], [b, c, warded], () => {
        rolls++
        return lands ? 0 : 0.99
      })
      advance(a, 0, delay)
      assert.equal(rolls, 1, `${hero} ${slot}`)
      assert.equal(b.hp < b.max, lands)
      assert.equal(c.hp < c.max, lands)
      assert.equal(warded.veilReady > delay, lands)
      close(warded.hp, warded.max)
      close(warded.ccUntil, 0)
    }
  }
})
