import assert from 'node:assert/strict'
import test from 'node:test'
import { trackControl } from '../cc.js'
import { towerHit } from '../combat-effects.js'
import { skirmish } from '../fight.js'
import { cancelCasts } from '../hero-timing.js'
import { fightSettings } from '../match.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'
import { riktorReady, riplashReady } from '../riktor.js'

const riktor = (options = {}) => fighter(0, 0, 'riktor', options)
const target = (x, index = 5) => fighter(index, x, 'murdock')

test('Only a learned, affordable and ready hook can reach a jumping or hovering enemy', () => {
  const a = riktor()
  const b = target(1925)
  const hook = spell(a, 'alternative')
  assert.ok(riplashReady(a, 0))
  assert.ok(riktorReady(a, hook, b, 0, 1925, [a]))
  assert.ok(!riktorReady(a, hook, b, 0, 1926, [a]))
  for (const jump of ['airborne', 'hoverUntil']) {
    b[jump] = 1
    for (const s of a.spells) assert.equal(riktorReady(a, s, b, 0, 100, [a]), s === hook)
    b[jump] = 0
  }
  a.cd.alternative = 1
  assert.ok(!riplashReady(a, 0))
  a.mana = hook.cost - 1
  assert.ok(!riplashReady(a, 1))
  a.mana = hook.cost
  a.spells = []
  assert.ok(!riplashReady(a, 1))
})

test('Riplash catches the nearest airborne hero in its 65-unit radius and pulls to Riktor’s current position', () => {
  const a = riktor()
  const b = target(1800)
  const first = target(876, 6)
  first.airborne = 1
  first.y = 65
  const outside = target(200, 7)
  outside.y = 66
  const behind = target(-100, 8)
  fire(a, b, 'alternative', 0, [a], [b, outside, first, behind])
  advance(a, 0, 0.25)
  close(a.damage, 0)
  a.x = 50
  a.y = -100
  advance(a, 0.25, 0.375)
  close(first.x, 50)
  close(first.y, -100)
  close(first.airborne, 0.375)
  close(first.max - first.hp, 170 + 0.1 * first.max)
  advance(a, 0.375, 0.75)
  for (const x of [b, outside, behind]) close(x.hp, x.max)
})

test('Riplash reaches 1,925 after travel, with no pull for a miss, sidestep or target beyond range', () => {
  for (const outcome of ['hit', 'miss', 'sidestep', 'far']) {
    const a = riktor()
    const b = target(outcome === 'far' ? 1926 : 1925)
    b.hoverUntil = 2
    fire(a, b, 'alternative', 0, [a], [b], () => (outcome === 'miss' ? 1 : 0))
    advance(a, 0, 0.5)
    close(a.damage, 0)
    if (outcome === 'sidestep') b.y = 200
    advance(a, 0.5, 0.625)
    assert.equal(b.x === 0, outcome === 'hit')
    assert.equal(b.hoverUntil <= 0.625, outcome === 'hit')
    assert.equal(a.damage > 0, outcome === 'hit')
  }
})

test('A spell ward stops the hook, CC immunity resists displacement, and a normal shield absorbs only damage', () => {
  for (const guard of ['ward', 'immune', 'shield', 'reprisal']) {
    const a = riktor()
    const b = target(1200)
    const x = fighter(6, 300, 'grim-exe')
    x.airborne = 1
    if (guard === 'ward') fire(x, a, 'alternative', 0)
    if (guard === 'immune') x.immuneUntil = 1
    if (guard === 'shield') x.shields.push({ amount: 1000, until: 1 })
    if (guard === 'reprisal') {
      x.reprisal = { amount: 100, until: 1 }
      x.shields.push(x.reprisal)
    }
    fire(a, b, 'alternative', 0, [a], [b, x])
    advance(a, 0, 0.75)
    assert.equal(x.hp < x.max, guard === 'immune' || guard === 'reprisal')
    assert.equal(x.x === 0, guard === 'shield')
    assert.equal(x.airborne === 1, guard !== 'shield')
    close(b.hp, b.max)
    close(b.x, 1200)
  }
})

test('Steel’s Force Shield can intercept a flying hook but cannot undo contact in front of it', () => {
  for (const wall of [550, 750]) {
    const a = riktor()
    const b = target(1200)
    const steel = fighter(6, 650, 'steel')
    fire(a, b, 'alternative', 0, [a], [b, steel])
    advance(a, 0, 0.125)
    steel.forceWall = { x: wall, y: 0, dir: { x: 1, y: 0 }, halfWidth: 250, until: 1 }
    advance(a, 0.125, 0.625)
    assert.equal(steel.x === 0, wall > 650)
    assert.equal(steel.interactions.has('Force Shield · projectile blocked'), wall < 650)
    close(b.hp, b.max)
  }
})

test('Warden’s Leash refunds only on an actual rescue, including beyond the old 1,500-unit reach', () => {
  for (const intercepted of [false, true]) {
    const a = riktor({ augment: 'wardens-leash' })
    const ally = target(1800, 1)
    const b = target(intercepted ? 1000 : 2000)
    const hook = spell(a, 'alternative')
    const mana = a.mana
    a.aidFocus = ally.index
    assert.ok(riktorReady(a, hook, b, 0, b.x, [a, ally]))
    fire(a, b, 'alternative', 0, [a, ally])
    close(a.mana, mana - hook.cost)
    close(a.cd.alternative, hook.cooldown)
    advance(a, 0, 0.625)
    close(ally.x, intercepted ? 1800 : 0)
    close(b.x, intercepted ? 0 : 2000)
    close(a.mana, mana - hook.cost * (intercepted ? 1 : 0.4))
    close(a.cd.alternative, hook.cooldown * (intercepted ? 1 : 0.4))
    assert.equal(a.given?.[ally.index]?.rescue ?? 0, intercepted ? 0 : 1)
  }
})

test('Shock Therapy breaks shields before silence and damage on enemies caught by the forward swing', () => {
  const a = riktor()
  const b = target(200)
  const second = target(400, 6)
  const behind = target(-100, 7)
  const warded = fighter(8, 200, 'grim-exe')
  fire(warded, a, 'alternative', 0)
  for (const x of [b, second, behind, warded]) {
    x.reprisal = { amount: 500, until: 1 }
    x.shields.push(x.reprisal)
  }
  second.stats.tenacity = 100
  fire(a, b, 'primary', 0, [a], [b, second, behind, warded])
  for (const x of [b, second]) {
    close(x.max - x.hp, 220)
    close(x.silenceUntil, x === b ? 1 : 0.5)
    close(x.haltedUntil, x.silenceUntil)
    close(x.reprisal.amount, 0)
    assert.equal(x.shields.length, 0)
  }
  for (const x of [behind, warded]) {
    close(x.hp, x.max)
    close(x.silenceUntil, 0)
    close(x.reprisal.amount, 500)
  }
})

test('Interrupting Skewer releases suppression and cooldown pause while preserving unrelated control', () => {
  for (const interrupt of ['silence', 'death', 'tower', 'hook']) {
    const a = riktor()
    const b = target(200)
    const other = target(300, 6)
    b.cd.primary = 3
    other.ccUntil = 0.75
    fire(a, b, 'ultimate', 0, [a], [b, other])
    close(a.channelUntil, 1.3)
    close(b.haltedUntil, 1.3)
    close(other.ccUntil, 1.3)
    trackControl(b, 0, 0.125)
    if (interrupt === 'silence') {
      a.silenceUntil = 1
      advance(a, 0, 0.125)
    } else if (interrupt === 'tower') towerHit(a, 1e6, 0.125)
    else if (interrupt === 'death') cancelCasts(a, 0.125)
    else {
      const enemy = fighter(7, 400, 'riktor')
      fire(enemy, a, 'alternative', 0)
      advance(enemy, 0, 0.125)
    }
    assert.ok(a.channelUntil <= 0.125)
    assert.ok(b.ccUntil <= 0.125)
    assert.ok(b.haltedUntil <= 0.125)
    close(other.ccUntil, 0.75)
    trackControl(b, 0.125, 0.125)
    close(b.cd.primary, 3.125)
    advance(a, 0.125, 1.5)
    close(a.damage, 580)
  }
})

test('Auto Blink waits for a ranged hook to catch an airborne enemy before following up in melee', () => {
  const a = riktor()
  const b = target(0)
  a.stats.movementSpeed = b.stats.movementSpeed = 0
  b.spells = []
  b.airborne = 5
  const profiles = [a]
  profiles[5] = b
  const side = { aim: 100, blink: 'auto' }
  const settings = { ...fightSettings({ sides: [side, side] }), seconds: 1.5 }
  const run = () => skirmish(profiles, settings, 11, { seats: [0, 5], plans: {} })
  const duel = run()
  close(duel.ours.blinks, 0)
  assert.deepEqual(
    duel.fighters[0].openingCasts.slice(0, 2).map((x) => x.slot),
    ['alternative', 'primary'],
  )
  assert.deepEqual(run(), duel)
})
