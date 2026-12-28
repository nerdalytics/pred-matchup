import assert from 'node:assert/strict'
import test from 'node:test'
import { abilityChanges, kit } from '../ability-view.js'
import { basic } from '../combat-effects.js'
import { player } from '../match.js'
import { close, db, fighter } from '../qa/fight-fixture.js'

function checkAttacks(a, expected) {
  const b = fighter(5, 100, 'murdock')
  b.stats.physicalArmor = 0
  for (const amount of expected) {
    const before = b.hp
    basic(a, b, a.shots, () => 0.5, [b])
    close(before - b.hp, amount)
  }
}

test('TwinBlast previews one bullet and fires two with the same base and bonus power', () => {
  for (const [level, power] of [
    [1, 69],
    [10, 106.8675],
    [18, 153.15],
  ]) {
    const a = fighter(0, 0, 'twinblast', { level, items: ['greatsword'] })
    const bullet = a.basics[0]
    const base = (33 * power) / 69
    assert.equal(bullet.partial, level > 1)
    close(bullet.start, base)
    close(bullet.value, base + 30 * 0.45)
    checkAttacks(a, [2 * bullet.value])
  }
})

test('Steel alternates light and heavy punches with separate bases and bonus ratios', () => {
  for (const [level, power] of [
    [1, 54],
    [10, 90.72],
    [18, 135.6],
  ]) {
    const a = fighter(0, 0, 'steel', { level, items: ['greatsword'] })
    const [light, heavy] = a.basics
    for (const row of [light, heavy]) assert.equal(row.partial, level > 1)
    close(light.value, (25 * power) / 54 + 30 * 0.36)
    close(heavy.value, (69 * power) / 54 + 30)
    checkAttacks(a, [light.value, heavy.value, light.value])
  }
})

test('Cursed Ring reduces the complete attack including temporary power exactly once', () => {
  const items = ['cursed-ring']
  const steel = fighter(0, 0, 'steel', { level: 1, items })
  const twin = fighter(0, 0, 'twinblast', { level: 1, items })
  steel.heroPower = 15
  twin.heroPower = 15
  const bonus = 35 + 15
  checkAttacks(steel, [(25 + 0.36 * bonus) * 0.75, (69 + bonus) * 0.75])
  checkAttacks(twin, [2 * (33 + 0.45 * bonus) * 0.75])
})

test('only level growth and item changes depending on it carry the estimate marker', () => {
  const p = player('steel')
  assert.doesNotMatch(kit(db, p), /Estimated base|Known terms only/)
  assert.doesNotMatch(abilityChanges(db, p, 0, 'plasma-blade'), /Known terms only|≈/)
  p.level = 10
  const preview = kit(db, p)
  assert.match(preview, /<b>≈42<\/b>/)
  assert.match(preview, /Estimated base · 115.92 \+ 100% bonus physical power/)
  assert.doesNotMatch(abilityChanges(db, p, 0, 'greatsword'), /Known terms only|≈/)
  assert.match(abilityChanges(db, p, 0, 'cursed-ring'), /Punch · Light.*≈−1.05/)
})
