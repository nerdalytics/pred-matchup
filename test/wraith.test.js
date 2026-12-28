import assert from 'node:assert/strict'
import test from 'node:test'
import { hitValue } from '../fight-profile.js'
import { skirmish } from '../fight.js'
import { wraithReady } from '../hero-rotations.js'
import { fightSettings } from '../match.js'
import { close, fighter, fire, spell } from '../qa/fight-fixture.js'

const ranks = { primary: 5, alternative: 5, secondary: 5, ultimate: 3 }
const sniper = (options = {}) => fighter(0, 0, 'wraith', { ranks, ...options })
function target(index = 5, x = 500, hero = 'murdock') {
  const b = fighter(index, x, hero, { ranks })
  b.max = b.hp = b.stats.health = 12000
  b.stats.physicalArmor = 0
  b.spells = hero === 'dekker' ? [spell(b, 'primary'), spell(b, 'alternative')] : []
  return b
}

function duel(seconds, a = sniper(), b = target(), seed = 1) {
  const profiles = [a]
  profiles[5] = b
  a.stats.movementSpeed = b.stats.movementSpeed = 0
  const side = { aim: 100, blink: 'off' }
  const fight = fightSettings({ sides: [side, side] })
  // Stop immediately before or after a tick. The public slider uses whole seconds.
  const result = skirmish(profiles, { ...fight, seconds }, seed, { seats: [0, 5], plans: {} })
  return { ...result.ours, events: result.fighters[0].interactions }
}

test('the real rotation weaves ready basics before the refunded snipe without casting utility over it', () => {
  // Seed 1 starts with a basic, then Peekaboo at 0.125 and Knock, Knock! at 0.875.
  const first = duel(1)
  const waiting = duel(2.375)
  const second = duel(2.5)
  assert.deepEqual([first.casts, first.shots], [2, 1])
  assert.ok(first.events.includes('Knock Knock detonated mark'))
  assert.deepEqual([waiting.casts, waiting.shots], [2, 3])
  assert.deepEqual([second.casts, second.shots], [3, 3])
  assert.ok(second.events.includes('Knock Knock · basic attacks between snipes'))
  close(second.damage - waiting.damage, spell(sniper(), 'alternative').rows[0].raw)
  assert.ok(duel(4).events.includes('Surprise · camouflage'))
})

test('intervening basic hits can advance the actual follow-up cooldown with Ashbringer', () => {
  const a = sniper({ items: ['ashbringer'] })
  const passive = duel(2.25, a)
  // Keep the haste, power and attack speed, disabling only the passive.
  a.p.items = []
  const statsOnly = duel(2.25, a)
  assert.equal(passive.shots, statsOnly.shots)
  assert.equal(passive.casts, 3)
  assert.equal(statsOnly.casts, 2)
  assert.equal(duel(2.375, a).casts, 3)
})

test('the manually selected rank sets the cooldown for each snipe', () => {
  const a = sniper({ level: 2, ranks: { primary: 1, alternative: 1 } })
  // The same opening with a rank-one shot takes 11 × 0.25 seconds to cycle.
  assert.equal(duel(3.625, a).casts, 2)
  assert.equal(duel(3.75, a).casts, 3)
})

test('the marked target keeps priority over a closer arrival unless the player ordered a switch', () => {
  function run(order) {
    const profiles = [sniper()]
    profiles[5] = target()
    profiles[6] = target(6)
    profiles[6].p.hp = 10
    for (const i of [0, 5, 6]) profiles[i].stats.movementSpeed = 0
    const side = { aim: 100, blink: 'off' }
    const fight = { ...fightSettings({ sides: [side, side] }), seconds: 2.625 }
    return skirmish(profiles, fight, 2, { seats: [0, 5, 6], plans: { 0: order, 6: { at: 0.5 } } }).fighters[0]
  }
  const auto = run({})
  assert.ok(auto.interactions.includes('Knock Knock detonated mark'))
  assert.equal(auto.targets[6], 0)
  const manual = run({ target: 6 })
  assert.equal(manual.interactions.includes('Knock Knock detonated mark'), false)
  assert.ok(manual.targets[6] > 0)
})

test('a follow-up needs its full mana cost, even after the first shot refunds mana', () => {
  const a = sniper()
  // 60 + (60 - 21) + 60 = 159. The fixture has no mana regeneration.
  a.stats.mana = 158
  assert.equal(duel(3, a).casts, 2)
  a.stats.mana = 159
  assert.equal(duel(3, a).casts, 3)
  a.stats.mana = 60
  const single = duel(1, a)
  assert.equal(single.casts, 1)
  close(single.damage, spell(a, 'alternative').rows[0].raw + a.stats.physicalPower)
})

test('control during the refund window denies basics and can delay the second snipe', () => {
  const b = target(5, 500, 'dekker')
  // Lengthen Stasis Bomb in this fixture to cover the entire refund window.
  const bomb = spell(b, 'alternative')
  bomb.stun = 2
  bomb.control = { ...bomb.control, duration: [2] }
  const stopped = duel(3, sniper(), b, 2)
  assert.ok(stopped.disabled > 1.5)
  assert.deepEqual([stopped.casts, stopped.shots], [2, 1])
  const resumed = duel(3.25, sniper(), b, 2)
  assert.equal(resumed.casts, 3)
  assert.ok(resumed.events.includes('Knock Knock · second snipe'))
})

test('a point target 45 units off the snipe line intercepts it, one at 46 only takes the grenade', () => {
  const a = sniper()
  const back = target(5, 1200)
  const edge = Object.assign(target(6, 500), { y: -45 })
  const outside = Object.assign(target(7, 200), { y: 46 })
  const enemies = [back, outside, edge]
  fire(a, back, 'primary', 0, [a], enemies)
  assert.equal(a.nanites.size, 3)
  const before = outside.hp
  fire(a, back, 'alternative', 0.75, [a], enemies)
  close(outside.hp, before)
  close(back.hp, before)
  assert.ok(edge.hp < before)
})

test('only the first hero in line takes the snipe and spends their own mark', () => {
  const a = sniper({ items: ['alternator'], augment: 'mystic-marksman' })
  const front = target(6, 250)
  const back = target()
  const shoot = (slot, t) => fire(a, back, slot, t, [a], [back, front])
  shoot('primary', 0)
  assert.equal(a.nanites.size, 2)
  const before = front.hp
  close(before, back.hp)
  const direct = hitValue(spell(a, 'alternative').rows[0], a, front)
  a.stats.lifesteal = 20
  a.hp -= 500
  shoot('alternative', 0.75)
  close(back.hp, before)
  close(before - front.hp, direct + hitValue(a.detonation, a, front))
  close(a.healing, direct * 0.2)
  assert.equal(a.nanites.has(front), false)
  assert.equal(a.nanites.get(back), 3.5)
  assert.equal(a.snipe.target, front)
  shoot('alternative', a.cd.alternative)
  close(before - front.hp, 2 * direct + hitValue(a.detonation, a, front))
  assert.equal(a.snipe, null)
  assert.equal(a.shots, 0)
})

test('a missed, blocked or expired mark cannot refund the shot, but an unmarked kill can', () => {
  for (const mode of ['miss', 'block', 'expired', 'kill']) {
    const a = sniper()
    const b = mode === 'block' ? fighter(5, 500, 'grim-exe', { ranks }) : target()
    if (mode === 'kill') b.hp = 1
    else fire(a, b, 'primary', 0)
    if (mode === 'block') fire(b, a, 'alternative', 0.5)
    const before = b.hp
    const mana = a.mana
    const t = mode === 'expired' ? 3.5 : 1
    fire(a, b, 'alternative', t, [a], [b], () => (mode === 'miss' ? 1 : 0))
    const { cost, cooldown, rows } = spell(a, 'alternative')
    close(a.mana, mana - cost * (mode === 'kill' ? 0.65 : 1))
    close(a.cd.alternative, t + cooldown * (mode === 'kill' ? 0.25 : 1))
    close(b.hp, mode === 'kill' ? 0 : mode === 'expired' ? before - rows[0].raw : before)
    assert.equal(a.snipe, null)
  }
})

test('a long-range shot can fire without a grenade or basic attack and without exceeding 2600', () => {
  const a = sniper()
  const b = target(5, 2600)
  const ready = (slot) => wraithReady(a, spell(a, slot), b, 0, b.x)
  assert.equal(ready('primary'), false)
  assert.equal(ready('alternative'), true)
  fire(a, b, 'alternative', 0)
  close(a.damage, spell(a, 'alternative').rows[0].raw)
  b.x++
  assert.equal(ready('alternative'), false)
  assert.equal(a.shots, 0)
})

test('a lone grenade never reserves a snipe and a late cooldown waits for a usable mark', () => {
  const a = sniper({ level: 1, ranks: { primary: 1 } })
  const b = target()
  assert.equal(wraithReady(a, spell(a, 'primary'), b, 0, b.x), true)
  fire(a, b, 'primary', 0)
  assert.equal(a.snipe, undefined)
  const both = sniper()
  both.cd.alternative = 4
  const grenade = spell(both, 'primary')
  assert.equal(wraithReady(both, grenade, b, 0.5, b.x), false)
  assert.equal(wraithReady(both, grenade, b, 0.625, b.x), true)
  both.cd.alternative = 4.01
  assert.equal(wraithReady(both, grenade, b, 0.625, b.x), false)
})
