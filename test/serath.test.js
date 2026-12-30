import assert from 'node:assert/strict'
import test from 'node:test'
import { basic, upkeep } from '../combat-effects.js'
import { skirmish } from '../fight.js'
import { fightSettings } from '../match.js'
import { advance, close, fighter, fire } from '../qa/fight-fixture.js'

const serath = (augment = '') => fighter(0, 0, 'serath', { augment })
function enemy(index, x, items = []) {
  const b = fighter(index, x, 'murdock', { items })
  b.stats.physicalArmor = 0
  return b
}

test('a ranged opening within Ascend reach saves Auto Blink and delays damage until landing', () => {
  const duel = [serath('crushing-descent'), enemy(5, 0)]
  const settings = fightSettings({ sides: [{ aim: 100 }, { blink: 'off' }] })
  // Seed 8 opens at 1,159 units with Serath ready to cast on the first tick.
  const hover = skirmish(duel, { ...settings, seconds: 0.375 }, 8, undefined, { track: 0 })
  assert.deepEqual(hover.gear.casts, { secondary: 1 })
  close(hover.ours.blinks, 0)
  close(hover.ours.damage, 0)
  close(hover.ours.shots, 0)
  const landing = skirmish(duel, { ...settings, seconds: 0.625 }, 8)
  close(landing.theirs.disabled, 0.2)
})

test('Ascend dives onto the selected ground after hovering and hits enemies there at landing', () => {
  const a = serath('crushing-descent')
  const b = enemy(5, 1200)
  const c = enemy(6, 750)
  const d = enemy(7, 1800)
  d.stats.tenacity = 100
  fire(a, b, 'secondary', 0, [a], [b, c, d])
  advance(a, 0, 0.25)
  close(a.x, 0)
  close(a.airborne, 0.375)
  close(a.damage, 0)
  b.x = 1651
  d.x = 1300
  advance(a, 0.25, 0.375)
  close(a.x, 1200)
  close(b.hp, b.max)
  close(b.ccUntil, 0)
  close(c.max - c.hp, 160)
  close(c.ccUntil, 0.375 + 0.2)
  close(d.max - d.hp, 160)
  close(d.ccUntil, 0.375 + 0.1)
})

test('a missed Ascend still travels up to 1,350 units without dealing damage or applying control', () => {
  const a = serath('crushing-descent')
  const b = enemy(5, 1700)
  fire(a, b, 'secondary', 0, [a], [b], () => 1)
  advance(a, 0, 0.375)
  close(a.x, 1350)
  close(b.hp, b.max)
  close(b.ccUntil, 0)
})

test('Crushing Descent requires HP damage on each target and respects CC immunity', () => {
  const a = serath('crushing-descent')
  const b = enemy(5, 800, ['mesmer'])
  const c = enemy(6, 900)
  const d = enemy(7, 1000)
  const e = enemy(8, 1100)
  c.shields.push({ amount: 180, until: 1 })
  d.immuneUntil = 1
  e.shields.push({ amount: 100, until: 1 })
  fire(a, b, 'secondary', 0, [a], [b, c, d, e])
  advance(a, 0, 0.375)
  close(b.veilReady, 60.375)
  close(b.hp, b.max)
  close(c.shields[0].amount, 20)
  close(c.hp, c.max)
  close(d.max - d.hp, 160)
  for (const x of [b, c, d]) close(x.ccUntil, 0)
  close(e.max - e.hp, 60)
  close(e.ccUntil, 0.575)
})

test('Chastise resets the basic timer and applies full on-hits and slows only in front', () => {
  const a = serath('wrath-unleashed')
  a.next = 4
  a.buff.onHit = 20
  const b = enemy(5, 0)
  b.y = 250
  const c = enemy(6, -200)
  c.y = 100
  const d = enemy(7, 0)
  d.y = -10
  const e = enemy(8, 550)
  e.y = 100
  const f = enemy(9, 0, ['mesmer'])
  f.y = 150
  fire(a, b, 'alternative', 1, [a], [b, c, d, e, f])
  close(a.next, 1)
  close(a.wrath.length, 2)
  for (const x of [b, c]) {
    close(x.max - x.hp, 190 + 20)
    close(x.slow, 0.45)
    close(x.slowUntil, 2.5)
  }
  for (const x of [d, e, f]) {
    close(x.hp, x.max)
    assert.ok(!x.slowUntil)
  }
  close(f.veilReady, 61)
})

test('a missed Chastise resets the timer on use with no damage or slow', () => {
  const a = serath()
  a.next = 3
  const b = enemy(5, 150)
  fire(a, b, 'alternative', 1, [a], [b], () => 1)
  close(a.next, 1)
  close(b.hp, b.max)
  assert.ok(!b.slowUntil)
})

test('Heaven’s Fury protects Serath and prioritizes the mark before spreading the five strikes', () => {
  const a = serath()
  const b = enemy(5, 400)
  const c = enemy(6, 250)
  a.buff.onHit = 20
  b.buff.reflect = 0.15
  fire(a, b, 'primary', 0, [a], [c, b])
  advance(a, 0, 0.25)
  close(b.max - b.hp, 125 + 20 * 0.35)
  close(c.hp, c.max)
  basic(c, a, 0.25, () => 1)
  close(a.hp, a.max)
  assert.ok(a.immuneUntil > 0.25)
  advance(a, 0.25, 0.5)
  close(c.max - c.hp, 125 + 20 * 0.35)
  b.x = 550
  advance(a, 0.5, 1)
  close(b.max - b.hp, 125 * (1 + 3 * 0.3) + 4 * 20 * 0.35)
  close(a.x, b.x)
  close(a.hidden, 1)
  basic(c, a, 1, () => 1)
  assert.ok(a.hp < a.max)
})

test('Heaven’s Fury ends immediately on marked death and preserves preexisting control immunity', () => {
  for (const byAlly of [true, false]) {
    const a = serath()
    a.immuneUntil = 2
    const b = enemy(5, 500)
    const c = enemy(6, 350)
    b.hp = 1
    fire(a, b, 'primary', 0, [a], [b, c])
    if (byAlly) b.hp = 0
    const end = byAlly ? 0.125 : 0.25
    advance(a, 0, end)
    close(a.hidden, end)
    close(a.stoneUntil, end)
    close(a.immuneUntil, 2)
    close(a.x, 500)
    advance(a, end, 1)
    close(c.hp, c.max)
  }
})

test('Fallen Grace credits assists but a distant visage requires contact within 10s', () => {
  for (const pickup of [2, 11]) {
    const a = serath('vital-resonance')
    const ally = fighter(1, 0, 'murdock')
    const b = enemy(5, 100)
    a.hp -= 500
    a.cd.primary = 12
    basic(a, b, 0, () => 1)
    b.x = 900
    b.hp = 1
    basic(ally, b, 1, () => 1)
    b.x = 0
    upkeep(a, 1.125, 0.125, [b])
    close(a.cd.primary, 12)
    close(a.healing, 0)
    assert.ok(!a.wingsUntil)
    a.x = 900
    upkeep(a, pickup, 0.125, [b])
    close(a.cd.primary, pickup === 2 ? 5.5 : 12)
    close(a.healing, pickup === 2 ? 1.7 * a.stats.physicalPower : 0)
    close(a.wingsUntil ?? 0, pickup === 2 ? 9 : 0)
  }
})

test('a pickup before learning Heresy still refunds basic ability cooldowns', () => {
  const a = fighter(0, 0, 'serath', { level: 5 })
  const b = enemy(5, 100)
  b.hp = 1
  a.cd.primary = 11
  basic(a, b, 1, () => 1)
  upkeep(a, 1.125, 0.125, [b])
  close(a.cd.primary, 4.5)
  assert.ok(!a.wingsUntil)
})

test('a free Heresy kill queues a second pulse exactly once and never spends mana or cooldown', () => {
  const a = serath()
  const b = enemy(5, 100)
  const c = enemy(6, 200)
  const d = enemy(7, 250)
  const e = enemy(8, 300, ['mesmer'])
  const enemies = [b, c, d, e]
  b.hp = c.hp = 1
  a.mana = 0
  a.cd.ultimate = 100
  basic(a, b, 1, () => 1)
  upkeep(a, 1.125, 0.125, enemies)
  close(c.hp, 0)
  close(a.earnedTakedowns, 2)
  close(d.max - d.hp, 120)
  close(e.hp, e.max)
  close(d.burns[0].dps, 45 / 2)
  close(a.haste, 60)
  close(a.stride, 0.3)
  upkeep(a, 1.25, 0.125, enemies)
  upkeep(a, 1.375, 0.125, enemies)
  close(d.max - d.hp, 240)
  close(e.max - e.hp, 120)
  close(a.wingsUntil, 8.25)
  close(d.burns.length, 1)
  close(a.mana, 0)
  close(a.cd.ultimate, 100)
  close(a.casts, 0)
})
