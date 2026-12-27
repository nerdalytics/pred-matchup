import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { attackInterval, basic, cast, upkeep } from '../combat-effects.js'
import { profileFor } from '../fight-profile.js'
import { catalog, player } from '../match.js'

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
  const profile = profileFor(db, { ...player('aurora'), level: 18, ...options })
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
    ccUntil: 0,
    silenceUntil: 0,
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

test('Shatter counts once with both damage types, then four hits start an area storm without self-refreshing', () => {
  const a = fighter(0, { items: ['golems-gift'], conditions: { golem: 5 }, augment: 'frozen-fury' })
  const b = fighter(100)
  const near = fighter(500)
  const far = fighter(600)
  a.interactions = new Set()
  const first = attackInterval(a, 0)
  const swing = (t) => basic(a, b, t, () => 1, [b, near, far])
  swing(0)
  close(a.damage, a.stats.physicalPower + 0.25 * a.stats.magicalPower)
  swing(1)
  swing(2)
  assert.equal(attackInterval(a, 2), first)
  assert.equal(a.frost.until, undefined)
  assert.equal(a.interactions.size, 0)
  swing(3)
  assert.ok(a.interactions.has('Frost Storm activated'))
  assert.ok(attackInterval(a, 3) < first)
  const start = a.damage
  const dps = 5 + 0.3 * a.stats.magicalPower + 0.044 * b.max
  for (let t = 3; t <= 6.5; t += 0.125) upkeep(a, t, 0.125)
  close(a.damage - start, 6 * dps)
  close(near.max - near.hp, 3 * dps)
  assert.equal(far.hp, far.max)
  assert.equal(attackInterval(a, 6.5), first)
  assert.equal(a.frost, null)
})

test('Boreal Sweep erupts on its original ground, triggers gear once per victim and refreshes the storm', () => {
  const a = fighter(0, { eternal: 'knell' })
  const b = fighter(300)
  const near = fighter(300)
  near.y = 100
  const behind = fighter(-150)
  const outside = fighter(560)
  basic(a, b, 0, () => 1)
  fire(a, b, 'alternative', 1, [b, near, behind, outside])
  assert.equal(near.slowUntil, 2.25)
  close(near.max - near.hp, 100)
  assert.equal(a.frost.hits, 3)
  b.x = 700
  a.x = -500
  upkeep(a, 1.75, 0.125)
  close(near.max - near.hp, 100)
  upkeep(a, 1.875, 0.125)
  close(near.max - near.hp, 300)
  assert.equal(near.rustStacks, 1)
  close(b.max - b.hp, a.stats.physicalPower + 100)
  assert.equal(behind.hp, behind.max)
  assert.equal(outside.hp, outside.max)
  assert.equal(a.frost.until, 4.875)
  basic(a, behind, 2.25, () => 1)
  assert.equal(a.frost.until, 5.25)
})

test('Hypothermia lowers both armors and attack speed, including for follow-up attacks by teammates', () => {
  const a = fighter(0, { augment: 'hypothermia' })
  const b = fighter(250)
  const ally = fighter()
  b.stats.physicalArmor = 100
  b.stats.magicalArmor = 100
  const interval = attackInterval(b, 0)
  fire(a, b, 'alternative', 0)
  close(a.damage, 50)
  close(attackInterval(b, 0), interval / 0.8)
  basic(ally, b, 0.125, () => 1)
  close(ally.damage, ally.stats.physicalPower / 1.85)
  upkeep(a, 0.875, 0.125)
  close(a.damage, 50 + 200 / 1.85)
  close(attackInterval(b, 3.875), interval)
})

test('a Hoarfrost ring roots on crossing, only once, and stops after 2.5 seconds', () => {
  const a = fighter()
  const b = fighter(200)
  const c = fighter(540)
  const d = fighter(750)
  fire(a, b, 'secondary', 0, [b, c, d])
  assert.equal(b.rootUntil, undefined)
  assert.equal(c.rootUntil, 1.4)
  b.x = 670
  upkeep(a, 0.25, 0.125)
  close(b.rootUntil, 1.65)
  b.x = 400
  upkeep(a, 1, 0.125)
  close(a.damage, 460)
  d.x = 540
  upkeep(a, 2.5, 0.125)
  assert.equal(d.rootUntil, undefined)
})

test('Cryoseism waits for its freeze and stun, then chains once through nearby targets', () => {
  const a = fighter(0, { eternal: 'knell' })
  const b = fighter(400)
  const c = fighter(500)
  const splash = fighter(700)
  const outer = fighter(950)
  const targets = [b, c, splash, outer]
  fire(a, b, 'ultimate', 0, targets)
  close(a.damage, 0)
  assert.equal(b.slowUntil, 1.5)
  assert.equal(splash.slowUntil, undefined)
  const step = (t) => {
    for (const target of targets) upkeep(target, t, 0.125)
  }
  step(1.375)
  assert.equal(b.ccUntil, 0)
  step(1.5)
  close(b.ccUntil, 2.85)
  step(2.75)
  assert.equal(a.damage, 0)
  step(2.875)
  for (const target of [b, c, splash]) {
    close(target.max - target.hp, 400)
    assert.equal(target.slowUntil, 3.375)
  }
  assert.equal(outer.hp, outer.max)
  step(3.375)
  step(4)
  for (const target of [b, c, splash]) {
    close(target.max - target.hp, 520)
    assert.equal(target.rustStacks, 1)
  }
  close(outer.max - outer.hp, 120)
  assert.equal(outer.slowUntil, undefined)
})

test('Glacial Thorns leaves the root at the base of Glacial Charge', () => {
  const a = fighter(0, { augment: 'glacial-thorns' })
  const b = fighter(100)
  const c = fighter(600)
  fire(a, c, 'primary', 0, [b, c])
  close(b.max - b.hp, 120)
  close(b.rootUntil, 0.5)
  assert.equal(c.hp, c.max)
  assert.equal(a.x, c.x)
})

test('tenacity shortens the freeze while another hero’s longer stun cannot delay the explosion', () => {
  const a = fighter()
  const b = fighter(400)
  const c = fighter(-400)
  b.stats.tenacity = 100
  fire(a, b, 'ultimate', 0, [b, c])
  c.ccUntil = 5
  for (const target of [b, c]) {
    upkeep(target, 1.5, 0.125)
    upkeep(target, 2.25, 0.125)
  }
  close(b.max - b.hp, 400)
  assert.equal(c.hp, c.max)
  upkeep(c, 2.875, 0.125)
  close(c.max - c.hp, 400)
  assert.equal(c.ccUntil, 5)
})

test('Glacial Charge closes distance without a damage event or a guaranteed crystal hit', () => {
  for (const augment of ['', 'glacial-thorns']) {
    const a = fighter(0, { augment })
    const b = fighter(650)
    const c = fighter(100)
    fire(a, b, 'primary', 0, [b, c], () => 1)
    assert.equal(a.x, 650)
    assert.equal(c.hp, c.max)
    assert.equal(a.frost, undefined)
  }
})

test('an unsuccessful Sweep cannot schedule damage and a target in stasis avoids the freeze', () => {
  const a = fighter()
  const b = fighter(120)
  fire(a, b, 'alternative', 0, [b], () => 1)
  assert.equal(a.iceEvents, undefined)
  fire(a, b, 'ultimate', 1)
  b.buff.stasis = true
  upkeep(b, 2.5, 0.125)
  assert.equal(b.ccUntil, 0)
  b.buff.stasis = false
  upkeep(b, 6, 0.125)
  assert.equal(b.hp, b.max)
})
