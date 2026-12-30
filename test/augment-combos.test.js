import { strict as assert } from 'node:assert'
import test from 'node:test'
import { basic } from '../combat-effects.js'
import { heroSpeed } from '../hero-events.js'
import { supportReduction, supportSpeed } from '../hero-support.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

const withAugment = (name, augment) => fighter(0, 0, name, { augment })
const enemy = (x = 200) => fighter(5, x, 'murdock')
test('Undertow refunds Narcosis and pulls while suspended. Gloom reaches targets outside the original bubble', () => {
  const a = withAugment('ikra', 'undertow'),
    b = enemy(900)
  fire(a, b, 'primary', 0)
  advance(a, 0, 1)
  close(a.cd.primary, spell(a, 'primary').cooldown - 1.5)
  assert.ok(b.x < 900)
  const g = withAugment('ikra', 'the-gloom')
  b.x = 0
  fire(g, b, 'secondary', 0)
  assert.ok(g.hidden > 0)
  b.x = 620
  assert.equal(g.pop(b, 0.5), false)
  assert.equal(g.pop(b, 3), true)
})
test('Relentless Hunt adds critical strikes. Last Winter protects on landing', () => {
  const a = withAugment('kaelen', 'relentless-hunt'),
    b = enemy(),
    c = withAugment('kaelen', 'last-winter')
  a.stats.attackSpeed = 200
  a.stats.critChance = 100
  b.max = b.hp = 10000
  b.stats.physicalArmor = 0
  fire(a, b, 'primary', 0)
  advance(a, 0, 3.5)
  close(a.damage, 24 * spell(a, 'primary').rows[0].value * 1.5 + 7 * 40)
  fire(c, b, 'ultimate', 0)
  advance(c, 0, 1.5)
  close(c.shields[0].amount, c.max * 0.11)
})
test('Lenore refreshes Nevermore, Ghost hides Neon and Netherward shields Renna', () => {
  const a = withAugment('kira', 'lenore'),
    b = enemy(),
    n = withAugment('neon', 'ghost-in-the-machine'),
    r = withAugment('renna', 'netherward')
  a.ravenAt = 10
  fire(a, b, 'secondary', 1)
  close(a.ravenAt, 1)
  fire(n, b, 'alternative', 1)
  close(n.hidden, 2)
  fire(r, b, 'alternative', 1)
  close(r.shields[0].amount, 40)
  close(r.shields[0].until, 3)
})
test('Rampage augments alter impact damage, cooldowns and vulnerability independently', () => {
  const a = withAugment('rampage', 'rock-awe'),
    b = enemy(4000),
    c = withAugment('rampage', 'the-rumbling'),
    d = withAugment('rampage', 'tiny-titan')
  fire(a, b, 'primary', 0)
  close(a.damage, 2 * (240 + 0.6 * 0.025 * a.max))
  b.x = 200
  fire(c, b, 'secondary', 0)
  advance(c, 0, 0.5)
  close(c.cd.secondary, 0.5)
  fire(d, b, 'ultimate', 0)
  close(supportSpeed(d, 1), 1.3)
  close(supportReduction(d, 1), 1.45)
  close(supportReduction(d, 10), 1)
})
test('Grim Harvest executes a surviving wounded target and Encore resets on wolf damage', () => {
  const a = withAugment('sevarog', 'grim-harvest'),
    b = enemy()
  b.max = 10000
  b.hp = 500
  fire(a, b, 'primary', 0)
  close(b.hp, 0)
  const c = withAugment('shinbi', 'encore'),
    d = enemy()
  c.track = 8
  c.trackUntil = 6
  c.tracked = new Map([[d, 6]])
  d.hp = 1
  fire(c, d, 'ultimate', 0)
  advance(c, 0, 0.25)
  close(c.cd.ultimate, 0.25)
})
test('Terminal Treatment scales with missing health and Heal Matrix gives a second Infuse', () => {
  const a = withAugment('zinx', 'terminal-treatment'),
    b = enemy(),
    c = withAugment('zinx', 'heal-matrix')
  b.hp = b.max / 2
  basic(a, b, 0, () => 1)
  close(b.burns[0].dps, (42.6 * (1 + 0.25 * (1 - b.hp / b.max))) / 3)
  a.hp -= 800
  fire(c, b, 'alternative', 1, [c, a])
  close(c.cd.alternative, 1)
  fire(c, b, 'alternative', 2, [c, a])
  close(c.cd.alternative, 1 + spell(c, 'alternative').cooldown)
})
test('Devastating Bombs applies the isolated bonus exactly once, including a manual stat override', () => {
  for (const manual of [0, 1]) {
    const a = fighter(0, 0, 'lt-belica', {
      augment: 'devastating-bombs',
      conditions: { 'augment-lt-belica-devastating-bombs-active': manual },
    })
    // Renaming the augment must not award the isolated bonus twice.
    const bomb = a.spells.find((s) => s.slot === 'alternative')
    for (const factor of bomb.rows[0].factors ?? []) factor.name = 'Renamed bonus'
    const b = enemy()
    fire(a, b, 'alternative', 0)
    advance(a, 0, 0.875)
    close(a.damage, 0)
    advance(a, 0.875, 1)
    close(a.damage, 255 * 1.15)
  }
})
test('Mourn cleaves the front line, heals once and shortens the remaining cooldown per cast', () => {
  const a = withAugment('mourn', 'nightmare-extractor'),
    b = enemy(),
    near = fighter(6, 180, 'murdock'),
    back = fighter(7, -100, 'murdock')
  close(heroSpeed(a, 0), 24)
  a.hp -= 500
  basic(a, b, 0, () => 1, [b, near, back])
  close(a.healing, 0.06 * a.max)
  close(near.hp, b.hp)
  close(back.hp, back.max)
  close(a.extractAt, 8.9)
  close(heroSpeed(a, 1), 0)
  fire(a, b, 'primary', 1)
  close(a.extractAt, 1 + 7.9 * 0.8)
  fire(a, b, 'alternative', 2)
  close(a.extractAt, 2 + (1 + 7.9 * 0.8 - 2) * 0.8)
  const normal = b.hp
  basic(a, b, 4.5, () => 1, [b])
  const raw = normal - b.hp
  const before = b.hp
  basic(a, b, 6.5, () => 1, [b])
  close(before - b.hp, raw + 156)
})
test('Colossal Blow uses a 120-degree cone and Gravebreaker scales by recorded Souls only', () => {
  for (const souls of [0, 39, 40, 80, 120, 160, 200]) {
    const a = fighter(0, 0, 'sevarog', { augment: 'gravebreaker', conditions: { souls } })
    a.souls = 999
    const b = enemy(),
      other = fighter(6, 160, 'murdock'),
      behind = fighter(7, -200, 'murdock'),
      far = enemy(426)
    other.y = 150
    fire(a, b, 'ultimate', 0, [a], [b, other, behind, far])
    const shift = 425 * (1.15 + 0.35 * Math.min(4, Math.floor(souls / 40)))
    close(b.x, 200 + shift)
    close(other.x, 160 + shift)
    close(other.y, 150)
    close(behind.hp, behind.max)
    close(far.hp, far.max)
  }
  const a = fighter(0, 0, 'sevarog'),
    b = enemy()
  fire(a, b, 'ultimate', 0)
  close(b.x, 625)
})
test('Tier three Siphon doubles only Sevarog’s gain and returns both health changes after 15s', () => {
  const a = fighter(0, 0, 'sevarog', { conditions: { souls: 120 } }),
    b = enemy(),
    start = a.max,
    target = b.max
  fire(a, b, 'primary', 0)
  close(a.max, start + 0.052 * target)
  close(b.max, 0.974 * target)
  advance(a, 0, 15)
  advance(b, 0, 15)
  close(a.max, start)
  close(b.max, target)
})
