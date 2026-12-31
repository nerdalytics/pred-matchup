import assert from 'node:assert/strict'
import test from 'node:test'
import { applyControl, interruptChannel } from '../cc.js'
import { profileFor } from '../fight-profile.js'
import { skirmish } from '../fight.js'
import { fightSettings, player } from '../match-rules.js'
import { advance, close, db, fighter, fire, spell } from '../qa/fight-fixture.js'

const noAim = () => assert.fail('Unexpected accuracy roll')
const miss = () => 0.99
const enemy = (x, index = 5) => fighter(index, x, 'murdock')

test('Blade Siphon uses live power and the actual number in reach for Sanguine Slash', () => {
  for (const [distance, hits] of [
    [550, 2],
    [551, 1],
  ]) {
    const a = fighter(0, 0, 'countess', { augment: 'sanguine-slash' })
    const b = enemy(0)
    const c = enemy(distance, 6)
    a.hp -= 1000
    a.itemMagic = 100
    fire(a, b, 'alternative', 0, [a], [b, c], noAim)
    const isolated = hits === 1
    close(a.healing, (12 + 10) * 5.5 * (isolated ? 1.5 : hits))
    close(b.max - b.hp, (210 + 65) * (isolated ? 1.2 : 1))
    close(c.max - c.hp, isolated ? 0 : 275)
    close(spell(a, 'alternative').rows[1].value, 12)
  }
})

test('targeted Feast consumes a ward or heals on a bleeding target after the channel', () => {
  for (const ward of [false, true]) {
    const a = fighter(0, 0, 'countess')
    const b = fighter(5, 400, 'feng-mao')
    a.hp -= 1200
    a.hemorrhage = new Map([[b, 4]])
    if (ward) b.fengWard = 1
    fire(a, b, 'ultimate', 0, [a], [b], noAim)
    close(b.ccUntil, ward ? 0 : 0.75)
    close(a.healing, 0)
    advance(a, 0, 0.75)
    close(a.healing, ward ? 0 : 1.5 * (265 + 0.05 * b.max))
    close(b.max - b.hp, a.healing)
    if (ward) close(b.parryUntil, 5)
  }
})

test('interrupting Feast cancels the stab and releases only its own suppression', () => {
  for (const until of [0, 0.5, 2]) {
    const a = fighter(0, 0, 'countess')
    const b = enemy(200)
    b.ccUntil = until
    fire(a, b, 'ultimate', 0)
    assert.ok(interruptChannel(a, 0.25))
    advance(a, 0.25, 1)
    close(b.ccUntil, Math.max(until, 0.25))
    close(b.hp, b.max)
    close(a.healing, 0)
  }
})

test('a later stun can outlast interrupted Feast even when it ends before the original suppression', () => {
  const a = fighter(0, 0, 'countess')
  const b = enemy(200)
  fire(a, b, 'ultimate', 0)
  applyControl(fighter(1, 0, 'grux'), b, { stun: 0.375 }, 0.25)
  assert.ok(interruptChannel(a, 0.375))
  close(b.ccUntil, 0.625)
})

test('Shadow Slip checks contact around one landing, including a misplaced long dash', () => {
  const a = fighter(0, 0, 'countess')
  const b = enemy(800)
  const c = enemy(450, 6)
  let attempts = 0
  fire(a, b, 'primary', 0, [a], [b, c], () => {
    attempts++
    return miss()
  })
  assert.equal(attempts, 1)
  assert.ok(a.x > 0 && b.x - a.x > 350)
  close(b.hp, b.max)
  close(c.slowUntil, 1.5)
  assert.ok(c.hp < c.max)
  const d = enemy(a.x + 300, 7)
  fire(a, d, 'primary', 5, [a], [d], noAim)
  close(a.x, d.x)
  assert.ok(d.hp < d.max)
})

test('Countess waits for the shadow to offer a safer exit and can still miss Eventide', () => {
  const a = fighter(0, 0, 'countess')
  const b = enemy(800)
  const c = enemy(0, 6)
  fire(a, b, 'primary', 0, [a], [b, c])
  a.hp = a.max * 0.3
  advance(a, 0, 0.5)
  close(a.x, 800)
  c.x = -600
  advance(a, 0.5, 0.625)
  close(a.x, 0)
  assert.ok(a.shadowRetreat > 0.625)
  const before = b.hp
  fire(a, b, 'secondary', 0.75, [a], [b], miss)
  advance(a, 0.75, 1.5)
  close(b.hp, before)
})

test('Auto Blink saves the spell a step outside Shadow Slip range but uses it to cross a larger gap', () => {
  const profiles = ['countess', 'murdock'].map((hero) => profileFor(db, { ...player(hero), level: 18 }))
  const settings = { ...fightSettings(), seconds: 0.125 }
  // The first two tournament starts are about 903 and 1045 units apart.
  close(skirmish(profiles, settings, 2654435761).ours.blinks, 0)
  close(skirmish(profiles, settings, 1013904226).ours.blinks, 1)
})

test('GTFO and Talon Drive lock on, while Axiom spins connect even when the lightning misses', () => {
  const grim = fighter(0, 0, 'grim-exe')
  const b = enemy(700)
  fire(grim, b, 'ultimate', 0, [grim], [b], noAim)
  close(b.hp, b.max)
  advance(grim, 0, 0.5)
  assert.ok(b.hp < b.max)
  const eden = fighter(0, 0, 'eden', { conditions: { melee: 1 } })
  fire(eden, b, 'alternative', 0, [eden], [b], noAim)
  close(eden.x, b.x)
  const c = enemy(eden.x + 500)
  c.stats.physicalArmor = 0
  fire(eden, c, 'primary', 1, [eden], [c], miss)
  close(c.max - c.hp, spell(eden, 'primary').rows[0].value * 4)
  assert.ok(!c.slowUntil)
})
