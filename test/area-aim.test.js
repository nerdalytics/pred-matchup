import assert from 'node:assert/strict'
import test from 'node:test'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

const noRoll = () => assert.fail('Unexpected accuracy roll')
const miss = () => 0.99
const enemy = (index = 5, x = 250) => fighter(index, x, 'murdock')

test('self-centered attacks hit nearby enemies, respecting range and individual spell shields', () => {
  for (const [hero, slot, delay = 0] of [
    ['adele', 'primary'],
    ['bayle', 'secondary'],
    ['boris', 'secondary', 2.5],
    ['faith', 'ultimate'],
    ['feng-mao', 'secondary'],
  ]) {
    const a = fighter(0, 0, hero)
    const b = enemy()
    const edge = enemy(6, -550)
    const outside = enemy(7, 551)
    const warded = fighter(8, 150, 'feng-mao')
    warded.fengWard = delay + 1
    fire(a, b, slot, 0, [a], [b, edge, outside, warded], noRoll)
    advance(a, 0, delay)
    assert.ok(b.hp < b.max, hero)
    close(edge.hp, b.hp)
    close(outside.hp, outside.max)
    close(warded.hp, warded.max)
    close(warded.parryUntil, delay + 5)
    close(warded.ccUntil, 0)
    if (hero === 'boris') assert.ok(b.ccUntil > delay)
    if (hero === 'bayle' || hero === 'feng-mao') assert.ok(b.slowUntil > 0)
  }
})

test('Aurora resolves her dash origin, ring crossing and freeze by position but still aims Sweep', () => {
  const a = fighter(0, 0, 'aurora', { augment: 'glacial-thorns' })
  const b = enemy(5, 150)
  fire(a, b, 'primary', 0, [a], [b], noRoll)
  close(b.rootUntil, 0.5)
  close(a.x, 150)
  const c = enemy(6, 250)
  fire(a, c, 'secondary', 1, [a], [c], noRoll)
  assert.equal(c.rootUntil, undefined)
  c.x = 800
  advance(a, 1, 1.125)
  assert.ok(c.rootUntil > 1.125)
  const d = enemy(7, 700)
  fire(a, d, 'ultimate', 2, [a], [c, d], noRoll)
  close(d.slowUntil, 3.5)
  assert.equal(c.slowUntil, undefined)
  const hp = d.hp
  fire(a, d, 'alternative', 2, [a], [d], miss)
  advance(a, 2, 3)
  close(d.hp, hp)
})

test('Particle Shredder homes while its target is in range, Hellfire only homes its extra bolt', () => {
  const argus = fighter(0, 0, 'argus')
  const b = enemy(5, 1550)
  fire(argus, b, 'alternative', 0, [argus], [b], noRoll)
  advance(argus, 0, 0.25)
  close(argus.damage, spell(argus, 'alternative').rows[0].value)
  b.x++
  advance(argus, 0.25, 0.5)
  assert.equal(argus.shredder, null)

  const a = fighter(0, 0, 'akeron')
  const c = enemy()
  fire(a, c, 'primary', 0, [a], [c], miss)
  advance(a, 0, 1.5)
  close(c.hp, c.max)
  advance(a, 1.5, 1.75)
  close(a.damage, spell(a, 'primary').rows[0].value)
  close(c.slow, 0.07)
})

test('Right Crunch aims the forward jab and checks proximity for the Turbo uppercut on a repeat', () => {
  for (const distance of [550, 551]) {
    const a = fighter(0, 0, 'crunch')
    const b = enemy(5, distance)
    fire(a, b, 'primary', 0, [a], [b], miss)
    fire(a, b, 'secondary', 1, [a], [b], miss)
    close(b.hp, b.max)
    fire(a, b, 'ultimate', 2, [a], [b], noRoll)
    assert.equal(b.hp < b.max, distance === 550)
    assert.equal(b.ccUntil > 2, distance === 550)
  }
})

test('one aim check covers each placed explosion, line, cone, gate or landing', () => {
  for (const [hero, slot] of [
    ['drongo', 'primary'],
    ['drongo', 'ultimate'],
    ['feng-mao', 'ultimate'],
    ['gadget', 'secondary'],
    ['greystone', 'alternative'],
  ]) {
    for (const aimed of [true, false]) {
      const a = fighter(0, 0, hero)
      const b = enemy()
      const c = enemy(6, 300)
      let rolls = 0
      fire(a, b, slot, 0, [a], [b, c], () => {
        rolls++
        return aimed ? 0 : 0.99
      })
      if (hero === 'gadget') advance(a, 0, 1)
      assert.equal(rolls, 1, hero)
      for (const x of [b, c]) assert.equal(x.hp < x.max, aimed, hero)
    }
  }
})
