import { strict as assert } from 'node:assert'
import test from 'node:test'
import { applyControl, cleanse } from '../cc.js'
import { attackInterval, basic, upkeep } from '../combat-effects.js'
import { fighter as actor, close, spell, fire as use } from '../qa/fight-fixture.js'

function fighter(x = 0, options = {}) {
  const a = actor(0, x, 'khaimera', options)
  a.stats.physicalArmor = 0
  a.stats.healthRegen = a.base.healthRegen
  return a
}
const fire = (a, b, slot, t = 0, enemies = [b], aim = 1) => use(a, b, slot, t, [a], enemies, () => 1 - aim)
const strike = (a, b, t, enemies = [b]) => basic(a, b, t, () => 0.99, enemies)

test('Unleash replaces five successful basic attacks, cleaves once and then starts its cooldown', () => {
  const a = fighter(0, { items: ['mutilator'] })
  const b = fighter(150)
  const near = fighter(250)
  const far = fighter(800)
  const normal = attackInterval(a, 0)
  fire(a, b, 'primary')
  assert.equal(a.damage, 0)
  assert.equal(attackInterval(a, 0), 1 / 3)
  strike(a, b, 0, [b, near, far])
  const empowered = 0.7 * a.stats.physicalPower
  close(b.max - b.hp, empowered + 0.0065 * b.max)
  close(near.max - near.hp, 0.75 * empowered)
  assert.equal(far.hp, far.max)
  assert.equal(a.rage, 4)
  for (let i = 1; i <= 4; i++) strike(a, b, i / 3)
  assert.equal(a.rage, 20)
  assert.deepEqual([...a.interactions], ['Unleash used all hits'])
  close(a.cd.primary, 4 / 3 + spell(a, 'primary').cooldown)
  close(attackInterval(a, 1.5), normal)
  const hp = b.hp
  strike(a, b, 2)
  close(hp - b.hp, a.basics[0].value + 0.01 * b.max)
})

test('Unleash grants extra attacks for magical power but expires after three seconds', () => {
  const a = fighter(0, { items: ['world-breaker'] })
  const b = fighter(100)
  fire(a, b, 'primary')
  assert.equal(a.unleash.left, 7)
  strike(a, b, 0)
  upkeep(a, 1, 1)
  assert.equal(a.cd.primary, 3 + spell(a, 'primary').cooldown)
  assert.equal(attackInterval(a, 2.875), 1 / 3)
  assert.ok(attackInterval(a, 3) > 1 / 3)
  const hp = b.hp
  strike(a, b, 3)
  close(hp - b.hp, a.basics[0].value)
})

test('Ambush closes distance through a ward, scales from missing health and respects slow immunity', () => {
  const a = fighter()
  const b = fighter(1000)
  b.hp = b.max / 2
  const warded = fighter(500, { items: ['mesmer'] })
  fire(a, warded, 'alternative', 0)
  assert.equal(a.x, warded.x)
  assert.equal(warded.veilReady, 60)
  assert.equal(a.damage, 0)
  assert.ok(!a.rage)
  fire(a, b, 'alternative', 1, [b], 0)
  close(a.damage, 195 * 1.5)
  assert.equal(a.x, b.x)
  assert.equal(a.rage, 15)
  assert.equal(b.slowUntil, 2.5)
  assert.equal(b.slow, 0.45)
  const immune = fighter(1000)
  immune.immuneUntil = 3
  fire(a, immune, 'alternative', 2)
  assert.equal(immune.slowUntil, undefined)
  close(immune.max - immune.hp, 195)
})

test('Rage advances running cooldowns, heals, caps at 100 and decays after 2.5 seconds of inactivity', () => {
  const a = fighter()
  const b = fighter()
  a.hp = 500
  a.rage = 99
  strike(a, b, 0)
  assert.equal(a.rage, 100)
  assert.deepEqual([...a.interactions], ['Rage reached 50'])
  a.cd = { primary: 10, ultimate: 90, secondary: 0 }
  upkeep(a, 1, 1)
  close(a.healing, a.stats.healthRegen + 154)
  close(a.cd.primary, 9.5)
  close(a.cd.ultimate, 89.5)
  close(a.cd.secondary, 0)
  a.haltedUntil = 2
  upkeep(a, 2, 1)
  close(a.cd.primary, 9.5)
  upkeep(a, 2.5, 0.5)
  assert.equal(a.rage, 100)
  upkeep(a, 3.5, 1)
  assert.equal(a.rage, 75)
  upkeep(a, 6.5, 3)
  assert.equal(a.rage, 0)
})

test('Invigorate cleanses before healing and includes only the added regeneration from Rage and active buffs', () => {
  const a = fighter(0, { level: 10, augment: 'lane-lurker', items: ['world-breaker'] })
  const b = fighter()
  strike(a, b, 0)
  a.hp = 1
  a.blight = a.ccUntil = a.slowUntil = 2
  a.buff.regen = 10
  fire(a, b, 'secondary', 1)
  const perRage = (0.56 + 0.003 * a.stats.magicalPower) * 0.85
  close(a.healing, 0.05 * a.max + 4 * (a.stats.healthRegen + 10 + 4 * perRage))
  assert.equal(a.ccUntil, 0)
  assert.equal(a.slowUntil, 0)
  assert.equal(a.immuneUntil, 1.25)
})

test('Cull grants Rage once per hero in front, distributes six hits and resists control while the victim can cleanse', () => {
  const a = fighter(0, { eternal: 'knell' })
  const b = fighter(200)
  const near = fighter(200)
  near.y = 100
  const rear = fighter(-150)
  const far = fighter(600)
  fire(a, b, 'ultimate', 0, [b, near, rear, far])
  assert.equal(a.rage, 40)
  assert.equal(b.ccUntil, 1.5)
  assert.equal(near.ccUntil, 1.5)
  assert.equal(rear.ccUntil, 0)
  assert.equal(far.ccUntil, 0)
  for (let i = 1; i <= 6; i++) {
    upkeep(a, i / 4, 0.25)
    close(b.max - b.hp, 100 * i)
  }
  assert.equal(b.rustStacks, 1)
  assert.equal(b.slow, 0.25)
  assert.equal(b.slowUntil, 3)
  assert.equal(a.rage, 40)
  const caster = fighter()
  const target = fighter(100)
  fire(caster, target, 'ultimate')
  upkeep(caster, 0.25, 0.25)
  cleanse(target, 0.25)
  applyControl(target, caster, { stun: 1 }, 0.25)
  close(caster.ccUntil, 0)
  upkeep(caster, 1.5, 1.25)
  close(caster.damage, 600)
  close(target.ccUntil, 0)
  applyControl(target, caster, { stun: 1 }, 1.5)
  close(caster.ccUntil, 2.5)
})

test('Cull after a leap still faces the enemy side and loses hits when a target escapes', () => {
  const a = fighter(1000)
  a.side = 1
  const b = fighter(100)
  const left = fighter(-100)
  const right = fighter(400)
  fire(a, b, 'alternative')
  fire(a, b, 'ultimate', 1, [b, left, right])
  assert.equal(a.rage, 55)
  assert.equal(left.ccUntil, 2.5)
  assert.equal(right.ccUntil, 0)
  upkeep(a, 1.25, 0.25)
  left.x = -900
  upkeep(a, 2.5, 0.25)
  close(left.max - left.hp, 100)
  assert.equal(left.slowUntil, undefined)
  close(b.max - b.hp, 195 + 600)
})
