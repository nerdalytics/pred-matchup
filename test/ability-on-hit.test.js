import assert from 'node:assert/strict'
import test from 'node:test'
import { basic } from '../combat-effects.js'
import { skirmish } from '../fight.js'
import { fightSettings } from '../match.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

function target(index = 5) {
  const b = fighter(index, 100, 'murdock')
  b.max = b.hp = b.stats.health = 12000
  b.stats.physicalArmor = 0
  return b
}

const pair = ['ashbringer', 'solaris']

test('Mercy shares one crit roll with Solarblade and Chrono Strikes, without an extra basic attack', () => {
  for (const crit of [false, true]) {
    const a = fighter(0, 0, 'kira', { items: pair })
    const b = target()
    a.hp -= 500
    a.ravenAt = 10
    a.cd = { primary: 12, secondary: 22, ultimate: 32 }
    const mercy = spell(a, 'alternative')
    // Hit on both rolls. These items give 40% crit, 95 power and 20 haste.
    fire(a, b, 'alternative', 2, [a], [b], () => (crit ? 0.1 : 0.7))
    const remaining = crit ? 0.88 : 0.92
    close(a.cd.alternative, 2 + (4.5 / 1.2) * remaining)
    close(a.cd.primary, 2 + 10 * remaining)
    close(a.cd.secondary, 2 + 20 * remaining)
    close(a.cd.ultimate, 32)
    const multiplier = crit ? 1.5 : 1
    // Mercy adds three Vengeance stacks before the on-hit damage lands.
    const solar = (45 + 0.35 * 95) * multiplier * (1 + 3 * 0.0075)
    close(a.healing, solar / 2)
    close(a.damage, mercy.rows[0].value * (crit ? 1.325 : 1) + solar)
    assert.equal(a.shots, 0)
    close(a.bladeReady, 3.5)
  }
})

test('a missed Mercy still primes Solaris but the refund waits for a successful hit', () => {
  const a = fighter(0, 0, 'kira', { items: pair })
  const b = target()
  a.ravenAt = 10
  a.hp -= 500
  fire(a, b, 'alternative', 0, [a], [b], () => 0.99)
  close(a.cd.alternative, 3.75)
  close(a.healing, 0)
  close(a.bladeUntil, 4)
  basic(a, b, 0.25, () => 0, [b])
  close(a.cd.alternative, 0.25 + 3.5 * 0.88)
  close(a.bladeReady, 1.75)
  const healing = a.healing
  assert.ok(healing > 0)
  fire(a, b, 'primary', 1)
  basic(a, b, 1.75, () => 0, [b])
  close(a.healing, healing)
  fire(a, b, 'secondary', 2)
  basic(a, b, 2.25, () => 0, [b])
  assert.ok(a.healing > healing)
})

test('Ashbringer refunds only once per cast across enemies and delayed hits', () => {
  const b = target(),
    c = target(6)
  const a = fighter(0, 0, 'grux', { items: ['ashbringer'] })
  a.cd.primary = 10
  fire(a, b, 'alternative', 0, [a], [b, c])
  close(a.cd.primary, 9.2)
  const twin = fighter(0, 0, 'twinblast', { items: ['ashbringer'] })
  twin.cd.alternative = 10
  fire(twin, b, 'primary', 0)
  advance(twin, 0, 0.25)
  close(twin.cd.alternative, 0.125 + (10 - 0.125) * (1 - 0.08 * 0.75))
  const before = twin.cd.alternative
  basic(twin, b, 0.5, () => 0, [b])
  // The empowered basic is a new hit. Its three bullets share one refund.
  close(twin.cd.alternative, 0.5 + (before - 0.5) * (1 - 0.12 * 0.6))
})

test('a critical Inner Fire volley spends one reduced-strength refund for the entire channel', () => {
  const a = fighter(0, 0, 'sparrow', { items: ['ashbringer'] })
  const b = target()
  a.cd.primary = 10
  fire(a, b, 'ultimate', 0)
  advance(a, 0, 3.5)
  close(a.cd.primary, 0.25 + 9.75 * (1 - 0.12 * 0.3))
})

test('more Mercy casts produce more Solarblade damage and healing during the same fight', () => {
  // Keep the stat lines, aim, seed and clock identical. Toggle only the two
  // passive effects so that extra casts cannot come from added haste.
  function run(items) {
    const a = fighter(0, 0, 'kira', { items: pair, hp: 30 })
    a.stats.critChance = 100
    a.p.items = items
    a.spells = [spell(a, 'alternative')]
    const b = target()
    b.spells = []
    const fight = fightSettings({ seconds: 7, sides: [{ aim: 100, blink: 'off' }, { blink: 'off' }] })
    return skirmish([a, b], fight, 7).ours
  }
  const both = run(pair),
    solar = run(['solaris']),
    ash = run(['ashbringer']),
    neither = run([])
  assert.equal(solar.casts, 2)
  assert.equal(both.casts, 3)
  assert.equal(both.shots, solar.shots)
  assert.ok(both.healing > solar.healing)
  assert.ok(both.damage - ash.damage > solar.damage - neither.damage)
  assert.equal(ash.casts, both.casts)
  assert.equal(ash.healing, 0)
})

test('Kira keeps shooting and casting Mercy if nobody is in Purge range', () => {
  function run(ultimate, seed) {
    const a = fighter(0, 0, 'kira', { items: pair })
    a.spells = a.spells.filter((s) => s.slot === 'alternative' || (ultimate && s.slot === 'ultimate'))
    const b = target()
    b.spells = []
    a.stats.movementSpeed = b.stats.movementSpeed = 0
    const fight = fightSettings({ seconds: 7, sides: [{ aim: 100, blink: 'off' }, { blink: 'off' }] })
    return skirmish([a, b], fight, seed).ours
  }
  // With movement disabled these seeded formations stay at 1160 and 361 units.
  assert.deepEqual(run(true, 2), run(false, 2))
  assert.ok(run(true, 1).shots < run(false, 1).shots)
})

test('Alternate Reality boosts Knock, Knock! exactly once, including Mystic Marksman', () => {
  for (const id of ['alternator', 'alternata']) {
    for (const augment of ['', 'mystic-marksman']) {
      const a = fighter(0, 0, 'wraith', { items: [id], augment })
      const b = target()
      const shot = spell(a, 'alternative').rows[0]
      assert.equal(shot.kind, augment ? 'magical' : 'physical')
      close(shot.factor, 1.15)
      close(spell(a, 'primary').rows[0].factor, 1)
      fire(a, b, 'alternative', 0)
      close(a.damage, shot.raw * 1.15)
      assert.equal(a.shots, 0)
    }
  }
})
