import assert from 'node:assert/strict'
import test from 'node:test'
import { applyControl, interruptChannel } from '../cc.js'
import { skirmish } from '../fight.js'
import { fightSettings } from '../match.js'
import { advance, close, fighter, fire } from '../qa/fight-fixture.js'

const kallari = () => fighter(0, 0, 'kallari')
function enemy(index, x, y = 0, items = []) {
  const b = fighter(index, x, 'murdock', { items })
  b.y = y
  b.stats.physicalArmor = 0
  b.hp = b.max = 5000
  return b
}

test('Kallari saves Auto Blink within Guillotine range but cannot start the dash while rooted', () => {
  const settings = fightSettings({ sides: [{ aim: 100 }, { blink: 'off' }] })
  for (const rooted of [false, true]) {
    const a = kallari()
    const b = enemy(5, 0)
    a.spells = a.spells.filter((s) => s.slot === 'ultimate')
    if (rooted) a.rootUntil = 1
    b.spells = []
    // Seed 1133 starts at 888 units, just inside dash range.
    const result = skirmish([a, b], { ...settings, seconds: 0.125 }, 1133, undefined, { track: 0 })
    close(result.ours.blinks, 0)
    assert.deepEqual(result.gear.casts, rooted ? {} : { ultimate: 1 })
  }
})

test('Guillotine triggers Combustion on the first enemy crossed even within a single tick', () => {
  const a = fighter(0, 0, 'kallari', { items: ['combustion'] })
  const far = enemy(5, 445)
  const near = enemy(6, 50)
  fire(a, far, 'ultimate', 0, [a], [far, near])
  advance(a, 0, 0.25)
  close(far.max - far.hp, 380 + 0.85 * a.stats.physicalPower)
  assert.ok(near.hp < far.hp)
})

test('Guillotine dashes through the line once and scores each enemy’s missing health on contact', () => {
  const a = kallari()
  const b = enemy(5, 270, 360)
  const c = enemy(6, 540, 720)
  const d = enemy(7, -60, -80)
  const e = enemy(8, 543, 724)
  const f = enemy(9, 430, 240)
  const damage = 380 + 0.85 * a.stats.physicalPower
  fire(a, b, 'ultimate', 0, [a], [c, b, d, e, f])
  advance(a, 0, 0.125)
  close(a.x, 0)
  close(a.damage, 0)
  advance(a, 0.125, 0.25)
  close(a.x, 270)
  close(a.y, 360)
  close(b.max - b.hp, damage)
  close(c.hp, c.max)
  c.hp = c.max / 2
  advance(a, 0.25, 0.375)
  close(a.x, 540)
  close(a.y, 720)
  close(c.max / 2 - c.hp, damage * 1.75)
  close(b.max - b.hp, damage)
  for (const x of [d, e, f]) close(x.hp, x.max)
})

test('Guillotine resists a pull, slow and stun during the cast while incoming damage still lands', () => {
  const a = kallari()
  const b = fighter(5, 400, 'mourn')
  const stun = { rank: 1, stun: 1 }
  fire(a, b, 'ultimate', 0)
  fire(b, a, 'alternative', 0)
  advance(b, 0, 0.125)
  close(a.max - a.hp, 260)
  close(a.x, 0)
  assert.ok(!a.slowUntil)
  assert.equal(interruptChannel(a, 0.125), false)
  advance(a, 0, 0.25)
  assert.equal(applyControl(b, a, stun, 0.25), false)
  close(a.ccUntil, 0)
  advance(a, 0.25, 0.375)
  close(a.x, 900)
  assert.ok(b.hp < b.max)
  assert.equal(applyControl(b, a, stun, 0.375), true)
  close(a.ccUntil, 1.375)
})

test('a spell shield protects just its owner and sidestepping avoids the committed dash', () => {
  const a = kallari()
  const b = enemy(5, 300, 0, ['mesmer'])
  const c = enemy(6, 500)
  const d = enemy(7, 750, 150)
  const e = enemy(8, 800)
  e.buff.stasis = true
  fire(a, c, 'ultimate', 0, [a], [b, c, d, e])
  c.y = 151
  advance(a, 0, 0.375)
  close(b.veilReady, 60.25)
  for (const x of [b, c, e]) close(x.hp, x.max)
  assert.ok(d.hp < d.max)
  close(a.x, 900)
  close(a.y, 0)
})

test('a missed Guillotine still moves Kallari and preserves a longer immunity', () => {
  const a = kallari()
  const b = enemy(5, 500)
  a.immuneUntil = 2
  fire(a, b, 'ultimate', 0, [a], [b], () => 1)
  advance(a, 0, 0.375)
  close(a.damage, 0)
  close(a.x, 900)
  close(a.immuneUntil, 2)
})
