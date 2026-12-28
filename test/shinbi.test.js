import { strict as assert } from 'node:assert'
import test from 'node:test'
import { skirmish } from '../fight.js'
import { fightSettings } from '../match.js'
import { advance, close, fighter, fire } from '../qa/fight-fixture.js'

test('Shinbi pokes with Line Tempo beyond melee range without landing Kiba', () => {
  const side = { aim: 100, blink: 'off' }
  const settings = fightSettings({ seconds: 5, sides: [side, side] })
  const profiles = [fighter(0, 0, 'shinbi', { level: 1, ranks: { primary: 1 } })]
  profiles[5] = fighter(5, 0, 'grux')
  profiles[5].spells = []
  for (const hero of profiles.filter(Boolean)) hero.stats.movementSpeed = 0
  // Seed 2 puts the stationary fighters 1,160 units apart.
  const result = skirmish(profiles, settings, 2, { seats: [0, 5], plans: {} })
  assert.equal(profiles[0].range, 300)
  assert.ok(profiles[0].melee)
  assert.equal(result.fighters[0].openingCasts[0]?.slot, 'primary')
  assert.ok(result.ours.damage > 0)
  assert.equal(result.ours.shots, 0)
})

test('the wolf pierces once per hero up to 1,650, with arrival time, width and Track per hit', () => {
  const a = fighter(0, 0, 'shinbi')
  const enemies = [475, 1650, 1651, 800, 900].map((x, i) => fighter(i + 5, x, 'murdock'))
  const [near, edge, beyond, inside, outside] = enemies
  inside.y = 95
  outside.y = 96
  fire(a, edge, 'primary', 0, [a], enemies)
  close(near.hp, near.max)
  advance(a, 0, 0.125)
  close(near.max - near.hp, 260)
  close(edge.hp, edge.max)
  a.x = -500
  advance(a, 0.125, 0.5)
  for (const hero of [near, edge, inside]) close(hero.max - hero.hp, 260)
  for (const hero of [beyond, outside]) close(hero.hp, hero.max)
  assert.equal(a.track, 3)
})

test('a moving hero can cross the wolf between ticks while the original target dodges', () => {
  const a = fighter(0, 0, 'shinbi'),
    b = fighter(5, 1200, 'steel'),
    c = fighter(6, 490, 'steel')
  fire(a, b, 'primary', 0, [a], [b, c])
  advance(a, 0, 0.125)
  c.x = 440
  b.y = 450
  advance(a, 0.125, 0.5)
  close(b.hp, b.max)
  close(c.max - c.hp, 260)
  assert.equal(a.track, 1)
})

test('the endpoint works off axis and the wolf stops before the last tick ends', () => {
  const a = fighter(0, 0, 'shinbi')
  const at = (i, d) =>
    Object.assign(fighter(i, d * Math.cos(Math.PI / 20), 'steel'), { y: d * Math.sin(Math.PI / 20) })
  const b = at(5, 1650),
    c = at(6, 1690)
  fire(a, b, 'primary', 0, [a], [b, c])
  advance(a, 0, 0.375)
  c.x = 1630 * Math.cos(Math.PI / 20)
  c.y = 1630 * Math.sin(Math.PI / 20)
  advance(a, 0.375, 0.5)
  close(b.max - b.hp, 260)
  close(c.hp, c.max)
})

test('Force Shield blocks only the rest of the wolf’s path', () => {
  const a = fighter(0, 0, 'shinbi'),
    b = fighter(5, 800, 'steel'),
    c = fighter(6, 120, 'murdock')
  b.forceWall = { x: 250, y: 0, dir: { x: 1, y: 0 }, until: 4, halfWidth: 400 }
  fire(a, b, 'primary', 0, [a], [b, c])
  advance(a, 0, 0.5)
  close(c.max - c.hp, 260)
  close(b.hp, b.max)
  assert.equal(a.track, 1)
})

test('the first wolf contact consumes Combustion regardless of scoreboard order', () => {
  const a = fighter(0, 0, 'shinbi', { items: ['combustion'] }),
    b = fighter(5, 450, 'murdock'),
    c = fighter(6, 50, 'murdock')
  fire(a, b, 'primary', 0, [a], [b, c])
  advance(a, 0, 0.5)
  assert.ok(c.hp < b.hp)
})
