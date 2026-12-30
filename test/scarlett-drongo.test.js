import assert from 'node:assert/strict'
import test from 'node:test'
import { applyControl } from '../cc.js'
import { canDisplace } from '../position.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

function target(x, index = 5, hero = 'murdock') {
  const b = fighter(index, x, hero)
  b.stats.physicalArmor = 0
  return b
}

test('Swan Song catches the first hero, protects the backflip and hits the landing area after restraint', () => {
  const a = fighter(0, 0, 'scarlett', { items: ['greatsword'] })
  const aim = target(960)
  const caught = target(360, 6)
  const outside = target(961, 7)
  fire(a, aim, 'ultimate', 0, [a], [aim, caught, outside])
  close(caught.restrainUntil, 1.4)
  close(aim.ccUntil, 0)
  close(aim.slow, 0.65)
  close(aim.slowUntil, 1)
  assert.ok(!outside.slowUntil)
  close(a.airborne, 1.4)
  close(a.immuneUntil, 1.4)
  assert.equal(applyControl(aim, a, { stun: 1 }, 0.25), false)
  const hook = fighter(8, 400, 'riktor')
  fire(hook, a, 'alternative', 0.5)
  advance(hook, 0.5, 0.625)
  assert.ok(a.hp < a.max)
  close(a.x, 0)
  close(a.airborne, 1.4)
  advance(a, 0, 1.375)
  close(a.damage, 0)
  advance(a, 1.375, 1.5)
  close(a.x, 360)
  for (const x of [caught, aim]) close(x.max - x.hp, 360 + 30)
  close(outside.hp, outside.max)
  assert.ok(canDisplace(a, 1.5))
  assert.ok(applyControl(aim, a, { stun: 1 }, 1.5))
})

test('Swan Song misses, falls short or stops on a ward without starting a backflip', () => {
  for (const result of ['miss', 'far', 'ward']) {
    const a = fighter(0, 0, 'scarlett')
    const b = target(result === 'far' ? 961 : 950)
    const ward = target(250, 6, 'grim-exe')
    fire(ward, a, 'alternative', 0)
    const enemies = result === 'ward' ? [b, ward] : [b]
    fire(a, b, 'ultimate', 0, [a], enemies, () => (result === 'miss' ? 1 : 0))
    assert.ok(!a.immuneUntil && !a.airborne)
    advance(a, 0, 1.5)
    close(a.x, 0)
    close(a.damage, 0)
    close(b.ccUntil, 0)
  }
})

test('Coup de Grâce uses the marked hero’s death location and never heals an ordinary cast', () => {
  for (const lethal of [true, false]) {
    const a = fighter(0, 0, 'scarlett', { augment: 'coup-de-grace' })
    const ally = target(400, 1)
    const b = target(400)
    if (lethal) b.hp = 50
    a.hp -= 1200
    ally.hp -= 1200
    fire(a, b, 'ultimate', 0, [a, ally])
    advance(a, 0, 1.5)
    close(a.healing, 0)
    advance(a, 1.5, 2.5)
    close(ally.max - ally.hp, lethal ? 1000 : 1200)
    ally.x += 601
    advance(a, 2.5, 7)
    close(ally.max - ally.hp, lethal ? 1000 : 1200)
    close(a.max - a.hp, lethal ? 200 : 1200)
  }
})

test('Ashen Vow checks distance at the end of its interruptible windup', () => {
  for (const interrupted of [true, false]) {
    const a = fighter(0, 0, 'scarlett')
    const b = target(200)
    const escaping = target(450, 6)
    fire(a, b, 'primary', 0, [a], [b, escaping])
    advance(a, 0, 0.125)
    close(a.damage, 0)
    b.x = 560
    escaping.x = 561
    if (interrupted) applyControl(b, a, { stun: 0.05 }, 0.125)
    advance(a, 0.125, 0.25)
    close(a.damage, interrupted ? 0 : 150 + 125)
    assert.equal(a.cindaraUntil === 4.25, !interrupted)
    assert.equal(b.slowUntil === 1.75, !interrupted)
    close(escaping.hp, escaping.max)
  }
})

test('Shrapnel Cannon hits a forward cone and recoils even on the ground, with one tick of CC immunity', () => {
  const a = fighter(0, 0, 'drongo', { items: ['greatsword'] })
  a.debuff.ground = true
  const b = target(1550)
  const inside = target(400, 6)
  inside.y = 100
  const far = target(1551, 7)
  const behind = target(-200, 8)
  const outside = target(400, 9)
  outside.y = 450
  fire(a, b, 'ultimate', 0, [a], [b, inside, far, behind, outside])
  close(a.x, -800)
  close(b.x, 1850)
  assert.ok(inside.x > 400 && inside.y > 100)
  for (const x of [b, inside]) {
    close(x.max - x.hp, 400 + 1.15 * 30)
    close(x.rend, 0.3)
    close(x.rendUntil, 4)
  }
  for (const x of [far, behind, outside]) close(x.hp, x.max)
  assert.equal(applyControl(b, a, { stun: 0.5 }, 0), false)
  assert.equal(applyControl(b, a, { stun: 0.5 }, 0.125), true)
})

test('Shred Spree keeps its multipliers, CC immunity resists the push, and a ward stops the blast', () => {
  const a = fighter(0, 0, 'drongo', { augment: 'shred-spree' })
  const immune = target(800)
  immune.immuneUntil = 1
  const ward = target(250, 6, 'grim-exe')
  fire(ward, a, 'alternative', 0)
  fire(a, immune, 'ultimate', 0, [a], [immune, ward])
  close(immune.x, 800)
  close(ward.x, 250)
  close(immune.max - immune.hp, 0.5 * 400)
  close(ward.hp, ward.max)
  close(a.cd.ultimate, 0.2 * 105)
  close(spell(a, 'ultimate').rows[0].value, 0.5 * 400)
})

test('A missed blast still recoils on the chosen bearing and leaves longer CC immunity intact', () => {
  const a = fighter(0, 0, 'drongo')
  a.immuneUntil = 2
  const b = target(0)
  b.y = 500
  fire(a, b, 'ultimate', 0, [a], [b], () => 1)
  close(a.x, 0)
  close(a.y, -800)
  close(a.immuneUntil, 2)
  close(a.damage, 0)
  close(b.y, 500)
})
