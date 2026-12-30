import assert from 'node:assert/strict'
import test from 'node:test'
import { applyControl } from '../cc.js'
import { attackInterval, basic } from '../combat-effects.js'
import { skirmish } from '../fight.js'
import { gruxEngageDistance, gruxReady } from '../grux.js'
import { fightSettings } from '../match.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

const grux = (options = {}) => fighter(0, 0, 'grux', options)
function target(x, y = 0, index = 5, hero = 'murdock') {
  const b = fighter(index, x, hero)
  b.y = y
  b.stats.physicalArmor = 0
  return b
}

test('Grux waits for reach and reserves Blink for gaps his ready and affordable skills cannot close', () => {
  const a = grux()
  const b = target(1800)
  for (const [slot, reach] of [
    ['primary', 1800],
    ['secondary', 1350],
    ['alternative', 450],
    ['ultimate', 550],
  ]) {
    assert.ok(gruxReady(a, spell(a, slot), b, 1, reach))
    assert.ok(!gruxReady(a, spell(a, slot), b, 1, reach + 1))
  }
  assert.ok(!gruxReady(a, spell(a, 'alternative'), b, 0, 300))
  close(gruxEngageDistance(a, 0), 1800)
  a.cd.primary = 5
  close(gruxEngageDistance(a, 0), 1350)
  a.mana = 0
  close(gruxEngageDistance(a, 0), a.range)
})

test('Smash charges to the aimed distance and pulls and stuns every enemy still in the path', () => {
  for (const [distance, release] of [
    [300, 0.375],
    [1200, 0.75],
    [1800, 1.25],
  ]) {
    const a = grux({ items: ['claymore'] })
    close(a.stats.physicalPower - a.base.physicalPower, 20)
    const b = target(distance)
    const near = target(250, -145, 6)
    const behind = target(-10, 0, 7)
    const far = target(Math.max(600, distance) + 1, 0, 8)
    const dodge = target(200, 0, 9)
    fire(a, b, 'primary', 0, [a], [b, near, behind, far, dodge])
    advance(a, 0, release - 0.125)
    close(a.damage, 0)
    dodge.y = 160
    advance(a, release - 0.125, release)
    for (const x of [b, near]) {
      close(x.max - x.hp, 160 + 20)
      close(x.x, 0)
      close(x.y, 0)
      close(x.ccUntil, release + 1)
    }
    for (const x of [behind, far, dodge]) {
      close(x.hp, x.max)
      close(x.ccUntil, 0)
    }
  }
})

test('Stampede moves 1,350 units, drags multiple heroes and hits each exactly once along the charge', () => {
  const a = grux({ items: ['claymore'] })
  const b = target(0, 1350)
  const near = target(-100, 450, 6)
  const middle = target(0, 700, 7)
  const side = target(151, 800, 8)
  const behind = target(0, -50, 9)
  fire(a, b, 'secondary', 0, [a], [b, near, middle, side, behind])
  advance(a, 0, 0.125)
  close(a.y, 0)
  close(a.damage, 0)
  advance(a, 0.125, 0.25)
  close(a.y, 450)
  close(middle.y, 700)
  advance(a, 0.25, 0.375)
  close(near.y, 900)
  close(middle.y, 900)
  advance(a, 0.375, 0.5)
  close(a.y, 1350)
  close(near.x, -100)
  for (const [x, time] of [
    [near, 0.25],
    [middle, 0.375],
    [b, 0.5],
  ]) {
    close(x.y, 1350)
    close(x.max - x.hp, 265 + 1.2 * 20)
    close(x.slow, 0.45)
    close(x.slowUntil, time + 1.5)
    close(x.ccUntil, 0)
  }
  close(side.hp, side.max)
  close(behind.hp, behind.max)
})

test('Stampede buffers CC through its windup and dash while Smash remains interruptible', () => {
  for (const slot of ['primary', 'secondary']) {
    const a = grux()
    const b = target(300)
    fire(a, b, slot, 0, [a], [b], () => 1)
    advance(a, 0, 1)
    close(a.x, slot === 'secondary' ? 1350 : 0)
    close(a.damage, 0)
    close(b.x, 300)
    const controlled = grux()
    fire(controlled, b, slot, 0)
    applyControl(b, controlled, { stun: 1 }, 0.125)
    advance(controlled, 0, 1)
    close(controlled.ccUntil, 1.125)
    assert.equal(controlled.damage > 0, slot === 'secondary')
    close(controlled.x, slot === 'secondary' ? 1350 : 0)
  }
  const a = grux()
  const b = target(250)
  const other = target(850, 0, 6)
  fire(a, b, 'secondary', 0, [a], [b, other])
  advance(a, 0, 0.25)
  a.rootUntil = 1
  advance(a, 0.25, 0.5)
  close(a.x, 1350)
  close(b.x, 1350)
  assert.ok(other.hp < other.max)
  close(a.rootUntil, 1)
})

test('Wards stop only their own hit, CC immunity blocks displacement, and Obliterator still takes control', () => {
  for (const slot of ['primary', 'secondary']) {
    const a = grux()
    const ward = target(200, 0, 5, 'grim-exe')
    const immune = target(250, 0, 6)
    const channeling = target(300, 0, 7, 'argus')
    const open = target(350, 0, 8)
    const protectedHero = target(400, 0, 9)
    protectedHero.reprisal = { amount: 300, until: 1 }
    protectedHero.shields.push(protectedHero.reprisal)
    fire(ward, a, 'alternative', 0)
    fire(channeling, a, 'ultimate', 0)
    immune.immuneUntil = 1
    fire(a, ward, slot, 0, [a], [ward, immune, channeling, open, protectedHero])
    advance(a, 0, 0.5)
    close(ward.x, 200)
    close(ward.hp, ward.max)
    assert.equal(ward.energyShield, null)
    close(immune.x, 250)
    close(immune.ccUntil, 0)
    assert.equal(immune.slowUntil, undefined)
    close(channeling.x, 300)
    close(protectedHero.x, 400)
    close(protectedHero.ccUntil, 0)
    assert.equal(protectedHero.slowUntil, undefined)
    close(protectedHero.reprisal.amount, slot === 'primary' ? 140 : 35)
    close(open.x, slot === 'primary' ? 0 : 1350)
    for (const x of [immune, channeling, open]) close(x.max - x.hp, slot === 'primary' ? 160 : 265)
    if (slot === 'primary') close(channeling.ccUntil, 1.375)
    else close(channeling.slow, 0.45)
  }
})

test('Double Pain cleaves in front, heals once per hero and applies two on-hits without extra basic damage', () => {
  const a = grux()
  const b = target(200)
  const side = target(50, 250, 6)
  const behind = target(-200, 0, 7)
  const far = target(451, 0, 8)
  a.max = 2000
  a.hp = 1000
  fire(a, b, 'alternative', 0, [a], [b, side, behind, far])
  close(a.healing, 180 + 40 + 0.14 * 820)
  for (const x of [b, side]) {
    close(x.max - x.hp, 1.65 * a.stats.physicalPower)
    assert.equal(x.burns.length, 2)
  }
  for (const x of [behind, far]) {
    close(x.hp, x.max)
    assert.equal(x.burns.length, 0)
  }
})

test('Both Double Pain contacts steal power during Warlord and only live full bleeds extend it', () => {
  for (const expired of [false, true]) {
    const a = grux()
    const b = target(150)
    for (let i = 0; i < 5; i++) basic(a, b, i / 2, () => 1, [b])
    const time = expired ? 8 : 3
    fire(a, b, 'ultimate', time)
    fire(a, b, 'alternative', time + 1)
    close(a.heroPower, 10)
    close(b.heroPower, -10)
    close(a.hasteUntil, time + (expired ? 12 : 13))
    advance(a, time + 1, time + 5)
    advance(b, time + 1, time + 5)
    close(a.heroPower, 0)
    close(b.heroPower, 0)
  }
})

test('Red Mist multiplies total attack speed including Warlord, counting each nearby bleeding hero once', () => {
  for (const count of [0, 2]) {
    const a = grux({ augment: 'red-mist', conditions: { 'augment-grux-red-mist': count } })
    const b = target(100)
    const c = target(200, 0, 6)
    a.foes = [b, c]
    fire(a, b, 'alternative', 0, [a], a.foes)
    fire(a, b, 'ultimate', 1)
    const speed = grux().stats.attackSpeed + 90
    const interval = (n) => (100 * a.stats.basicAttackTime) / (speed * (1 + n * 0.1))
    close(attackInterval(a, 1), interval(2))
    c.x = 1801
    close(attackInterval(a, 2), interval(count || 1))
    close(attackInterval(a, 5), interval(count))
  }
})

test('A ranged opening uses Smash before Blink and replays without carrying a pull into the next fight', () => {
  const a = grux()
  const b = target(0)
  // Seed 11 places the two stationary fighters about 1,158 units apart.
  a.stats.movementSpeed = b.stats.movementSpeed = 0
  b.spells = []
  const profiles = [a]
  profiles[5] = b
  const side = { aim: 100, blink: 'auto' }
  const settings = { ...fightSettings({ sides: [side, side] }), seconds: 2 }
  const run = () => skirmish(profiles, settings, 11, { seats: [0, 5], plans: {} })
  const duel = run()
  close(duel.ours.blinks, 0)
  close(duel.theirs.disabled, 1)
  assert.deepEqual(
    duel.fighters[0].openingCasts.map((x) => x.slot),
    ['primary', 'alternative', 'secondary'],
  )
  assert.deepEqual(run(), duel)
})
