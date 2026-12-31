import assert from 'node:assert/strict'
import test from 'node:test'
import { basic } from '../combat-effects.js'
import { keepDistance } from '../combat-movement.js'
import { itemJump, itemMovement } from '../fight-items.js'
import { profileFor } from '../fight-profile.js'
import { shoot, skirmish } from '../fight.js'
import { controls } from '../loadout.js'
import { fightSettings, player } from '../match-rules.js'
import { elevated, formation, gap, moveTo, travel } from '../position.js'
import { advance, close, db, fighter, fire } from '../qa/fight-fixture.js'

const empty = { momentum: 0, tremor: 0, zeroG: 0 }
const boots = ['gaia-greaves', 'galaxy-greaves']
const marksman = (items, conditions = empty) => fighter(0, 0, 'murdock', { items, conditions })
const hit = (a, b, t = 0, enemies = [b]) => basic(a, b, t, () => 1, enemies)

test('only owned time and travel pools start ready, with one control for shared Momentum', () => {
  const items = ['lightning-hawk', 'storm-breaker', ...boots, 'solstice', 'tainted-scepter']
  const a = marksman(items, {})
  const pools = { momentum: 100, tremor: 100, zeroG: 100, pendulum: 100, malice: 15 }
  const fields = controls(db, a.p).filter((f) => f.id in pools)
  assert.equal(fields.length, 5)
  for (const { id, max, initial } of fields) {
    assert.equal(max, pools[id])
    assert.equal(initial, max)
    assert.equal(a[id], max)
  }
  assert.deepEqual(a.p.conditions, {})
  const b = marksman(['lunaria', 'lifecore'])
  travel(b, a, -1000)
  for (const id of Object.keys(pools)) assert.equal(b[id], undefined)
  assert.equal(b.wisp ?? 0, 0)
  assert.equal(b.incandescence ?? 0, 0)
})

test('walking, retreat and attacks add once to shared Momentum and discharge both riders', () => {
  const a = marksman(['lightning-hawk', 'storm-breaker'])
  const b = fighter(5, 600, 'steel')
  const c = fighter(6, 650, 'steel')
  // Smaller steps keep fractional charges and reaching the target clips the last step.
  for (let n = 0; n < 8; n++) travel(a, b, 83)
  close(a.momentum, 60)
  travel(a, b, 700)
  close(a.momentum, 60)
  hit(a, b, 0, [b, c])
  close(a.momentum, 72)
  assert.equal(b.slowUntil, undefined)
  close(c.hp, c.max)
  travel(a, b, -280)
  close(a.momentum, 100)
  hit(a, b, 1, [b, c])
  close(a.momentum, 12)
  close(b.slowUntil, 1.75)
  assert.ok(c.hp < c.max)
  assert.equal(a.p.conditions.momentum, 0)
})

test('fractional travel plus a full hit reaches exactly 100 and empowers the next attack', () => {
  const a = marksman(['lightning-hawk'])
  const b = fighter(5, 880, 'steel')
  for (let n = 0; n < 80; n++) travel(a, b, 11)
  hit(a, b)
  assert.equal(a.momentum, 100)
  assert.equal(b.slowUntil, undefined)
  hit(a, b, 1)
  assert.equal(b.slowUntil, 1.75)
  assert.equal(a.momentum, 12)
})

test('Tremor spends partial charges on contact and recharges separately from attack effects', () => {
  const a = marksman(['rapid-rapier', ...boots])
  const b = fighter(5, 500, 'steel')
  travel(a, b, 900)
  close(itemMovement(a, 0), 1.07 + 20 / a.stats.movementSpeed)
  hit(a, b)
  close(a.tremor, 0)
  close(a.momentum, 62)
  close(a.zeroG, 50)
  travel(a, b, -3000)
  close(a.tremor, 100)
  close(a.momentum, 100)
  close(a.zeroG, 100)
  b.hp = 1
  hit(a, b, 1)
  close(a.tremor, 0)
  close(a.zeroG, 100)
})

test('kiting charges the distance covered away from a different melee threat', () => {
  const a = marksman(['omen'])
  const b = fighter(5, 700, 'murdock')
  const threat = fighter(6, 100, 'grux')
  threat.y = 100
  a.foes = [b, threat]
  a.settings = { kite: true }
  keepDistance(a, b, 1000, 80, 0)
  close(gap(a, { x: 0, y: 0 }), 80)
  close(a.momentum, 8)
})

test('a dash or leap charges the actual path once, including delayed landings and multi-step dashes', () => {
  for (const [hero, slot, range, distance] of [
    ['feng-mao', 'alternative', 800, 800],
    ['khaimera', 'alternative', 550, 550],
    ['serath', 'secondary', 1600, 1350],
    ['grux', 'secondary', 800, 1350],
  ]) {
    const a = fighter(0, 0, hero, { items: ['lightning-hawk'], conditions: empty })
    const b = fighter(5, range, 'steel', { items: ['omen'], conditions: empty })
    fire(a, b, slot, 0)
    if (hero === 'serath') close(a.momentum, 0)
    advance(a, 0, 0.5)
    close(a.momentum, Math.min(100, distance / 10))
    close(b.momentum, 0)
  }
})

test('a pull, setup, and pending movements during the Endgame break cannot grant charges', () => {
  const a = fighter(0, 0, 'grux')
  const b = fighter(5, 1200, 'murdock', { items: ['storm-breaker'], conditions: empty })
  fire(a, b, 'primary', 0)
  advance(a, 0, 0.75)
  close(b.x, 0)
  close(b.momentum, 0)
  b.side = 1
  formation([a, b], () => 0.5)
  close(b.momentum, 0)
  b.recovering = true
  moveTo(b, { x: 0, y: 10000 })
  travel(b, a, 3000)
  close(b.momentum, 0)
})

test('ZeroG waits for an eligible jump and can charge again without triggering a hero flight', () => {
  const a = marksman(['galaxy-greaves'])
  travel(a, { x: 990, y: 0 }, 990)
  itemJump(a, 0)
  assert.equal(a.zeroG, 99)
  assert.ok(!elevated(a, 0))
  travel(a, { x: 1000, y: 0 }, 20)
  a.debuff.ground = true
  itemJump(a, 1)
  assert.equal(a.zeroG, 100)
  a.debuff.ground = false
  itemJump(a, 2)
  assert.equal(a.zeroG, 0)
  assert.ok(elevated(a, 2.25))
  assert.ok(!elevated(a, 2.5))
  assert.equal(a.hoverUntil, undefined)
  assert.equal(a.airborne, undefined)
  travel(a, { x: 0, y: 0 }, 1000)
  assert.equal(a.zeroG, 100)
})

test('a charged evasive jump lifts the wearer beyond melee range but remains reachable by ranged shots', () => {
  const target = marksman(['galaxy-greaves'], {})
  target.settings = { jumps: true }
  const melee = fighter(5, 100, 'steel')
  const ranged = fighter(6, 800, 'murdock')
  for (const a of [melee, ranged]) Object.assign(a, { next: 0, attempts: 0, foes: [target] })
  const attack = (a, t) => shoot(a, target, t, () => 0.5, 1, [target])
  attack(melee, 0)
  assert.equal(target.zeroG, 0)
  assert.equal(melee.attempts, 0)
  attack(ranged, 0.125)
  assert.equal(ranged.shots, 1)
  attack(melee, 0.5)
  assert.equal(melee.shots, 1)
})

// Three fixed hits per bout. No walking or crits, and only the tested Blink
// can change positions during the exchange. A charged Rapier adds 30.
function stationary(momentum) {
  const a = profileFor(db, {
    ...player('murdock'),
    items: ['rapid-rapier'],
    level: 18,
    conditions: { momentum },
  })
  a.p = { ...a.p, hero: 'dummy', potion: 'none' }
  Object.assign(a.stats, {
    health: 6000,
    movementSpeed: 0,
    attackSpeed: 100,
    basicAttackTime: 2,
    physicalArmor: 0,
    critChance: 0,
  })
  a.range = 3000
  a.spells = []
  a.basics = [{ raw: 20, terms: [], factor: 1 }]
  return a
}

test('Blink contributes up to 70 charges and regrouping never resets or tops up Momentum', () => {
  const side = { blink: 'off', aim: 100, kite: false }
  function damage(momentum, blink, seed = 0, reengage = false) {
    const settings = fightSettings({ seconds: 5, sides: [{ ...side, blink }, side] })
    const a = stationary(momentum)
    const result = skirmish([a, stationary(0)], settings, seed, undefined, { reengage })
    close(a.momentum, momentum)
    return result.ours.damage
  }
  // 6 + 70 from a 700-unit Blink + two hits at 12 each = 100.
  close(damage(6, 'engage'), 90)
  close(damage(5, 'engage'), 60)
  close(damage(6, 'off'), 60)
  close(damage(6, 'engage', 1), 60) // closer opening, only 361 units to cover
  close(damage(53, 'off', 0, true), 150)
  close(damage(0, 'off', 0, true), 120)
})
