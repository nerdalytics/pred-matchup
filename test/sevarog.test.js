import assert from 'node:assert/strict'
import test from 'node:test'
import { basic, towerHit } from '../combat-effects.js'
import { skirmish } from '../fight.js'
import { fightSettings } from '../match-rules.js'
import { advance, close, fighter, fire } from '../qa/fight-fixture.js'

const enemy = (x, y = 0, index = 5) => ({ ...fighter(index, x, 'murdock'), y })
const sev = (souls = 0, augment = '') => fighter(0, 0, 'sevarog', { conditions: { souls }, augment })

test('Auto uses a ready Phantom Rush before Blink and keeps new Souls local to each fight', () => {
  const a = sev(39, 'unholy-pursuit'),
    b = enemy(0)
  a.stats.movementSpeed = b.stats.movementSpeed = 0
  b.spells = []
  const settings = { ...fightSettings({ sides: [{ aim: 100 }, { blink: 'off' }] }), seconds: 0.625 }
  const run = () => skirmish([a, null, null, null, null, b], settings, 3, { seats: [0, 5], plans: {} })
  const fight = run()
  close(fight.ours.blinks, 0)
  assert.equal(fight.fighters[0].openingCasts[0].slot, 'alternative')
  assert.ok(fight.fighters[0].interactions.includes('Reaper of Souls · Soul gained'))
  close(fight.theirs.disabled, 0.375)
  assert.deepEqual(run(), fight)
  assert.equal(a.stats.omnivamp, undefined)
})

test('Phantom Rush crosses a diagonal line, hits once per enemy and fears through the end of the dash', () => {
  const a = sev()
  const b = enemy(300, 400),
    middle = enemy(90, 120, 6),
    end = enemy(540, 720, 7)
  const outside = [enemy(400, 200), enemy(-60, -80), enemy(541, 721)]
  fire(a, b, 'alternative', 0, [a], [b, middle, end, ...outside])
  close(a.x, 540)
  close(a.y, 720)
  for (const x of [b, middle, end]) {
    close(x.max - x.hp, 120)
    close(x.ccUntil, 1.2)
  }
  for (const x of outside) {
    close(x.hp, x.max)
    close(x.ccUntil, 0)
  }
})

test('Phantom Rush moves on a miss and spell shields protect only the hero wearing them', () => {
  const a = sev(0, 'unholy-pursuit'),
    b = enemy(0, 400)
  fire(a, b, 'alternative', 0, [a], [b], () => 1)
  close(a.y, 900)
  close(b.hp, b.max)
  const c = fighter(6, 0, 'feng-mao')
  c.y = 650
  c.fengWard = 2
  b.immuneUntil = 2
  fire(a, b, 'alternative', 1, [a], [b, c])
  close(a.y, 0)
  close(c.fengWard, 0)
  close(c.hp, c.max)
  close(c.ccUntil, 0)
  close(b.max - b.hp, 120)
  close(b.ccUntil, 0)
  close(a.max, a.base.health + 2)
})

test('Unholy Pursuit gains one Soul per hero damaged, then resets from Colossal Blow', () => {
  const a = sev(38, 'unholy-pursuit'),
    b = enemy(250),
    c = enemy(700, 0, 6)
  const start = a.max,
    stats = a.stats
  fire(a, b, 'alternative', 0, [a], [b, c])
  close(a.max, start + 44)
  close(a.hp, a.max)
  close(a.stats.omnivamp, 5)
  assert.equal(stats.omnivamp, undefined)
  assert.equal(a.p.conditions.souls, 38)
  assert.ok(a.cd.alternative > 1)
  fire(a, c, 'ultimate', 1)
  close(a.cd.alternative, 1)
  close(c.x, 275)
})

test('Siphon strikes forward and each earned Soul applies the same health tier as a recorded Soul', () => {
  for (const n of [0, 39, 79, 119, 159, 160, 9999]) {
    const a = sev(n),
      b = enemy(250),
      behind = enemy(-200)
    a.souls = 999
    b.hp = 1
    fire(a, b, 'primary', 0, [a], [b, behind])
    close(b.hp, 0)
    close(behind.hp, behind.max)
    close(a.max, sev(Math.min(n + 1, 9999)).max)
    close(a.hp, a.max)
    assert.equal(a.souls, 999)
    assert.equal(a.p.conditions.souls, n)
  }
})

test('Ability kills include Grim Harvest and Subjugate chain damage and exclude basics and prevented kills', () => {
  const a = sev(0, 'grim-harvest'),
    start = a.max
  const b = enemy(200)
  b.hp = 200
  fire(a, b, 'primary', 0)
  close(b.hp, 0)
  close(a.max, start + 2)
  const c = enemy(150)
  c.hp = 200
  fire(a, c, 'secondary', 1)
  c.x = 600
  advance(a, 1, 1.125)
  close(c.hp, 0)
  close(a.max, start + 4)
  const d = enemy(100)
  d.hp = 1
  basic(a, d, 2, () => 1, [d])
  close(d.hp, 0)
  close(a.max, start + 4)
  const e = enemy(150),
    zinx = fighter(6, 100, 'zinx')
  e.hp = 1
  fire(zinx, a, 'ultimate', 2.5, [zinx, e])
  fire(a, e, 'ultimate', 3)
  assert.ok(e.revivalAt > 3)
  close(a.max, start + 4)
})

test('Tier two shreds magical armor for allies only while the enemy is in a living Sevarog aura', () => {
  for (const [souls, distance, hp, armor] of [
    [79, 500, 500, 100],
    [80, 500, 500, 85],
    [80, 501, 500, 100],
    [80, 500, 0, 100],
  ]) {
    const a = sev(souls),
      b = enemy(distance),
      ally = sev()
    a.hp = hp
    ally.allies = [a, ally]
    b.stats.magicalArmor = 100
    fire(ally, b, 'secondary', 0, ally.allies)
    close(b.max - b.hp, (120 * 100) / (100 + armor))
    close(b.stats.magicalArmor, 100)
  }
})

test('Tier four reflects actual HP loss to nearby enemies once without bouncing between Sevarogs', () => {
  const a = sev(160),
    b = fighter(5, 300, 'sevarog', { conditions: { souls: 160 } })
  const c = enemy(500, 0, 6),
    far = enemy(501, 0, 7)
  a.foes = [b, c, far]
  b.foes = [a]
  a.shields.push({ amount: 1000, until: 2 })
  fire(b, a, 'secondary', 0)
  close(c.hp, c.max)
  close(a.damage, 0)
  a.shields[0].amount = 20
  fire(b, a, 'secondary', 1)
  close(a.max - a.hp, 100)
  close(c.max - c.hp, 10)
  close(far.max - far.hp, 0)
  close(a.damage, 20)
  close(b.damage, 100)
  close(b.max - b.hp, 10)
  const loss = towerHit(a, 100, 2)
  close(c.max - c.hp, 10 + loss * 0.1)
})
