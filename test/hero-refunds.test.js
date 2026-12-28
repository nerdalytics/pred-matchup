import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { basic } from '../combat-effects.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

function secondary(a, duration) {
  const preview = a.formulas.find((row) => row.kind === 'cooldown' && row.slot === 'secondary')
  close(preview.value, duration)
  close(spell(a, 'secondary').cooldown, duration)
}

test('Ikra’s Sovereigns shorten Hydroclasm at cast time, including with haste, never per basic', () => {
  for (const [eternal, items, duration] of [
    ['xyris', [], 7.5],
    ['vesh', ['astral-catalyst'], 6],
  ]) {
    const a = fighter(0, 0, 'ikra', { eternal, items })
    const b = fighter(5, 100, 'steel')
    secondary(a, duration)
    fire(a, b, 'secondary', 1)
    close(a.cd.secondary, 1 + duration)
    a.cd.alternative = 10
    basic(a, b, 2, () => 1, [b])
    close(a.cd.secondary, 1 + duration)
    close(a.cd.alternative, 10)
  }
})

test('Ikra’s Harbingers refund Brine on hits and leave Hydroclasm alone', () => {
  for (const eternal of ['marrow', 'vermis', 'weald']) {
    const a = fighter(0, 0, 'ikra', { eternal })
    const b = fighter(5, 100, 'steel')
    secondary(a, 10)
    a.combo = []
    a.cd = { alternative: 10, secondary: 11 }
    basic(a, b, 2, () => 1, [b])
    close(a.cd.alternative, 9.5)
    close(a.cd.secondary, 11)
  }
})

test('Rumble cooldown depends on Behemoth when cast, with haste applied once', () => {
  const a = fighter(0, 0, 'rampage', { items: ['astral-catalyst'] })
  const b = fighter(5, 100, 'steel')
  secondary(a, 4)
  fire(a, b, 'ultimate', 1)
  fire(a, b, 'secondary', 2)
  close(a.cd.secondary, 4.6)
  fire(a, b, 'secondary', 11)
  close(a.cd.secondary, 15)
})

test('Manual Behemoth and a simulated cast do not stack the Rumble reduction', () => {
  const a = fighter(0, 0, 'rampage', { conditions: { behemoth: 1 } })
  const b = fighter(5, 100, 'steel')
  secondary(a, 3.25)
  fire(a, b, 'ultimate', 1)
  fire(a, b, 'secondary', 2)
  close(a.cd.secondary, 5.25)
})

test('The Rumbling can still fully refund the shortened cooldown on damage', () => {
  const a = fighter(0, 0, 'rampage', { augment: 'the-rumbling' })
  const b = fighter(5, 100, 'steel')
  fire(a, b, 'ultimate', 1)
  fire(a, b, 'secondary', 2)
  close(a.cd.secondary, 5.25)
  advance(a, 2, 2.25)
  close(a.cd.secondary, 2.25)
})

test('Kwang’s preview and bolt include level damage and apply Slayer once to both damage terms', () => {
  for (const [level, base] of [[1, 10], [6, 21], [12, 41], [18, 67]]) {
    for (const augment of ['', 'slayer-of-the-heavens']) {
      const a = fighter(0, 0, 'kwang', { level, augment, items: ['codex'] })
      const b = fighter(5, 100, 'steel')
      const nearby = fighter(6, 200, 'murdock')
      const expected = (base + 0.2 * a.stats.magicalPower) * (augment ? 1.25 : 1)
      close(a.passive.value, expected)
      assert.equal(a.passive.partial, false)
      a.energy = 1
      a.energyUntil = 4
      basic(a, b, 1, () => 1, [b, nearby])
      // Only the lightning reaches the second hero.
      close(nearby.max - nearby.hp, expected)
    }
  }
})

test('Slayer refunds 0.625s per stack once per bolt, including a lethal hit, and never banks time', () => {
  for (const stacks of [1, 2, 3]) {
    const a = fighter(0, 0, 'kwang', { augment: 'slayer-of-the-heavens' })
    const b = fighter(5, 100, 'steel')
    const nearby = fighter(6, 200, 'murdock')
    nearby.hp = 1
    a.energy = stacks
    a.energyUntil = 4
    a.cd = { primary: 12, secondary: 1.2, alternative: 0, ultimate: 90 }
    basic(a, b, 1, () => 1, [b, nearby])
    assert.equal(nearby.hp, 0)
    assert.deepEqual(a.cd, { primary: 12 - stacks * 0.625, secondary: 1, alternative: 0, ultimate: 90 })
    assert.equal(a.itemRefunds, undefined)
    basic(a, b, 2, () => 1, [b])
    close(a.cd.primary, 12 - stacks * 0.625)
  }
})

test('Kwang consumes Energized without a refund when shields fully absorb the bolt', () => {
  for (const augment of ['', 'slayer-of-the-heavens']) {
    const a = fighter(0, 0, 'kwang', { augment })
    const b = fighter(5, 100, 'steel')
    fire(a, b, 'primary', 0)
    assert.equal(a.energy, 1)
    const before = a.cd.primary
    b.shields.push({ until: 10, amount: 9000 })
    basic(a, b, 1, () => 1, [b])
    close(a.cd.primary, before)
    assert.equal(a.energyUntil, 0)
    assert.ok(!a.interactions.has('Energized strike refunded cooldowns'))
  }
})

test('Kwang refunds once when the bolt damages multiple nearby heroes beside a shielded target', () => {
  const a = fighter(0, 0, 'kwang')
  const b = fighter(5, 100, 'steel')
  const c = fighter(6, 200, 'steel')
  const d = fighter(7, 300, 'steel')
  b.shields.push({ until: 10, amount: 9000 })
  a.energy = 3
  a.energyUntil = 4
  a.cd = { primary: 13, secondary: 1.2, alternative: 0, ultimate: 90 }
  basic(a, b, 1, () => 1, [b, c, d])
  close(b.hp, b.max)
  assert.ok(c.hp < c.max && d.hp < d.max)
  assert.deepEqual(a.cd, { primary: 11.5, secondary: 1, alternative: 0, ultimate: 90 })
  assert.equal(a.energyUntil, 0)
})

test('Flow State starts a shorter Evade, then resets only that timer on a kill', () => {
  for (const augment of ['', 'flow-state']) {
    const a = fighter(0, 0, 'zarus', { augment })
    const b = fighter(5, 100, 'steel')
    secondary(a, augment ? 10.2 : 12)
    fire(a, b, 'secondary', 0)
    Object.assign(a.cd, { primary: 6, alternative: 7, ultimate: 90 })
    basic(a, b, 1, () => 1, [b])
    close(a.cd.secondary, augment ? 10.2 : 12)
    b.hp = 1
    basic(a, b, 2, () => 1, [b])
    assert.deepEqual(a.cd, { primary: 6, secondary: augment ? 2 : 12, alternative: 7, ultimate: 90 })
    assert.equal(a.resets, augment ? 1 : 0)
  }
})

test('Flow State credits damage assists before item refunds and skips an already ready Evade', () => {
  const a = fighter(0, 0, 'zarus', { augment: 'flow-state', items: ['penumbra'] })
  const ally = fighter(1, 0, 'murdock')
  a.cd = { primary: 12, secondary: 11 }
  for (const at of [1, 3]) {
    const b = fighter(5, 100, 'steel')
    basic(a, b, at, () => 1, [b])
    b.hp = 1
    basic(ally, b, at + 1, () => 1, [b])
    close(a.cd.secondary, 2)
    assert.equal(a.resets, 1)
  }
  assert.deepEqual(a.itemRefunds, { primary: 8 })
})

test('Master of Spears shortens the throw relative to a thrust without applying the preview twice', () => {
  for (const [augment, thrown, preview, ranged] of [
    ['', 0, 10, 10],
    ['master-of-spears', 0, 4, 6],
    ['master-of-spears', 1, 6, 6],
  ]) {
    const a = fighter(0, 0, 'zarus', {
      augment,
      conditions: { 'augment-zarus-master-of-spears-active': thrown },
      items: ['astral-catalyst'],
    })
    const b = fighter(5, 550, 'steel')
    const row = a.formulas.find((entry) => entry.kind === 'cooldown' && entry.slot === 'alternative')
    close(row.value, preview / 1.25)
    fire(a, b, 'alternative', 1)
    close(a.cd.alternative, 1 + 4 / 1.25)
    b.x = 1000
    fire(a, b, 'alternative', 7)
    close(a.cd.alternative, 7 + ranged / 1.25)
  }
})
