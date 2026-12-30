import { strict as assert } from 'node:assert'
import test from 'node:test'
import { basic, upkeep } from '../combat-effects.js'
import { supportFence, supportReduction, supportSpeed } from '../hero-support.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

const enemy = (x = 200) => fighter(5, x, 'murdock')
const shot = (a, b, t) => basic(a, b, t, () => 1, [b])

test('Sparrow Hail builds per-enemy Relentless and stops hitting when a target leaves', () => {
  const a = fighter(0, 0, 'sparrow'),
    b = enemy(),
    c = fighter(6, 250, 'dekker')
  fire(a, b, 'primary', 0, [a], [b, c])
  assert.equal(a.damage, 0)
  advance(a, 0, 1)
  c.x = 1400
  advance(a, 1, 2.5)
  assert.equal(a.relentless.get(b).stacks, 8)
  assert.equal(a.relentless.get(c).stacks, 3)
  shot(a, c, 4)
  assert.equal(a.relentless.get(c).stacks, 1)
})

test('Sparrow reappears with attack speed and grants an extra stack on her second consecutive attack', () => {
  const a = fighter(0, 0, 'sparrow'),
    b = enemy()
  fire(a, b, 'secondary', 0)
  close(a.hidden, 1.5)
  advance(a, 0, 1.5)
  close(a.haste, 45)
  shot(a, b, 1.5)
  shot(a, b, 2.5)
  assert.equal(a.relentless.get(b).stacks, 3)
})

test('Terra earns empowered root after cleansing and can spend five more stacks on a third axe strike', () => {
  const a = fighter(0, 0, 'terra'),
    b = enemy()
  a.ccUntil = 1
  fire(a, b, 'ultimate', 0)
  close(a.ccUntil, 0)
  assert.equal(a.hersir, 5)
  fire(a, b, 'secondary', 1)
  close(b.rootUntil, 2.5)
  close(b.rend, 0.3)
  assert.equal(a.hersir, 1)
  a.hersir = 5
  fire(a, b, 'primary', 2)
  advance(a, 2, 2.75)
  close(a.cd.primary, 2 + 0.7 * spell(a, 'primary').cooldown)
})

test('The Fey traps multiple targets after the delay and refunds mana on consecutive Nettles hits', () => {
  const a = fighter(0, 0, 'the-fey'),
    b = enemy(),
    c = fighter(6, 300, 'muriel')
  fire(a, b, 'ultimate', 0, [a], [b, c])
  c.x = 800
  advance(c, 0, 1)
  assert.equal(c.x, b.x)
  close(c.ccUntil, 2.25)
  const mana = a.mana
  fire(a, b, 'secondary', 1)
  close(a.mana, mana - 36)
  const health = b.hp
  fire(a, b, 'secondary', 4)
  close(a.mana, mana - 72)
  close(health - b.hp, 220 * 1.2)
})

test('Rank-one Harvest Nettles spends 40 on a miss and refunds 16 once on a lethal hero hit', () => {
  const a = fighter(0, 0, 'the-fey', { level: 1, ranks: { secondary: 1 } })
  const b = enemy()
  a.mana = 80
  fire(a, b, 'secondary', 0, [a], [b], () => 1)
  close(a.mana, 40)
  b.hp = 1
  fire(a, b, 'secondary', 5)
  close(b.hp, 0)
  close(a.mana, 16)
})

test('TwinBlast fires piercing rounds and refunds Rocket Dash on successful hits', () => {
  const a = fighter(0, 0, 'twinblast'),
    b = enemy(1100),
    c = fighter(6, 600, 'muriel')
  fire(a, b, 'secondary', 0)
  fire(a, b, 'primary', 1, [a], [b, c])
  const ready = a.cd.secondary
  advance(a, 1, 1.25)
  assert.ok(a.cd.secondary < ready && b.hp < b.max && c.hp < c.max)
  fire(a, b, 'alternative', 2)
  close(a.cd.alternative, 2)
  fire(a, b, 'alternative', 3)
  close(a.cd.alternative, 2 + spell(a, 'alternative').cooldown)
})

test('Lilith responds to Crimson Sigil and Bloodbound on one shared timer, never Rupture', () => {
  const a = fighter(0, 0, 'valmont')
  const b = enemy()
  b.stats.physicalArmor = 0
  shot(a, b, 0)
  close(a.damage, 117 + 44)
  fire(a, b, 'secondary', 0.125)
  close(a.damage, 117 + 44 + 150)
  shot(a, b, 1)
  close(a.damage, 2 * (117 + 44) + 150)

  const c = fighter(0, 0, 'valmont')
  fire(c, b, 'primary', 0)
  advance(c, 0, 1)
  close(c.damage, 5 * 52)
  fire(c, b, 'secondary', 1)
  close(c.damage, 5 * 52 + 150 + 44)
})

test('Valmont tethers the enemy, steals attack speed and loses the bind when stunned', () => {
  const a = fighter(0, 0, 'valmont'),
    b = enemy()
  fire(a, b, 'alternative', 0)
  assert.ok(supportSpeed(a, 0) > 1 && supportSpeed(b, 0) < 1 && b.debuff.ground)
  advance(a, 0, 1)
  close(a.damage, 80)
  a.ccUntil = 2
  advance(a, 1, 3)
  close(a.damage, 80)
  close(supportSpeed(a, 2), 1)
  assert.ok(!b.debuff.ground)
})

test('Valmont pays escalating mana for successive bat swarms, with healing for every hero struck', () => {
  const a = fighter(0, 0, 'valmont'),
    b = enemy(),
    c = fighter(6, 700, 'muriel')
  a.hp -= 500
  const mana = a.mana
  fire(a, b, 'ultimate', 0, [a], [b, c])
  advance(a, 0, 1)
  close(a.mana, mana - 15 - 20)
  close(a.healing, 4 * 52)
})

test('Wraith consumes a mark only once, refunds resources and rewinds a moving target', () => {
  const a = fighter(0, 0, 'wraith'),
    b = enemy()
  fire(a, b, 'primary', 0)
  const mana = a.mana
  fire(a, b, 'alternative', 0.75)
  close(a.mana, mana - 0.65 * spell(a, 'alternative').cost)
  close(a.cd.alternative, 0.75 + 0.25 * spell(a, 'alternative').cooldown)
  assert.ok(!a.nanites.has(b))
  upkeep(b, 0, 0.125)
  b.x = 700
  advance(b, 0, 2)
  fire(a, b, 'ultimate', 2)
  b.x = 1100
  advance(a, 2, 3.5)
  close(b.x, 200)
})

test('Yin gains stacks on entry and distinguishes a reflected ranged basic from a halted one', () => {
  const a = fighter(0, 0, 'yin'),
    b = enemy(1200)
  fire(a, b, 'primary', 0)
  close(a.x, b.x)
  assert.equal(a.storm, 2)
  fire(a, b, 'alternative', 1)
  const before = b.hp
  shot(b, a, 1.25)
  assert.ok(b.hp < before)
  close(a.hp, a.max)
  fire(a, b, 'ultimate', 2)
  const after = b.hp
  shot(b, a, 3)
  close(b.hp, after)
  close(a.hp, a.max)
  shot(b, a, 7)
  assert.ok(a.hp < a.max)
})

test('Zarus guards while charging, then stuns and confines an enemy in the Coliseum', () => {
  const a = fighter(0, 0, 'zarus'),
    b = enemy()
  fire(a, b, 'primary', 0)
  close(supportReduction(a, 1), 0.25)
  advance(a, 0, 1.5)
  close(supportReduction(a, 1.5), 1)
  close(b.ccUntil, 2.7)
  fire(a, b, 'ultimate', 2)
  assert.equal(a.gladiator, 8)
  b.x = 1800
  supportFence(b, 4)
  close(b.x, 1040)
  b.x = 1800
  supportFence(b, 6)
  close(b.x, 1800)
})
