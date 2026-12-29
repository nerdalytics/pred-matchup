import { strict as assert } from 'node:assert'
import test from 'node:test'
import { close, fighter } from '../qa/fight-fixture.js'
import { attackPace, keepDistance, startAttackMovement } from '../combat-movement.js'
import { shiftEden } from '../eden.js'
import { shoot, skirmish } from '../fight.js'
import { supportDamage } from '../hero-support.js'
import { fightSettings } from '../match.js'
import { gap } from '../position.js'

function pair(hero = 'murdock') {
  const b = fighter(5, 400, 'grux')
  b.settings = { jumps: false }
  const a = fighter(0, 0, hero)
  Object.assign(a, { next: 0, attempts: 0, foes: [b], settings: { kite: true } })
  return { a, b }
}

test('both hits and misses briefly slow movement, only actual attacks refresh the penalty', () => {
  const { a, b } = pair()
  close(attackPace(a, 0, 0.125), 1)
  shoot(a, b, 0, () => 0.8, 0, [b])
  assert.equal(a.shots, 0)
  close(attackPace(a, 0.125, 0.125), 0.65)
  shoot(a, b, 0.125, () => 0.8, 1, [b])
  assert.equal(a.attempts, 1)
  close(attackPace(a, 1, 0.125), 0.93)
  close(attackPace(a, 1.125, 0.125), 1)
  a.next = 0.5
  shoot(a, b, 0.5, () => 0.8, 1, [b])
  assert.equal(a.shots, 1)
  close(attackPace(a, 0.625, 0.125), 0.65)
  close(attackPace(a, 1.25, 0.125), 0.65)
  close(attackPace(a, 1.625, 0.125), 1)
  startAttackMovement(b, 0)
  close(attackPace(b, 0.125, 0.125), 0.7)
})

test('Bandit’s Toll reduces each stance’s attack penalty relatively and shifts preserve the current attempt', () => {
  const early = fighter(0, 0, 'eden', { level: 1 })
  close(early.attackMovement.duration, 0.8)
  const a = fighter(0, 0, 'eden', { items: ['bandits-toll'] })
  close(a.attackMovement.duration, 0.4)
  startAttackMovement(a, 0)
  shiftEden(a)
  assert.ok(a.melee)
  close(attackPace(a, 0.125, 0.125), 0.72)
  close(attackPace(a, 0.625, 0.125), 1)
  startAttackMovement(a, 1)
  close(attackPace(a, 1.125, 0.125), 0.85)
})

test('Revenant’s final round on hit and Zinx’s Triage clear the current movement penalty', () => {
  const { a, b } = pair('revenant')
  a.attempts = 3
  shoot(a, b, 0, () => 0.8, 1, [b])
  close(attackPace(a, 0.125, 0.125), 1.1)
  close(attackPace(a, 2.125, 0.125), 1)
  const zinx = fighter(0, 0, 'zinx')
  startAttackMovement(zinx, 0)
  for (let i = 0; i < 4; i++) supportDamage(zinx, b, 0, 'magical', 'primary', 10)
  close(attackPace(zinx, 0.125, 0.125), 0.65)
  supportDamage(zinx, b, 0.125, 'magical', 'primary', 10)
  close(attackPace(zinx, 0.25, 0.125), 1)
})

test('a missed final round spends the shot without triggering speed on the next hit', () => {
  const { a, b } = pair('revenant')
  a.attempts = a.shots = 3
  shoot(a, b, 0, () => 0.8, 0, [b])
  close(attackPace(a, 0.125, 0.125), 0.65)
  const next = a.next
  shoot(a, b, next, () => 0.8, 1, [b])
  assert.equal(a.shots, 4)
  assert.equal(a.attempts, 5)
  close(attackPace(a, next + 0.125, 0.125), 0.65)
  assert.equal(a.combatCritHits ?? 0, 0)
})

test('ranged retreat uses the available pace, stops inside range and respects team settings', () => {
  const { a, b } = pair()
  keepDistance(a, b, 1500, 54, 0)
  close(a.x, -54)
  b.x = a.x + 1340
  keepDistance(a, b, 1500, 54, 0)
  close(gap(a, b), 1350)
  b.x = 100
  a.settings.kite = false
  keepDistance(a, b, 1500, 54, 0)
  close(a.x, -64)
  b.settings.kite = true
  keepDistance(b, a, 300, 42, 0)
  close(b.x, 100)
})

test('a shorter-ranged shooter holds position instead of helping the opponent leave range', () => {
  const { a } = pair('lt-belica')
  const target = fighter(5, 600, 'murdock')
  a.foes = [target]
  keepDistance(a, target, a.range, 50, 0)
  close(a.x, 0)
})

test('a diver can force retreat without breaking focus or leaving firing range', () => {
  const { a, b } = pair()
  const target = fighter(6, 1490, 'murdock')
  a.foes.push(target)
  a.setup = { target, until: 5, reach: 1500 }
  keepDistance(a, target, 1500, 54, 0)
  close(a.x, -10)
  close(gap(a, target), 1500)
  b.hidden = 2
  target.x = 1200
  keepDistance(a, target, 1500, 54, 1)
  close(a.x, -10)
  b.x = a.x
  keepDistance(a, target, 1500, 54, 2)
  close(a.x, -64)
})

function duel(kite, hero = 'grux') {
  const profiles = [fighter(0, 0, 'murdock')]
  profiles[5] = fighter(5, 0, hero, { ranks: { secondary: 1 } })
  profiles[0].spells = []
  if (hero === 'grux') profiles[5].spells = []
  else for (const i of [0, 5]) profiles[i].stats.movementSpeed = 0
  const settings = fightSettings({
    seconds: 5,
    sides: [
      { aim: 100, kite, blink: 'off' },
      { aim: 100, blink: 'off' },
    ],
  })
  return skirmish(profiles, settings, 2, { seats: [0, 5], plans: {} })
}

test('kiting by default delays a faster melee opponent but still allows contact', () => {
  const moving = duel(undefined)
  const stationary = duel(false)
  assert.ok(moving.ours.shots > 0)
  assert.equal(moving.ours.shots, stationary.ours.shots)
  assert.ok(moving.theirs.shots > 0)
  assert.ok(moving.theirs.shots < stationary.theirs.shots)
})

test('Akeron opens with Web Shot from beyond 900 units even without Blink or walking', () => {
  // The seeded opening places the heroes 1160 units apart.
  const result = duel(true, 'akeron')
  assert.equal(result.fighters[1].openingCasts[0].slot, 'secondary')
})
