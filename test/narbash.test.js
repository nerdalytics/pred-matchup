import { strict as assert } from 'node:assert'
import test from 'node:test'
import { basic, heal } from '../combat-effects.js'
import { basicHit } from '../fight-profile.js'
import { narbashAura } from '../narbash.js'
import { advance, close, fighter, fire } from '../qa/fight-fixture.js'

test('Mosh Pit counts living allied and enemy heroes in reach once, without mutating a build or duplicating entered stacks', () => {
  const a = fighter(0, 0, 'narbash')
  const near = fighter(1, 1700, 'steel')
  const dead = fighter(2, 100, 'steel')
  const b = fighter(5, -100, 'murdock')
  const far = fighter(6, 1701, 'steel')
  dead.hp = 0
  const allies = [a, near, dead]
  const foes = [b, far]
  const base = basicHit(a, b)
  narbashAura(a, allies, foes, 0, 0.125, heal)
  close(a.mosh, 21)
  close(basicHit(a, b), base + 21)
  const incoming = basicHit(b, a)
  basic(b, a, 0, () => 0.999)
  close(b.damage, (incoming * 100) / (100 + a.stats.physicalArmor + 21))
  near.x = 1800
  b.hp = 0
  narbashAura(a, allies, foes, 0.125, 0.125, heal)
  close(basicHit(a, b), base)
  const explicit = fighter(0, 0, 'narbash', { conditions: { nearby: 3 } })
  narbashAura(explicit, [explicit], [dead, far], 0, 0.125, heal)
  close(basicHit(explicit, b), base + 31.5)
})

test('Song heals nearby allies, March empowers those in range at cast and healing ends on death', () => {
  const a = fighter(0, 0, 'narbash')
  const near = fighter(1, 1000, 'murdock')
  const far = fighter(2, 1001, 'murdock')
  const b = fighter(5, 300, 'murdock')
  const allies = [a, near, far]
  for (const ally of allies) ally.hp -= 500
  const tick = (t) => narbashAura(a, allies, [b], t, 0.125, heal)
  tick(0)
  close(near.healing, 0)
  fire(a, b, 'primary', 0, allies)
  assert.equal(a.targets[5], 0)
  for (let t = 0.125; t <= 4; t += 0.125) tick(t)
  close(a.healing, (47 + 5.5) * 4)
  close(near.healing, a.healing)
  close(a.given[1].healing, near.healing)
  close(far.healing, 0)
  tick(4.125)
  close(near.healing, 210 + 5.5 / 8)
  a.hp = 0
  tick(4.25)
  close(near.healing, 210 + 5.5 / 8)
})

test('War Anthem trades half healing for timed power, lost when the caster dies', () => {
  const a = fighter(0, 0, 'narbash', { augment: 'war-anthem' })
  const ally = fighter(1, 150, 'murdock')
  const b = fighter(5, 300, 'murdock')
  const team = [a, ally]
  const before = basicHit(ally, b)
  ally.hp -= 200
  narbashAura(a, team, [b], 0, 0.125, heal)
  close(basicHit(ally, b), before + 13 * 0.9)
  fire(a, b, 'primary', 0, team)
  narbashAura(a, team, [b], 0.125, 0.125, heal)
  close(basicHit(ally, b), before + 63 * 0.9)
  close(ally.healing, (47 + 5.5) / 16)
  narbashAura(a, team, [b], 4, 0.125, heal)
  close(ally.anthem, 13)
  a.hp = 0
  narbashAura(a, team, [b], 4.125, 0.125, heal)
  close(basicHit(ally, b), before)
})

test('ten drum beats ramp the slow and mesmerize after five hits before the final area stun', () => {
  const a = fighter(0, 0, 'narbash', { augment: 'percussive-tear', eternal: 'knell' })
  const b = fighter(5, 400, 'steel')
  const escaped = fighter(6, 500, 'murdock')
  const far = fighter(7, 551, 'murdock')
  fire(a, b, 'ultimate', 0, [a], [b, escaped, far])
  assert.equal(a.damage, 0)
  advance(a, 0, 1.375)
  close(b.max - b.hp, 40)
  close(b.slow, 0.2)
  assert.equal(b.ccUntil, 0)
  escaped.y = 500
  advance(a, 1.375, 1.5)
  assert.equal(b.ccUntil, 3)
  assert.ok(a.interactions.has('Drums mesmerized a hero'))
  assert.equal(b.tearStacks, 5)
  advance(a, 1.5, 3)
  assert.equal(b.ccUntil, 4)
  close(b.max - b.hp, 100 + 220)
  assert.equal(b.tearStacks, 10)
  assert.equal(b.tearUntil, 6)
  assert.equal(b.rustStacks, 1)
  close(escaped.max - escaped.hp, 40)
  assert.equal(escaped.ccUntil, 0)
  close(far.hp, far.max)
  assert.equal(a.drums, null)
})

test('interrupting the drum solo releases its hold without removing other stuns or dealing a final hit', () => {
  for (const death of [false, true]) {
    const a = fighter(0, 0, 'narbash')
    const b = fighter(5, 200, 'murdock')
    const c = fighter(6, 200, 'murdock')
    fire(a, b, 'ultimate', 0, [a], [b, c])
    advance(a, 0, 1.5)
    assert.equal(b.ccUntil, 3)
    c.ccUntil = 4
    if (death) {
      a.hp = 0
      narbashAura(a, [a], [b, c], 1.625, 0.125, heal)
    } else {
      a.silenceUntil = 3
      advance(a, 1.5, 3)
    }
    assert.equal(b.ccUntil, 1.625)
    assert.equal(c.ccUntil, 4)
    close(a.damage, 100)
    assert.equal(a.drums, null)
  }
})

test('Thunk travels before hitting nearby opponents and Thonk needs one pickup at the original impact point', () => {
  const a = fighter(0, 0, 'narbash', { augment: 'thonk' })
  const b = fighter(5, 875, 'steel')
  const near = fighter(6, 965, 'steel')
  const far = fighter(7, 966, 'steel')
  const targets = [b, near, far]
  fire(a, b, 'alternative', 0, [a], targets)
  const mana = a.mana
  const cd = a.cd.alternative
  advance(a, 0, 0.125)
  close(b.hp, b.max)
  advance(a, 0.125, 0.25)
  close(b.x, 1100)
  close(b.ccUntil, 1.7)
  close(b.max - b.hp, 275)
  close(near.hp, b.hp)
  close(far.hp, far.max)
  a.x = 875 - a.range - 1
  const check = (time) => narbashAura(a, [a], targets, time, 0.125, heal)
  check(0.375)
  close(a.cd.alternative, cd)
  close(a.mana, mana)
  a.x++
  check(0.5)
  check(0.625)
  close(a.mana, mana + 35)
  close(a.cd.alternative, cd * 0.65)
  assert.ok(a.interactions.has('Thonk recovered the drumstick'))
})

test('Thonk gives nothing for a miss or a spell ward and control immunity stops displacement', () => {
  for (const mode of ['immune', 'miss', 'ward']) {
    const a = fighter(0, 0, 'narbash', { augment: 'thonk' })
    const b = fighter(5, 100, 'steel')
    if (mode === 'immune') b.immuneUntil = 3
    if (mode === 'ward') b.fengWard = 3
    fire(a, b, 'alternative', 0, [a], [b], () => (mode === 'miss' ? 0.99 : 0))
    advance(a, 0, 0.125)
    close(b.x, 100)
    close(b.ccUntil, 0)
    assert.equal(Boolean(a.drumstick), mode === 'immune')
    assert.equal(b.hp < b.max, mode === 'immune')
  }
})
