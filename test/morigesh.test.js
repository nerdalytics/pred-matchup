import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { basic, cast, upkeep } from '../combat-effects.js'
import { skirmish } from '../fight.js'
import { profileFor } from '../fight-profile.js'
import { catalog, fightSettings, player } from '../match.js'
import { approachMark, curseDuration, curseTarget, markRange, moveSwarm } from '../morigesh.js'

const data = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)))
const db = catalog(
  ...[
    'heroes',
    'items',
    'eternals',
    'strategy',
    'hero-stats',
    'item-stats',
    'abilities',
    'scaling',
    'modifiers',
    'timings',
    'blessings',
    'augments',
    'bat',
    'movement',
    'mobility',
    'recipes',
    'crest-paths',
    'combat',
  ].map(data),
)

function fighter(x = 0, options = {}) {
  const profile = profileFor(db, { ...player('morigesh'), level: 18, ...options })
  // Remove armor to check exported damage amounts without rounding.
  profile.stats.physicalArmor = 0
  profile.stats.magicalArmor = 0
  profile.stats.healthRegen = 0
  return {
    ...profile,
    x,
    y: 0,
    hp: profile.stats.health,
    max: profile.stats.health,
    mana: profile.stats.mana,
    cd: {},
    itemFactor: 1,
    damage: 0,
    healing: 0,
    resets: 0,
    shots: 0,
    plasma: 0,
    dust: 0,
    casts: 0,
    shields: [],
    burns: [],
    buffs: [],
    aion: [],
    buff: {},
    debuff: {},
  }
}
function fire(a, b, slot, t, enemies = [b], rng = () => 0) {
  cast(
    a,
    b,
    a.spells.find((s) => s.slot === slot),
    t,
    rng,
    0.8,
    [a],
    0,
    enemies,
  )
}
const close = (n, expected) => assert.ok(Math.abs(n - expected) < 1e-8, `${n} vs ${expected}`)

test('Morigesh walks into Mark range only while the spell is available', () => {
  const a = fighter()
  const b = fighter(1300)
  const cost = a.spells.find((s) => s.slot === 'alternative').cost
  for (const change of [
    { cd: { alternative: 2 } },
    { silenceUntil: 2 },
    { diveExitUntil: 2 },
    { mana: cost - 1 },
    { spells: a.spells.filter((s) => s.slot !== 'alternative') },
  ]) {
    const blocked = { ...a, ...change }
    assert.equal(approachMark(blocked, b, 1, 50), false)
    assert.equal(blocked.x, 0)
  }
  a.mana = cost
  assert.equal(approachMark(a, b, 1, 50), true)
  close(a.x, 50)
  b.x = a.x + markRange
  assert.equal(approachMark(a, b, 1.125, 50), false)
  close(a.x, 50)
})

test('Morigesh can reach a kiting Maco for Mark and Curse in duels and focused team fights', () => {
  const profile = (hero) => profileFor(db, { ...player(hero), level: 18 })
  const settings = fightSettings({ seconds: 5, sides: [{ aim: 100, blink: 'off' }, { blink: 'off' }] })
  // This opening used to leave Morigesh firing basics at about 1,295 units for the rest of the duel.
  const duel = skirmish([profile('morigesh'), profile('maco')], settings, 2, undefined, { track: 0 })
  assert.equal(duel.gear.casts.alternative, 1)
  assert.equal(duel.gear.casts.ultimate, 1)

  const profiles = [profile('morigesh'), profile('muriel')]
  profiles[5] = profile('maco')
  profiles[6] = profile('murdock')
  const group = { seats: [0, 1, 5, 6], plans: { 0: { target: 5 } } }
  // Murdock can open with two traps. Let Morigesh finish the one-second
  // Curse channel after closing the distance through that control.
  const { fighters } = skirmish(profiles, { ...settings, seconds: 7 }, 2, group)
  assert.ok(fighters[0].interactions.includes('Curse hit a marked hero'))
})

test('a warded Mark cannot heal or unlock Curse, and a valid Curse follows its victim through target switches', () => {
  const a = fighter(0, { augment: 'ritual-of-death' })
  const b = fighter(200)
  const c = fighter(600, { items: ['mesmer'] })
  a.interactions = new Set()
  a.hp -= 1300
  fire(a, c, 'alternative', 0)
  assert.equal(c.veilReady, 60)
  assert.equal(a.healing, 0)
  assert.equal(curseTarget(a), null)
  const mana = a.mana
  fire(a, b, 'ultimate', 1)
  assert.equal(a.mana, mana)
  assert.equal(a.casts, 1)
  assert.equal(a.cd.ultimate, undefined)
  fire(a, b, 'alternative', 6)
  assert.equal(curseTarget(a), b)
  close(a.healing, 48)
  b.x = 3500
  fire(a, c, 'ultimate', 7, [b, c])
  assert.equal(curseTarget(a), null)
  upkeep(a, 7 + curseDuration - 0.125, 0.125)
  close(a.damage, 140)
  assert.equal(a.interactions.size, 0)
  upkeep(a, 7 + curseDuration, 0.125)
  close(a.damage, 140 + 580)
  assert.ok(a.interactions.has('Curse hit a marked hero'))
  close(a.healing, 48 + 580 * 0.9)
  assert.equal(c.hp, c.max)
})

test('only the last Mark is active and a silence consumes the channel without transferring it', () => {
  const a = fighter()
  const b = fighter()
  const c = fighter()
  fire(a, b, 'alternative', 0)
  fire(a, c, 'alternative', 6)
  assert.equal(curseTarget(a), c)
  c.buff.stasis = true
  assert.equal(curseTarget(a), null)
  c.buff.stasis = false
  fire(a, b, 'ultimate', 7)
  a.silenceUntil = 8
  upkeep(a, 7.125, 0.125)
  upkeep(a, 9, 0.125)
  assert.equal(curseTarget(a), null)
  close(b.max - b.hp, 140)
  close(c.max - c.hp, 140)
})

test('Ritual of Death shortens the running Curse cooldown on both a kill and a recent assist', () => {
  const a = fighter(0, { augment: 'ritual-of-death' })
  const b = fighter(200)
  const c = fighter(300)
  const ally = fighter()
  a.interactions = new Set()
  b.hp = 500
  fire(a, b, 'alternative', 0)
  fire(a, b, 'ultimate', 1)
  const ready = a.cd.ultimate
  upkeep(a, 1 + curseDuration, 0.125)
  assert.equal(b.hp, 0)
  close(a.cd.ultimate, ready - 20)
  assert.ok(a.interactions.has('Curse cooldown reduced'))
  c.hp = 261
  fire(a, c, 'primary', 3)
  close(a.cd.ultimate, ready - 20)
  basic(ally, c, 3.125, () => 1)
  close(a.cd.ultimate, ready - 40)
})

test('Pestilence uses target health per stack and ticks through refreshes without firing item triggers', () => {
  const a = fighter(0, { eternal: 'knell' })
  const b = fighter(200)
  const near = fighter(520)
  const far = fighter(521)
  fire(a, b, 'primary', 0, [b, near, far])
  close(a.damage, 520)
  assert.equal(near.slowUntil, 3)
  assert.equal(far.hp, far.max)
  const tick = b.max * 0.0014
  a.hp -= 200
  fire(a, b, 'alternative', 0.25)
  close(a.healing, 48 * 1.15)
  const second = fighter()
  fire(second, b, 'primary', 0.375)
  upkeep(b, 0.5, 0.125)
  close(a.damage, 520 + 140 + 2 * tick)
  close(second.damage, 260)
  assert.equal(b.rustStacks, 2)
  for (const time of [0.625, 0.75, 0.875]) fire(a, b, 'primary', time)
  const previous = a.damage
  upkeep(b, 1, 0.125)
  close(a.damage - previous, 4 * tick)
  close(second.damage, 260 + tick)
  basic(a, b, 1.25, () => 1)
  const afterBasic = a.damage
  upkeep(b, 4.25, 0.125)
  close(a.damage - afterBasic, 6 * 4 * tick)
  close(second.damage, 260 + 6 * tick)
  basic(a, b, 5, () => 1)
  assert.equal(b.pestilence.size, 0)
})

test('Mark refunds only its own cooldown and mana on a killing blow', () => {
  const a = fighter()
  const b = fighter()
  const before = a.mana
  b.hp = 1
  fire(a, b, 'alternative', 2)
  assert.equal(curseTarget(a), null)
  close(a.cd.alternative, 2 + 5.5 * 0.5)
  close(a.mana, before - 65 * 0.35)
})

test('Swarm deals no distant damage, heals from pre-armor contact once per target and refreshes defense', () => {
  const a = fighter()
  const b = fighter(450)
  const c = fighter(640)
  a.hp -= 550
  b.stats.magicalArmor = 100
  fire(a, b, 'secondary', 0, [b, c])
  assert.equal(a.damage, 0)
  moveSwarm(a, b, 0, 100)
  close(a.x, 150)
  assert.equal(a.damage, 0)
  moveSwarm(a, b, 1, 250)
  close(a.damage, 270 / 2)
  close(a.healing, 270 * 0.3)
  close(a.swarm.until, 4.5)
  upkeep(a, 1.125, 0.125)
  moveSwarm(a, b, 1.125, 75)
  assert.ok(a.x < b.x)
  close(a.damage, 270 / 2)
  moveSwarm(a, c, 2, 200)
  close(a.swarm.until, 5.5)
  close(a.damage, 270 * 1.5)
  close(a.healing, 270 * 0.6)
  basic(c, a, 5, () => 1)
  const reduced = c.damage
  upkeep(a, 5.5, 0.125)
  basic(c, a, 5.5, () => 1)
  close(reduced, 0.88 * (c.damage - reduced))
})

test('an absorbed Swarm collision cannot heal, refresh its duration or retry on the same enemy', () => {
  const a = fighter()
  const b = fighter(100)
  const c = fighter(500)
  a.hp -= 500
  b.shields.push({ amount: 270, until: 1 })
  fire(a, b, 'secondary', 0, [b, c])
  close(b.shields[0].amount, 0)
  upkeep(a, 0.125, 0.125)
  close(a.swarm.until, 3.5)
  assert.equal(a.healing, 0)
  assert.equal(a.damage, 0)
  assert.equal(b.pestilence, undefined)
})

test('Spirit Shred caps at five stacks and expires after four seconds', () => {
  const a = fighter(0, { augment: 'spirit-shred' })
  const b = fighter()
  b.stats.magicalArmor = 100
  for (let i = 0; i < 6; i++) basic(a, b, i * 0.5, () => 1)
  const before = a.damage
  fire(a, b, 'primary', 3)
  close(a.damage - before, 260 / 1.825)
  const after = a.damage
  fire(a, b, 'primary', 12.5)
  close(a.damage - after, 260 / 2)
})
