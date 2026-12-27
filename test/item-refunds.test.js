import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { trackControl } from '../cc.js'
import { basic, upkeep } from '../combat-effects.js'
import { itemCast, itemControl, itemTakedown } from '../item-events.js'
import { close, fighter, fire, spell } from '../qa/fight-fixture.js'

const enemy = () => fighter(5, 100, 'murdock')

test('a lethal basic attack spends Omen and triggers one critical Ashbringer refund per running basic skill', () => {
  const a = fighter(0, 0, 'sparrow', {
    items: ['omen', 'ashbringer'],
    minors: ['mechadrive'],
    conditions: { momentum: 100 },
  })
  const b = enemy()
  b.hp = 1
  a.cd = { primary: 11, secondary: 11, alternative: 1, ultimate: 25 }
  basic(a, b, 1, () => 0, [b])
  close(b.hp, 0)
  close(a.cd.primary, 1 + 10 * 0.88 * 0.8)
  close(a.cd.secondary, 1 + 9 * 0.88 * 0.8)
  close(a.refunds, 1)
  close(a.cd.ultimate, 25)
  close(a.momentum, 12)
  close(a.itemRefunds.primary, 10 * (1 - 0.88 * 0.8))
  close(a.itemRefunds.secondary, 9 * (1 - 0.88 * 0.8))
  assert.deepEqual(Object.keys(a.itemRefunds), ['primary', 'secondary'])
  basic(a, b, 2, () => 0, [b])
  close(a.momentum, 12)
  close(a.cd.primary, 1 + 10 * 0.88 * 0.8)
})

test('lethal Mercy still refunds the actual on-hit cooldowns once', () => {
  const a = fighter(0, 0, 'kira', { items: ['ashbringer', 'solaris'] })
  const b = enemy()
  b.hp = 1
  a.ravenAt = 10
  a.cd = { primary: 11, ultimate: 30 }
  fire(a, b, 'alternative', 1)
  close(b.hp, 0)
  close(a.itemRefunds.primary, 1.2)
  close(a.itemRefunds.alternative, spell(a, 'alternative').cooldown * 0.12)
  close(a.cd.ultimate, 30)
})

test('a deflection prevents both refunds, a damage shield allows both, and Giant’s Ring enforces its own timer', () => {
  const a = fighter(0, 0, 'murdock', { items: ['ashbringer'] })
  const b = fighter(5, 100, 'greystone', { items: ['giants-ring'] })
  a.cd = { primary: 12 }
  b.cd = { primary: 12, ultimate: 15 }
  b.shields.push({ amount: 10000, until: 7 })
  const fireBasic = (t) => basic(a, b, t, () => 1, [b])
  fireBasic(1)
  assert.equal(a.itemRefunds, undefined)
  assert.equal(b.itemRefunds, undefined)
  fireBasic(2)
  close(b.hp, b.max)
  close(a.itemRefunds.primary, 0.8)
  close(b.itemRefunds.primary, 0.25)
  fireBasic(2.375)
  close(b.itemRefunds.primary, 0.25)
  b.giantUntil = 5
  fireBasic(2.5)
  close(b.itemRefunds.primary, 0.75)
  close(b.cd.ultimate, 15)
})

test('no running timer means no item credit or Mechadrive event', () => {
  const a = fighter(0, 0, 'murdock', { items: ['ashbringer'], minors: ['mechadrive'] })
  const b = enemy()
  a.cd = { primary: 0, secondary: 1, alternative: Infinity, ultimate: 10 }
  basic(a, b, 1, () => 0, [b])
  assert.equal(a.itemRefunds, undefined)
  assert.equal(a.refunds ?? 0, 0)
  assert.equal(a.cd.alternative, Infinity)
})

test('Volcanica and Alternata skip the triggering ability, parked stances and ultimates', () => {
  for (const [hero, scale] of [
    ['the-fey', 1],
    ['eden', 0.4],
    ['wukong', 0.4],
  ]) {
    const a = fighter(0, 0, hero, { items: ['volcanica', 'alternata'] })
    a.cd = { primary: 11, secondary: 11, alternative: 11, ultimate: 15 }
    const parked = { primary: 12 }
    if (hero === 'eden') a.edenRest = parked
    if (hero === 'wukong') a.wukongReserve = parked
    itemCast(a, { slot: 'alternative' }, 1, [], {})
    close(a.cd.primary, 1 + (10 - 0.5 * scale) * 0.88)
    close(a.cd.secondary, a.cd.primary)
    close(a.cd.alternative, 11)
    itemCast(a, { slot: 'ultimate' }, 2, [], {})
    close(a.cd.alternative, 11 - 1.5 * scale)
    close(a.cd.ultimate, 15)
    close(parked.primary, 12)
  }
})

test('Vortex Stone and takedowns refund the remaining cooldown, with ultimate credit only for Astral Catalyst', () => {
  for (const killed of [true, false]) {
    const a = fighter(0, 0, 'steel', {
      items: ['vortex-stone', 'amulet-of-chaos', 'penumbra', 'astral-catalyst'],
    })
    const b = enemy()
    a.cd = { primary: 21, secondary: 3, alternative: 1, ultimate: 21 }
    itemControl(a, b, 1, {})
    itemControl(a, b, 1.5, {})
    close(a.cd.primary, 17)
    close(a.cd.ultimate, 21)
    itemTakedown(a, b, 2, killed)
    close(a.cd.primary, 2 + 15 * 0.35 - 4)
    close(a.cd.secondary, 2)
    close(a.itemRefunds.secondary, 0.4 + 0.6)
    close(a.itemRefunds.ultimate, 19 * (killed ? 0.25 : 0.15))
  }
})

test('Timewarp starts at arrival, temporary haste respects the rating at cast, and control pauses acceleration', () => {
  const a = fighter(0, 0, 'the-fey', { items: ['timewarp'] })
  a.arrival = 3
  a.cd = { primary: 20, ultimate: 30 }
  a.hasteAtCast = { primary: 100 }
  a.bloomUntil = a.tearBuffUntil = a.tyrantUntil = 11
  a.haltedUntil = 10
  upkeep(a, 9.875, 0.125)
  assert.equal(a.itemRefunds, undefined)
  upkeep(a, 10, 0.125)
  const accelerated = 0.125 * (0.5 + 35 / 200)
  close(a.itemRefunds.primary, accelerated)
  upkeep(a, 11, 0.125)
  close(a.itemRefunds.primary, 1 + 2 * accelerated)
  close(a.cd.ultimate, 30)
  upkeep(a, 11.125, 0.125)
  close(a.itemRefunds.primary, 1 + 2 * accelerated)
})

test('Shinbi keeps Helix and Ashbringer savings on the first dash through a second cast and a Riktor pause', () => {
  const a = fighter(0, 0, 'shinbi', { items: ['ashbringer', 'helix-treads'] })
  const b = enemy()
  const cd = spell(a, 'alternative').cooldown
  fire(a, b, 'alternative', 0)
  close(a.itemRefunds.alternative, cd * 0.5)
  basic(a, b, 0.125, () => 1, [b])
  const reduced = 0.125 + (cd * 0.5 - 0.125) * 0.92
  close(a.cd.alternative, 0.75)
  a.haltedUntil = 0.375
  trackControl(a, 0.25, 0.125)
  close(a.cd.alternative, 0.75)
  fire(a, b, 'alternative', 0.75)
  close(a.cd.alternative, reduced + 0.125)
  close(a.itemRefunds.alternative, cd - reduced)
  a.haltedUntil = 1
  trackControl(a, 0.875, 0.125)
  close(a.cd.alternative, reduced + 0.25)
  close(a.doubleCharges.times[1], 0.75 + cd + 0.125)
})

test('Steel, Zinx and TwinBlast can refund a timer with a spare charge and retain the saving after spending it', () => {
  for (const [hero, augment, slot] of [
    ['steel', 'adaptive-force', 'secondary'],
    ['zinx', 'heal-matrix', 'alternative'],
    ['twinblast', null, 'alternative'],
  ]) {
    const a = fighter(0, 0, hero, { augment, items: ['ashbringer'] })
    const b = enemy()
    const cd = spell(a, slot).cooldown
    fire(a, b, slot, 0)
    basic(a, b, 0.5, () => 1, [b])
    close(a.cd[slot], 0)
    // TwinBlast follows his cast with a burst at 60% on-hit effectiveness.
    close(a.itemRefunds[slot], (cd - 0.5) * 0.08 * (hero === 'twinblast' ? 0.6 : 1))
    fire(a, b, slot, 1)
    close(a.cd[slot], cd - a.itemRefunds[slot])
    a.haltedUntil = 1.625
    trackControl(a, 1.5, 0.125)
    close(a.cd[slot], cd - a.itemRefunds[slot] + 0.125)
    if (hero === 'twinblast') close(a.restock, a.cd[slot])
  }
})

test('Riktor pauses both stances exactly once, while an active Shredder channel is not on cooldown', () => {
  for (const [hero, field] of [
    ['eden', 'edenRest'],
    ['wukong', 'wukongReserve'],
  ]) {
    const a = fighter(0, 0, hero)
    a.cd = { primary: 6, secondary: 0, ultimate: 14 }
    a[field] = { primary: 3, secondary: 1 }
    a.haltedUntil = 1.0625
    trackControl(a, 1, 0.125)
    assert.deepEqual(a.cd, { primary: 6.0625, secondary: 0, ultimate: 14.0625 })
    assert.deepEqual(a[field], { primary: 3.0625, secondary: 1 })
  }
  const a = fighter(0, 0, 'argus', { items: ['ashbringer'] })
  const b = enemy()
  a.shredder = {}
  a.cd = { alternative: 10 }
  a.haltedUntil = 1.125
  trackControl(a, 1, 0.125)
  basic(a, b, 1.5, () => 1, [b])
  close(a.cd.alternative, 10)
  assert.equal(a.itemRefunds, undefined)
})

test('Circuit Reset reaches a recharging skill behind a spare charge without shortening its recast lockout', () => {
  const a = fighter(0, 0, 'shinbi')
  const m = fighter(1, 0, 'muriel', { augment: 'circuit-reset' })
  const b = enemy()
  m.aidFocus = 0
  fire(a, b, 'alternative', 0)
  a.cd.ultimate = 20
  fire(m, b, 'secondary', 0.25, [m, a])
  close(a.cd.ultimate, 18.5)
  close(a.cd.alternative, 0.75)
  fire(a, b, 'alternative', 1)
  close(a.cd.alternative, spell(a, 'alternative').cooldown - 1.5)
  assert.equal(a.itemRefunds, undefined)
})

test('Grenadier has no grenade timer to refund after Rocket Dash restores a full rack', () => {
  const a = fighter(0, 0, 'twinblast', { augment: 'grenadier', items: ['ashbringer'] })
  const b = enemy()
  fire(a, b, 'alternative', 0)
  fire(a, b, 'secondary', 0.5)
  close(a.grenades, 3)
  basic(a, b, 1, () => 1, [b])
  assert.equal(a.itemRefunds.alternative, undefined)
  fire(a, b, 'alternative', 1.25)
  close(a.restock, 1.25 + spell(a, 'alternative').cooldown)
})
