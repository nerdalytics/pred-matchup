import assert from 'node:assert/strict'
import test from 'node:test'
import { skirmish } from '../fight.js'
import { supportMove, supportReduction } from '../hero-support.js'
import { fightSettings } from '../match.js'
import { advance, close, fighter, fire } from '../qa/fight-fixture.js'

const mourn = (augment = '') => fighter(0, 0, 'mourn', { augment })
const enemy = (x, index = 5, items = []) => fighter(index, x, 'murdock', { items })

test('Auto Blink waits for a ranged Abduct to charge and travel', () => {
  const duel = [mourn(), fighter(5, 0, 'greystone')]
  const settings = fightSettings({ sides: [{ aim: 100 }, { blink: 'off' }] })
  // Seed 8 starts at 1,159 units with Mourn ready to cast.
  const result = skirmish(duel, { ...settings, seconds: 0.625 }, 8, undefined, { track: 0 })
  assert.deepEqual(result.gear.casts, { alternative: 1 })
  close(result.ours.blinks, 0)
  assert.ok(result.ours.damage >= 260)
})

test('Abduct immediately launches out to 875 and pulls the first enemy on its path, never Mourn', () => {
  const a = mourn('dreadful-roots')
  const b = enemy(875)
  const c = enemy(550, 6)
  const d = enemy(400, 7)
  d.y = 60
  const e = enemy(200, 8)
  e.y = 61
  fire(a, b, 'alternative', 0, [a], [b, c, d, e])
  close(a.damage, 0)
  close(supportMove(a, 0), 1)
  a.x = 50
  advance(a, 0, 0.25)
  close(d.max - d.hp, 260)
  close(d.x, 50)
  close(d.y, 0)
  close(d.slow, 0.9)
  close(d.slowUntil, 0.125 + 1.25)
  close(a.x, 50)
  for (const other of [b, c, e]) close(other.hp, other.max)
})

test('Abduct charges for up to one second and travels 650 units per tick after release', () => {
  for (const [range, channel, flight] of [
    [875, 0, 0.25],
    [1312, 0.5, 0.375],
    [1750, 1, 0.375],
  ]) {
    const a = mourn()
    const b = enemy(range)
    fire(a, b, 'alternative', 0)
    close(a.channelUntil ?? 0, channel)
    close(supportMove(a, 0), channel ? 0.75 : 1)
    advance(a, 0, channel + flight - 0.125)
    close(supportMove(a, channel), 1)
    close(b.hp, b.max)
    advance(a, channel + flight - 0.125, channel + flight)
    close(b.x, 0)
    close(b.max - b.hp, 260)
    close(a.cd.alternative, 14)
  }
})

test('Abduct keeps its release bearing and respects misses, range, hidden targets and stasis', () => {
  for (const evade of ['miss', 'range', 'hidden', 'stasis', 'sidestep']) {
    const a = mourn('dreadful-roots')
    const b = enemy(875)
    fire(a, b, 'alternative', 0, [a], [b], () => Number(evade === 'miss'))
    if (evade === 'range') b.x = 950
    if (evade === 'hidden') b.hidden = 1
    if (evade === 'stasis') b.buff.stasis = true
    if (evade === 'sidestep') b.y = 150
    advance(a, 0, 1)
    close(b.hp, b.max)
    close(a.x, 0)
    assert.ok(!b.slowUntil)
    close(a.cd.alternative, 14)
  }
})

test('control after release cannot retract a vine already in flight', () => {
  const a = mourn()
  const b = enemy(1312)
  fire(a, b, 'alternative', 0)
  advance(a, 0, 0.5)
  a.ccUntil = 2
  advance(a, 0.5, 1)
  close(b.x, 0)
  close(b.max - b.hp, 260)
  close(a.cd.alternative, 14)
})

test('a spell shield stops the vine while a damage shield only absorbs the damage', () => {
  for (const ward of [false, true]) {
    const a = mourn()
    const b = enemy(600)
    const c = enemy(400, 6, ward ? ['mesmer'] : [])
    if (!ward) c.shields.push({ amount: 300, until: 1 })
    fire(a, b, 'alternative', 0, [a], [b, c])
    advance(a, 0, 0.25)
    close(b.hp, b.max)
    close(c.hp, c.max)
    close(c.x, ward ? 400 : 0)
    if (ward) {
      close(c.veilReady, 60.125)
      assert.ok(!c.slowUntil)
    } else close(c.shields[0].amount, 40)
  }
})

test('only a Force Shield between Mourn and the first contact can block Abduct', () => {
  for (const wall of [300, 500]) {
    const a = mourn()
    const b = fighter(5, 800, 'steel')
    const c = enemy(400, 6)
    b.forceWall = { x: wall, y: 0, dir: { x: 1, y: 0 }, until: 1, halfWidth: 400 }
    fire(a, b, 'alternative', 0, [a], [b, c])
    advance(a, 0, 0.25)
    close(b.hp, b.max)
    close(c.x, wall < 400 ? 400 : 0)
    assert.equal(b.interactions.has('Force Shield · projectile blocked'), wall < 400)
  }
})

test('Abduct only interrupts a channel on displacement and ignores the caster being rooted', () => {
  for (const immune of [false, true]) {
    const a = mourn()
    const b = fighter(5, 500, 'mourn')
    a.rootUntil = 2
    fire(b, a, 'secondary', 0)
    if (immune) b.immuneUntil = 2
    fire(a, b, 'alternative', 0)
    advance(a, 0, 0.125)
    close(b.max - b.hp, 260 * 0.8)
    close(b.x, immune ? 500 : 0)
    close(b.channelUntil, immune ? 1.5 : 0.125)
    assert.equal(!!b.slowUntil, !immune)
    advance(b, 0, 1.5)
    close(a.max - a.hp, immune ? 200 : 0)
  }
})

test('interrupting the charge cancels Abduct, ends the self-slow and refunds half the cooldown', () => {
  for (const reason of ['stun', 'silence', 'stasis']) {
    const a = mourn()
    const b = enemy(1600)
    fire(a, b, 'alternative', 0)
    if (reason === 'stun') a.ccUntil = 0.25
    if (reason === 'silence') a.silenceUntil = 0.25
    if (reason === 'stasis') a.buff.stasis = true
    advance(a, 0, 0.125)
    close(a.channelUntil, 0.125)
    close(supportMove(a, 0.125), 1)
    close(a.cd.alternative, 7)
    a.buff.stasis = false
    advance(a, 0.125, 1.5)
    close(b.x, 1600)
    close(b.hp, b.max)
  }
})

test('a later channel cannot inherit damage reduction from a cancelled Beguile', () => {
  const a = mourn()
  const b = enemy(500)
  fire(a, b, 'secondary', 0)
  close(supportMove(a, 0), 0.7)
  close(supportReduction(a, 0), 0.8)
  a.silenceUntil = 0.25
  advance(a, 0, 0.75)
  fire(a, b, 'ultimate', 0.75)
  close(supportMove(a, 0.75), 1)
  close(supportReduction(a, 0.75), 1)
})

test('interrupting Eclipse during its 1.08s channel prevents speed, healing and global damage', () => {
  const a = mourn('nightstalker')
  const b = fighter(5, 400, 'adele')
  const c = enemy(2500, 6)
  a.hp -= 500
  fire(a, b, 'ultimate', 0, [a], [b, c])
  close(a.channelUntil, 1.08)
  advance(a, 0, 1)
  fire(b, a, 'ultimate', 1)
  close(a.channelUntil, 1)
  advance(a, 1, 5)
  close(c.hp, c.max)
  close(a.healing, 0)
  assert.ok(!a.strideUntil && !a.contagionUntil && !c.infectedUntil)
})

test('Eclipse applies Nightstalker and seven ticks from release even if Mourn is silenced afterward', () => {
  const a = mourn('nightstalker')
  const b = enemy(2500)
  const c = enemy(2700, 6, ['mesmer'])
  fire(a, b, 'ultimate', 0, [a], [b, c])
  advance(a, 0, 1)
  assert.ok(!a.strideUntil)
  close(b.hp, b.max)
  advance(a, 1, 1.125)
  close(a.stride, 2)
  close(a.strideUntil, 5.125)
  close(b.max - b.hp, 24)
  close(c.veilReady, 61.125)
  a.silenceUntil = 6
  advance(a, 1.125, 4.125)
  close(b.max - b.hp, 7 * 24)
  close(c.hp, c.max)
})
