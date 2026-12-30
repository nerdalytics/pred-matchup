import { strict as assert } from 'node:assert'
import test from 'node:test'
import { basicHit } from '../fight-profile.js'
import { skirmish } from '../fight.js'
import { cancelCasts } from '../hero-timing.js'
import { fightSettings } from '../match-rules.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'
import { pounceReach } from '../rampage.js'

const rampage = (options) => fighter(0, 0, 'rampage', options)
function target(i, x, y = 0) {
  const b = fighter(i, x, 'murdock')
  b.stats.physicalArmor = 0
  b.y = y
  return b
}

test('Auto carries a boulder into a group and follows Pounce with Rumble', () => {
  const a = rampage(),
    b = target(5, 0),
    c = fighter(6, 0, 'kira')
  b.spells = c.spells = []
  const settings = { ...fightSettings({ sides: [{ aim: 100, blink: 'off' }, { blink: 'off' }] }), seconds: 2 }
  const group = { seats: [0, 5, 6], plans: {} }
  const {
    fighters: [lead],
  } = skirmish([a, null, null, null, null, b, c], settings, 10, group)
  assert.ok(lead.interactions.includes('Boulder Throw · carrying for Pounce'))
  assert.deepEqual(
    lead.openingCasts.map((x) => x.slot),
    ['primary', 'alternative', 'secondary'],
  )
})

test('Pounce follows a diagonal, hits only the landing area and launches away from its center', () => {
  const a = rampage()
  const b = target(5, 800, 600)
  const edge = target(6, 1040, 540)
  const outside = target(7, 1041, 540)
  const passed = target(8, 320, 240)
  fire(a, b, 'alternative', 0, [a], [b, edge, outside, passed])
  close(a.x, 720)
  close(a.y, 540)
  close(b.max - b.hp, 200)
  close(b.x, 920)
  close(b.y, 690)
  close(edge.max - edge.hp, 200)
  close(edge.x, 1190)
  close(outside.hp, outside.max)
  close(passed.hp, passed.max)
})

test('Pounce still travels on a miss and only launches damaged, displaceable heroes', () => {
  const b = target(5, 700)
  const missed = rampage()
  fire(missed, b, 'alternative', 0, [missed], [b], () => 1)
  close(missed.x, 700)
  close(b.hp, b.max)
  close(b.x, 700)
  const a = rampage()
  const warded = fighter(6, 740, 'feng-mao')
  const immune = target(7, 750)
  const shielded = target(8, 760)
  immune.immuneUntil = 2
  shielded.shields.push({ amount: 300, until: 2 })
  fire(warded, a, 'primary', 0)
  fire(a, b, 'alternative', 1, [a], [b, warded, immune, shielded])
  close(b.x, 850)
  close(warded.hp, warded.max)
  close(warded.x, 740)
  close(warded.fengWard, 0)
  close(immune.max - immune.hp, 200)
  close(immune.x, 750)
  close(shielded.hp, shielded.max)
  close(shielded.x, 760)
})

test('Behemoth extends Pounce by 65% and increases its radius and bonus-health damage', () => {
  const a = rampage()
  const b = target(5, 1485)
  const edge = target(6, 1485, 375)
  const outside = target(7, 1485, 376)
  fire(a, b, 'ultimate', 0)
  fire(a, b, 'alternative', 1, [a], [b, edge, outside])
  close(a.x, 1485)
  close(b.max - b.hp, 200 + 0.05 * 700)
  close(edge.max - edge.hp, 235)
  close(outside.hp, outside.max)
  close(pounceReach(a, 10), 900)
})

test('Rumble power tracks current maximum health and only applies when learned', () => {
  const fresh = rampage({ level: 1, ranks: { primary: 1 } })
  const b = target(5, 100)
  close(basicHit(fresh, b), 65)
  const a = rampage()
  const base = a.max
  close(basicHit(a, b), 114.3 + 0.65 * 0.025 * base)
  fire(a, b, 'ultimate', 0)
  close(a.heroPower, 0.025 * (base + 700))
  advance(a, 0, 1)
  close(a.heroPower, 0.025 * (base + 700))
  cancelCasts(a, 1)
  advance(a, 1, 10)
  close(a.max, base)
  close(a.heroPower, 0.025 * base)
  const preset = rampage({ conditions: { behemoth: 1 } })
  fire(preset, b, 'ultimate', 0)
  close(preset.max, base + 700)
  advance(preset, 0, 10)
  close(preset.max, base + 700)
  close(pounceReach(preset, 10), 1485)
})

test('Rumble rechecks its area and refreshes the health-scaled slow on the second pulse', () => {
  const a = rampage({ conditions: { extraHealth: 1000 } })
  const b = target(5, 100)
  const leaving = target(6, 500)
  const entering = target(7, 501)
  const half = (150 + 0.5 * 0.025 * a.max) / 2
  fire(a, b, 'secondary', 0, [a], [b, leaving, entering])
  close(b.hp, b.max)
  advance(a, 0, 0.25)
  close(b.max - b.hp, half)
  close(leaving.max - leaving.hp, half)
  close(entering.hp, entering.max)
  leaving.x = 550
  entering.x = 200
  advance(a, 0.25, 0.5)
  close(b.max - b.hp, 2 * half)
  close(leaving.max - leaving.hp, half)
  close(entering.max - entering.hp, half)
  close(b.slow, 0.44)
  close(b.slowUntil, 2)
  close(leaving.slowUntil, 1.75)
  close(entering.slowUntil, 2)
  close(a.cd.secondary, 5)
})

test('The Rumbling refunds only on HP damage and the slow cannot reverse movement', () => {
  const a = rampage({ augment: 'the-rumbling' })
  const warded = fighter(5, 200, 'feng-mao')
  const shielded = target(6, 150)
  const b = target(7, 100)
  fire(warded, a, 'primary', 0)
  shielded.shields.push({ amount: 500, until: 1 })
  let rolls = 0
  fire(a, b, 'secondary', 0, [a], [b, warded, shielded], () => (rolls++ === 0 ? 1 : 0))
  advance(a, 0, 0.25)
  close(a.cd.secondary, 5)
  assert.ok(!b.slowUntil)
  b.buff.slowImmune = true
  advance(a, 0.25, 0.5)
  close(a.cd.secondary, 0.5)
  close(b.max - b.hp, ((150 + 0.5 * 0.025 * a.max) * 0.65) / 2)
  assert.ok(!b.slowUntil)
  close(warded.hp, warded.max)
  assert.ok(!warded.slowUntil)
  close(shielded.hp, shielded.max)
  const tank = rampage()
  tank.max += 20000
  const victim = target(8, 100)
  fire(tank, victim, 'secondary', 0)
  advance(tank, 0, 0.25)
  close(victim.slow, 1)
  assert.ok(!victim.rootUntil)
})

test('a thrown Boulder stops at the first hero and Rock & Awe uses the intercepted distance', () => {
  const a = rampage({ augment: 'rock-awe' })
  const b = target(5, 2500)
  const near = target(6, 1000)
  const wide = target(7, 500, 300)
  const wall = fighter(8, 1500, 'steel')
  wall.forceWall = { x: 1500, y: 0, dir: { x: 1, y: 0 }, halfWidth: 400, until: 3 }
  fire(a, b, 'primary', 0, [a], [b, wall, wide, near])
  close(near.max - near.hp, (240 + 0.6 * 0.025 * a.max) * 1.25)
  close(near.ccUntil, 1.55)
  for (const x of [b, wide, wall]) close(x.hp, x.max)
  const miss = rampage()
  fire(miss, b, 'primary', 0, [miss], [b], () => 1)
  close(b.ccUntil, 0)
  close(b.hp, b.max)
})

test('carried Boulder shatters across the Pounce impact once, without an extra cast or mana cost', () => {
  const a = rampage({ augment: 'rock-awe' })
  const b = target(5, 700)
  const other = target(6, 800)
  const mana = a.mana
  fire(a, b, 'primary', 0, [a], [b, other])
  advance(a, 0, 0.75)
  close(b.hp, b.max)
  fire(a, b, 'alternative', 0.75, [a], [b, other])
  advance(a, 0.75, 5)
  for (const x of [b, other]) {
    close(x.max - x.hp, 200 + 240 + 0.6 * 0.025 * a.max)
    close(x.ccUntil, 0.75 + 1.55)
  }
  close(a.mana, mana - 160)
  close(a.casts, 2)
  close(a.cd.primary, spell(a, 'primary').cooldown)
})

test('Behemoth throws immediately, while interrupted Pounce plans release or lose the held Boulder', () => {
  for (const mode of ['enraged', 'blocked', 'expired', 'revived']) {
    const a = rampage()
    const b = target(5, 700)
    const other = target(6, 800)
    if (mode === 'enraged') fire(a, b, 'ultimate', 0)
    fire(a, b, 'primary', 1, [a], [b, other])
    if (mode === 'enraged') close(b.ccUntil, 2.55)
    else {
      close(b.hp, b.max)
      if (mode === 'revived') cancelCasts(a, 1.25)
      a.ccUntil = mode === 'blocked' ? 2 : 7
      advance(a, 1, 7)
      assert.ok(!a.boulder)
      if (mode === 'blocked') close(b.ccUntil, 3.55)
      else close(b.hp, b.max)
    }
    close(other.hp, other.max)
  }
})
