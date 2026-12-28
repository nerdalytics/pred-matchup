import assert from 'node:assert/strict'
import test from 'node:test'
import { abilityChanges, kit } from '../ability-view.js'
import { basic } from '../combat-effects.js'
import { itemGoal } from '../item-goals.js'
import { newMatch, player } from '../match.js'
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

test('ordinary LUNARI applies two 55% on-hits but shares the crit, attack stack and refund', () => {
  const items = ['composite-bow', 'shadebinder', 'ashbringer', 'plasma-blade']
  const a = fighter(0, 0, 'twinblast', { level: 1, items })
  const b = fighter(5, 100, 'murdock')
  b.stats.physicalArmor = 0
  a.cd.primary = 10
  basic(a, b, 0, () => 1, [b])
  close(a.damage, 2 * a.basics[0].value + 2 * 0.55 * 15)
  close(a.prisma, 1.1)
  close(a.itemRefunds.primary, 10 * 0.08 * 0.55)
  assert.equal(a.plasma, 1)
  assert.equal(a.shots, 1)
  assert.equal(a.combatCritAttempts, 1)
})

test('LUNARI advances Regicide between bullets and applies attack-only marks once', () => {
  const items = ['kingsbane', 'infernum', 'vyzar-carapace', 'dawnstar']
  const a = fighter(0, 0, 'twinblast', { level: 1, items, eternal: 'vermis' })
  a.combo = []
  const b = fighter(5, 100, 'murdock')
  b.stats.physicalArmor = 0
  basic(a, b, 0, () => 1, [b])
  close(a.damage, 2 * a.basics[0].value + 0.55 * (25 + 29))
  assert.equal(a.combo.length, 1)
  assert.equal(b.kindling.get(a).length, 1)
  assert.equal(a.scorn.get(b), 1)
  assert.equal(b.debilitated.count, 1)
})

test('LUNARI applies Mechadrive per on-hit and Icy Touch per attack', () => {
  const a = fighter(0, 0, 'twinblast', { level: 1, minors: ['mechadrive', 'icy-touch'] })
  const b = fighter(5, 100, 'murdock')
  a.cd.secondary = 10
  basic(a, b, 0, () => 1, [b])
  close(a.cd.secondary, 10 * (1 - 0.1 * 0.55) ** 2)
  assert.equal(b.icy.n, 1)
})

test('LUNARI preserves one full basic attack for Fervour and The Maw', () => {
  const a = fighter(0, 0, 'twinblast', { level: 1, minors: ['fervour', 'the-maw'] })
  const b = fighter(5, 100, 'murdock')
  a.hp -= 100
  b.hp = b.max * 0.4
  b.stats.physicalArmor = 0
  basic(a, b, 0, () => 1, [b])
  close(a.healing, 2.5)
  close(a.damage, 2 * a.basics[0].value * 1.1)
})

test('Momentum charged during LUNARI waits for the next attack', () => {
  const a = fighter(0, 0, 'twinblast', { level: 1, items: ['rapid-rapier'] })
  a.momentum = 99
  const core = 2 * a.basics[0].value
  checkAttacks(a, [core, core + 0.55 * 30])
  close(a.momentum, 2 * 12 * 0.55)
})

test('a LUNARI pair spends Solarblade and charged Momentum once and stops on a kill', () => {
  for (const lethal of [false, true]) {
    const a = fighter(0, 0, 'twinblast', { level: 1, items: ['solaris', 'rapid-rapier'] })
    const b = fighter(5, 100, 'murdock')
    b.stats.physicalArmor = 0
    a.bladeUntil = 4
    a.momentum = 100
    if (lethal) b.hp = 1
    basic(a, b, 0, () => 1, [b])
    close(a.momentum, (lethal ? 1 : 2) * 12 * 0.55)
    close(a.bladeUntil, 0)
    close(a.bladeReady, 1.5)
    const solar = 45 + 0.35 * (a.stats.physicalPower - a.base.physicalPower)
    close(a.damage, lethal ? 1 : 2 * a.basics[0].value + 0.55 * (30 + solar))
  }
})

test('Gunslinger still uses three 60% hits and returns to a normal pair on the next attack', () => {
  const a = fighter(0, 0, 'twinblast', { level: 1, items: ['composite-bow'] })
  a.burstUntil = 4
  const core = 2 * a.basics[0].value
  checkAttacks(a, [core * 1.425 + 3 * 0.6 * 15, core + 2 * 0.55 * 15])
})

test('the item sort includes both LUNARI on-hits per ordinary attack', () => {
  const match = newMatch()
  match.view = 'In game'
  const p = player('twinblast')
  match.players[0] = p
  p.items[0] = 'composite-bow'
  p.ranks = { primary: 0, secondary: 1, alternative: 0, ultimate: 0 }
  const goal = itemGoal(db, match, 0, 'overpower')
  // Level-one TwinBlast with Composite Bow fires once per second.
  close(goal.value(p), match.fight.seconds * (2 * 33 + 2 * 0.55 * 15))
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
