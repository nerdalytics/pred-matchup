import assert from 'node:assert/strict'
import test from 'node:test'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

test('Final Thread rolls once for the bomb and reads each hero’s health and distance at impact', () => {
  for (const [rank, base, ratio] of [
    [1, 155, 0.55],
    [2, 225, 0.6],
    [3, 295, 0.65],
  ]) {
    const a = fighter(0, 0, 'neon', { ranks: { ultimate: rank }, items: ['codex'] })
    const b = fighter(5, 800, 'grux')
    const nearby = fighter(6, 1400, 'murdock')
    const outside = fighter(7, 1000, 'murdock')
    const full = base + ratio * a.stats.magicalPower
    const row = spell(a, 'ultimate').rows[0]
    close(row.value, full)
    assert.equal(row.partial, true)
    let rolls = 0
    fire(a, b, 'ultimate', 0, [a], [b, nearby, outside], () => rolls++)
    advance(a, 0, 0.875)
    close(a.damage, 0)
    nearby.hp = nearby.max / 2
    nearby.x = 1300
    outside.x = 1301
    advance(a, 0.875, 1)
    assert.equal(rolls, 1)
    close(b.max - b.hp, full)
    // The fight uses a linear estimate for the unpublished missing-health curve.
    close(nearby.max / 2 - nearby.hp, full * 1.45)
    close(outside.hp, outside.max)
    advance(a, 1, 8)
    close(a.damage, full * 2.45)
    assert.deepEqual([a.x, b.x, nearby.x, outside.x], [0, 800, 1300, 1301])
    assert.equal(a.casts, 1)
    close(a.cd.ultimate, spell(a, 'ultimate').cooldown)
  }
})

test('Final Thread never retries a missed bomb or fires through a root', () => {
  for (const [rootUntil, hit] of [
    [0, false],
    [1.5, true],
    [8, true],
  ]) {
    const a = fighter(0, 0, 'neon')
    const b = fighter(5, 800, 'grux')
    const nearby = fighter(6, 900, 'murdock')
    let rolls = 0
    fire(a, b, 'ultimate', 0, [a], [b, nearby], () => {
      rolls++
      return hit ? 0 : 1
    })
    a.rootUntil = rootUntil
    advance(a, 0, 1.375)
    close(a.damage, 0)
    advance(a, 1.375, 8)
    assert.equal(rolls, rootUntil === 8 ? 0 : 1)
    close(a.damage, rootUntil === 1.5 ? 2 * 295 : 0)
    assert.deepEqual([a.x, b.x, nearby.x], [0, 800, 900])
    assert.equal(a.timeline.length, 0)
  }
})

test('Final Thread drops a lost target and cannot hit nearby heroes from a corpse', () => {
  const a = fighter(0, 0, 'neon')
  const b = fighter(5, 800, 'grux')
  const nearby = fighter(6, 850, 'murdock')
  fire(a, b, 'ultimate', 0, [a], [b, nearby])
  b.hp = 0
  advance(a, 0, 8)
  close(a.damage, 0)
  assert.equal(a.timeline.length, 0)
})

test('Data Burst checks the 475-unit radius from the landing point at detonation', () => {
  for (const overclock of [0, 8]) {
    const a = fighter(0, 0, 'neon')
    const b = fighter(5, 800, 'grux')
    const nearby = fighter(6, 1400, 'murdock')
    const outside = fighter(7, 1100, 'murdock')
    a.overclock = overclock
    fire(a, b, 'secondary', 0, [a], [b, nearby, outside])
    advance(a, 0, 0.375)
    close(a.damage, 0)
    b.x = 900
    nearby.x = 1275
    outside.x = 1276
    advance(a, 0.375, 0.5)
    close(b.max - b.hp, 225)
    close(nearby.max - nearby.hp, 225)
    close(nearby.slow, 0.35)
    close(outside.hp, outside.max)
    assert.equal(outside.slowUntil, undefined)
    advance(a, 0.5, 1)
    close(a.damage, 450)
  }
})
