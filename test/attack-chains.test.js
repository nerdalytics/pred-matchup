import { strict as assert } from 'node:assert'
import test from 'node:test'
import { gunRange } from '../attack-chains.js'
import { attackInterval, basic, upkeep } from '../combat-effects.js'
import { basicHit, hitValue } from '../fight-profile.js'
import { shoot } from '../fight.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

function target(index = 5, x = 250) {
  const b = fighter(index, x, 'riktor')
  b.stats.physicalArmor = 0
  b.settings = { jumps: false }
  return b
}
const noCrit = () => 0.999

test('five hits charge the next shot, a miss keeps the charge and only Justice’s Reach pierces', () => {
  for (const augment of ['', 'justices-reach']) {
    const a = fighter(0, 0, 'murdock', { augment })
    const b = target()
    const c = target(6, 1800)
    const d = target(7, 1800)
    d.y = 140
    const foes = [b, c, d]
    for (let i = 0; i < 5; i++) basic(a, b, i, noCrit, foes)
    assert.equal(gunRange(a, 5), a.range + (augment ? 650 : 400))
    a.next = 5
    a.attempts = 0
    shoot(a, b, 5, noCrit, 0.25, foes)
    assert.equal(a.shots, 5)
    const prior = b.hp
    basic(a, b, 6, noCrit, foes)
    close(prior - b.hp, basicHit(a, b) + a.passive.value)
    assert.equal(gunRange(a, 6), a.range)
    close(c.max - c.hp, augment ? prior - b.hp : 0)
    close(d.hp, d.max)
    assert.ok(a.interactions.has('Shots Fired charged hit'))
  }
})

test('Hot Pursuit stacks on reactivation after a kill or timely assist, never on a stale assist', () => {
  for (const [killer, at] of [
    ['murdock', 1],
    ['aurora', 5],
    ['aurora', 5.125],
  ]) {
    const a = fighter(0, 0, 'murdock')
    const b = target()
    const idle = attackInterval(a, 0)
    fire(a, b, 'secondary', 0)
    const active = attackInterval(a, 0)
    assert.ok(active < idle)
    basic(a, b, 0, noCrit)
    assert.equal(a.resets, 0)
    b.hp = 1
    basic(killer === 'murdock' ? a : fighter(1, 0, killer), b, at, noCrit)
    if (at > 5) {
      assert.equal(a.resets, 0)
      assert.ok(a.cd.secondary > at)
      continue
    }
    assert.equal(a.resets, 1)
    assert.equal(a.cd.secondary, at)
    fire(a, target(6), 'secondary', at)
    assert.equal(a.sirens, at === 1 ? 2 : 1)
    if (at === 1) assert.ok(attackInterval(a, at) < active)
    close(attackInterval(a, at + 4), idle)
  }
})

test('Pulsefire uses the same target, is true damage, and Reboot reduces only remaining basic cooldowns', () => {
  const a = fighter(0, 0, 'grim-exe', { augment: 'reboot-exe' })
  const b = target()
  const c = target(6, 1200)
  a.cd = { secondary: 11, ultimate: 25 }
  basic(a, b, 0, noCrit, [b, c])
  assert.equal(a.pulsefire.get(b).until, 4)
  assert.ok(!a.pulsefire.has(c))
  basic(a, c, 0.5, noCrit, [b, c])
  b.stats.magicalArmor = 100
  const hp = b.hp
  fire(a, b, 'primary', 1)
  close(hp - b.hp, spell(a, 'primary').rows[0].value / 2 + a.passive.value)
  assert.equal(a.cd.secondary, 8.5)
  assert.equal(a.cd.ultimate, 25)
  assert.equal(a.pulsefire.get(b).ready, 9)
  basic(a, b, 4, noCrit)
  assert.equal(a.pulsefire.get(b).ready, 9)
  basic(a, b, 9, noCrit)
  assert.equal(a.pulsefire.get(b).until, 13)
  basic(a, c, 9, noCrit)
  assert.equal(a.pulsefire.get(c).until, 13)
})

test('Assault Mode cleaves once and Sentry restores mana with individually expiring stacks', () => {
  const a = fighter(0, 0, 'grim-exe')
  const b = target()
  const c = target(6, 300)
  const d = target(7, 1000)
  const interval = attackInterval(a, 0)
  a.mana = 30
  a.stats.critChance = 100
  assert.equal(gunRange(a, 0), 1650)
  basic(a, b, 0, noCrit, [b, c, d])
  close(b.max - b.hp, (basicHit(a, b) + a.assault.value) * 1.5)
  close(c.max - c.hp, b.max - b.hp)
  assert.equal(a.mana, 0)
  assert.equal(gunRange(a, 0), a.range)
  assert.equal(a.pulsefire.has(c), false)
  basic(a, d, 1, noCrit)
  basic(a, c, 2, noCrit)
  assert.equal(a.mana, 16)
  assert.ok(attackInterval(a, 3) < attackInterval(a, 4))
  close(attackInterval(a, 5), interval)
})

test('Starfire gives way to ten beam shots per second with no banking after a missed window', () => {
  const a = fighter(0, 0, 'skylar')
  const b = target()
  basic(a, b, 0, noCrit)
  close(b.max - b.hp, basicHit(a, b) + a.starfire.value)
  fire(a, b, 'alternative', 0)
  a.next = 0.1
  a.attempts = 0
  const first = b.hp
  for (let i = 1; i <= 8; i++) shoot(a, b, i / 8, noCrit, 1, [b])
  assert.equal(a.attempts, 10)
  close(first - b.hp, a.beam.row.value * (10 + 45 * 0.0075))
  for (let i = 9; i <= 25; i++) shoot(a, b, i / 8, noCrit, 1, [b])
  assert.equal(a.beam.stacks, 30)
  assert.ok(a.interactions.has('Hypercharge reached 30 stacks'))
  const before = a.shots
  shoot(a, b, 4.25, noCrit, 1, [b])
  assert.equal(a.shots, before + 1)
  assert.equal(a.beam.stacks, 1)
  assert.ok(attackInterval(a, 5) > 0.1)
})

test('Air Assault adds range and rate-limited missiles, a takedown refreshes only the beam', () => {
  const a = fighter(0, 0, 'skylar', { augment: 'assault-mk-ii' })
  const b = target()
  fire(a, b, 'alternative', 0)
  fire(a, b, 'secondary', 0)
  assert.equal(gunRange(a, 1), a.range + 100)
  basic(a, b, 1, noCrit)
  close(b.max - b.hp, a.beam.row.value + 2 * a.airAssault.value)
  const hp = b.hp
  basic(a, b, 1.1, noCrit)
  close(hp - b.hp, a.beam.row.value * 1.0075)
  b.hp = 1
  basic(a, b, 2, noCrit)
  assert.equal(a.beam.until, 7)
  assert.ok(a.interactions.has('Hypercharge refreshed'))
  assert.equal(gunRange(a, 4.25), a.range)
  assert.equal(attackInterval(a, 5), 0.1)
})

test('Plasma Grenade attaches before exploding and checks nearby heroes at impact', () => {
  const a = fighter(0, 0, 'skylar', { augment: 'plasma-barrage' })
  const b = target()
  const c = target(6)
  const d = target(7)
  const { rows, cooldown } = spell(a, 'primary')
  fire(a, b, 'primary', 0, [a], [b, c, d])
  close(b.max - b.hp, hitValue(rows[0], a, b))
  close(a.cd.primary, cooldown - 3.5)
  d.x = 1200
  advance(a, 0, 0.625)
  assert.equal(c.hp, c.max)
  advance(a, 0.625, 1)
  close(c.max - c.hp, hitValue(rows[1], a, c))
  close(c.slow, 0.65)
  assert.equal(c.slowUntil, 2)
  assert.equal(d.hp, d.max)
  const miss = fighter(0, 0, 'skylar')
  fire(miss, b, 'primary', 0, [miss], [b], noCrit)
  assert.equal(miss.grenade, undefined)
})

test('hover stops a melee swing but leaves a ranged ability and empowered attacks available', () => {
  const a = fighter(0, 0, 'yurei')
  const b = target()
  b.hoverUntil = 2
  a.next = 0
  a.attempts = 0
  shoot(a, b, 0, noCrit, 1, [b])
  assert.equal(a.attempts, 0)
  fire(a, b, 'alternative', 0)
  assert.ok(a.soulRip.get(b) > 0)
  shoot(a, b, 0.5, noCrit, 1, [b])
  assert.equal(a.shots, 1)
  assert.equal(a.hallowed, 1)
})

test('Dissonance waits for the kill and explodes at the victim’s position after 0.75 seconds', () => {
  const a = fighter(0, 0, 'skylar')
  const b = target()
  const c = target(6, 400)
  const d = target(7, 800)
  b.hp = 1
  basic(a, b, 1, noCrit)
  const foes = [b, c, d]
  upkeep(a, 1.625, 0.125, foes)
  assert.equal(c.hp, c.max)
  upkeep(a, 1.75, 0.125, foes)
  close(c.max - c.hp, 3 * a.passive.value)
  assert.equal(d.hp, d.max)
  assert.equal(a.explosions.length, 0)
})

test('Vesh scales with every damage pulse, including the last hit of a channel', () => {
  const a = fighter(0, 0, 'phase', { eternal: 'vesh' })
  const b = target()
  fire(a, b, 'secondary', 0)
  advance(a, 0, 2.5)
  assert.equal(b.burns.length, 10)
  close(
    b.burns.reduce((sum, burn) => sum + burn.dps * 3, 0),
    a.damage * 0.07,
  )
})

test('Energy Shield blocks one cast, prevents a mark and restores missing resources only on contact', () => {
  const a = fighter(0, 0, 'yurei')
  const b = fighter(5, 250, 'grim-exe', { augment: 'system-restore' })
  const c = target(6, 270)
  b.mana -= 200
  fire(b, a, 'alternative', 0)
  assert.equal(b.hp, b.max)
  basic(a, b, 0, noCrit)
  assert.ok(b.energyShield)
  b.hp = b.max - 200
  fire(a, b, 'alternative', 0.5, [a], [b, c])
  assert.equal(b.mana, b.stats.mana - 130)
  assert.equal(b.hp, b.max - 160)
  assert.equal(b.restoreUntil, 2.5)
  assert.equal(a.soulRip.has(b), false)
  assert.ok(a.soulRip.has(c))
  fire(a, b, 'primary', 1)
  assert.ok(a.soulRip.has(b))
  assert.equal(b.energyShield, null)
})

test('a missed spell leaves Energy Shield active, expiry lets the next attack through', () => {
  const a = fighter(0, 0, 'morigesh')
  const b = fighter(5, 250, 'grim-exe')
  fire(b, a, 'alternative', 0)
  // Hive is aimed. Mark targets the hero directly.
  fire(a, b, 'primary', 0, [a], [b], noCrit)
  assert.ok(b.energyShield)
  fire(a, b, 'alternative', 1.5)
  assert.equal(a.doll, b)
  assert.ok(b.hp < b.max)
})

test('a blocked channel cannot root on a later pulse or suppress an unrelated normal attack', () => {
  const a = fighter(0, 0, 'phase')
  const b = fighter(5, 250, 'grim-exe')
  fire(b, a, 'alternative', 0)
  fire(a, b, 'secondary', 0)
  advance(a, 0, 2.5)
  assert.equal(b.hp, b.max)
  assert.equal(b.rootUntil, undefined)
  assert.equal(b.energyShield, null)
  basic(a, b, 2.75, noCrit)
  assert.ok(b.hp < b.max)
})

test('a shield is checked when a trap arms, before applying damage and control', () => {
  const a = fighter(0, 0, 'murdock')
  const b = fighter(5, 250, 'grim-exe')
  fire(a, b, 'primary', 0)
  fire(b, a, 'alternative', 0.125)
  advance(b, 0, 1.5)
  assert.equal(b.energyShield, null)
  assert.equal(b.hp, b.max)
  assert.equal(b.rootUntil, undefined)
})
