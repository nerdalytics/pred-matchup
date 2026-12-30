import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { attackInterval, basic, cast, upkeep } from '../combat-effects.js'
import { hitValue, profileFor } from '../fight-profile.js'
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
  const profile = profileFor(db, { ...player('yurei'), level: 18, ...options })
  // Remove armor to check exported damage amounts without rounding.
  profile.stats.physicalArmor = 0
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

test('each of three kunai rolls separately, splashes nearby enemies and triggers once per target', () => {
  const a = fighter(0, { eternal: 'knell' })
  const b = fighter(1200)
  const near = fighter(1400)
  const far = fighter(1520)
  const rolls = [0, 0.99, 0]
  fire(a, b, 'alternative', 0, [b, near, far], () => rolls.shift())
  assert.equal(rolls.length, 0)
  for (const target of [b, near]) {
    close(target.max - target.hp, 2 * 70)
    assert.equal(a.soulRip.get(target), 4)
    assert.equal(target.rustStacks, 1)
  }
  assert.equal(far.hp, far.max)
  const miss = fighter()
  fire(miss, b, 'alternative', 0, [b], () => 1)
  assert.equal(miss.damage, 0)
  assert.equal(miss.soulRip.size, 0)
})

test('Anima Burst heals only on hit, scales with missing health and heals once in a crowd', () => {
  const a = fighter()
  const b = fighter(230)
  const near = fighter(-400)
  const hidden = fighter(250)
  hidden.hidden = 20
  a.hp = a.max / 2
  fire(a, b, 'primary', 0, [b], () => 1)
  assert.equal(a.healing, 0)
  fire(a, b, 'primary', 13, [b, near, hidden])
  close(a.healing, 80 * 1.25)
  close(a.damage, 175 * 2)
  assert.equal(a.soulRip.get(near), 17)
  assert.ok(!a.soulRip.has(hidden))
})

test('Severance crosses a segment, consumes a live mark once and transfers only remaining spirit health', () => {
  const a = fighter(0, { augment: 'ephemeral-surge' })
  const b = fighter(800)
  const midway = fighter(400)
  const outside = fighter(400)
  outside.y = 200
  fire(a, b, 'alternative', 0)
  fire(a, b, 'secondary', 1, [b, midway, outside])
  assert.equal(a.x, b.x)
  assert.equal(a.cd.secondary, 1)
  assert.equal(a.resets, 1)
  assert.equal(a.soulRip.size, 0)
  assert.equal(midway.max - midway.hp, 135)
  assert.equal(outside.hp, outside.max)
  const before = b.hp
  fire(a, b, 'secondary', 2)
  assert.ok(a.cd.secondary > 2)
  close(before - b.hp, 135 * 2)
  close(a.spirits.get(b).hp, b.max * 0.08 - 135)
  const mana = a.mana
  fire(a, b, 'primary', 3)
  close(before - b.hp, 135 + 175 + b.max * 0.08)
  close(a.mana, mana - 80 + a.stats.mana * 0.03)
  assert.equal(a.surgeUntil, 5.5)
  assert.equal(a.spirits.size, 0)
})

test('expired marks and spirits have no effect', () => {
  const a = fighter()
  const b = fighter()
  fire(a, b, 'primary', 0)
  fire(a, b, 'secondary', 4)
  assert.ok(a.cd.secondary > 4)
  assert.equal(a.resets, 0)
  fire(a, b, 'alternative', 20)
  fire(a, b, 'secondary', 21)
  const before = b.hp
  fire(a, b, 'secondary', 25)
  close(before - b.hp, 135)
})

test('Soulstorm pulls and strikes after 1.5s, resets Severance and cannot finish through a stun', () => {
  const a = fighter(0, { augment: 'soul-weaver', eternal: 'knell' })
  const b = fighter(400)
  const escaped = fighter(-370)
  const far = fighter(900)
  a.cd.secondary = 15
  fire(a, b, 'ultimate', 0, [b, escaped, far])
  close(a.soulstorm.reduction, 0.3)
  close(a.damage, 0)
  upkeep(a, 0.375, 0.125)
  close(a.damage, (175 * 2) / 4)
  escaped.x = -1000
  upkeep(a, 1.375, 0.125)
  assert.equal(a.cd.secondary, 15)
  upkeep(a, 1.5, 0.125)
  assert.equal(a.soulstorm, null)
  assert.equal(a.cd.secondary, 1.5)
  assert.equal(b.x, a.x)
  close(b.max - b.hp, 175 + 340 + b.max * 0.08)
  assert.equal(b.rustStacks, 1)
  close(escaped.max - escaped.hp, 175 / 4)
  assert.equal(far.hp, far.max)
  const interrupted = fighter()
  fire(interrupted, b, 'ultimate', 0)
  upkeep(interrupted, 0.375, 0.125)
  interrupted.ccUntil = 1
  upkeep(interrupted, 0.5, 0.125)
  upkeep(interrupted, 1.5, 0.125)
  close(interrupted.damage, 175 / 4)
  assert.equal(interrupted.cd.secondary, undefined)
})

test('lethal Razorback reflection cancels Soulstorm during a tick, even on the last tick', () => {
  for (const time of [0.375, 1.5]) {
    const a = fighter(0, { items: ['rebirth'] })
    const b = fighter(400)
    const other = fighter(200)
    b.buff.reflect = 0.15
    a.cd.secondary = 15
    fire(a, b, 'ultimate', 0, [b, other])
    a.hp = 1
    const damage = hitValue(a.spells.find((s) => s.slot === 'ultimate').rows[0], a, b)
    upkeep(a, time, 0.125)
    assert.equal(a.reviveAt, time + 3)
    assert.equal(a.soulstorm, null)
    assert.equal(a.cd.secondary, 15)
    assert.equal(b.x, 400)
    close(b.max - b.hp, (damage * time) / 1.5)
    assert.equal(other.hp, other.max)
  }
})

test('a revival during the Soulstorm finisher stops the pull on later targets', () => {
  const a = fighter()
  const b = fighter(400)
  const other = fighter(200)
  b.buff.reflect = 0.15
  a.revival = { until: 4, health: 600, mana: 300, source: other }
  fire(a, b, 'ultimate', 0, [b, other])
  // Survive reflection from the channel, but not the final strike.
  a.hp = 40
  upkeep(a, 1.5, 0.125)
  assert.equal(a.revivalAt, 4)
  assert.equal(a.soulstorm, null)
  assert.equal(b.x, a.x)
  assert.equal(other.x, 200)
  close(other.max - other.hp, 175)
})

test('Hallowed Strikes boosts exactly two basics, with bounded bounces and no duplicate on-hits', () => {
  for (const augment of ['', 'hallowed-reverberation']) {
    const a = fighter(0, { augment, eternal: 'knell' })
    const b = fighter(350)
    const others = [400, 500, 600, 700].map((x) => fighter(x))
    const interval = attackInterval(a, 0)
    fire(a, b, 'primary', 0, [b], () => 1)
    assert.ok(attackInterval(a, 0) < interval)
    for (const t of [1, 2, 3]) basic(a, b, t, () => 0.99, [b, ...others])
    assert.equal(a.hallowed, 0)
    assert.equal(attackInterval(a, 3), interval)
    const raw = a.stats.physicalPower
    // Knell cannot reduce an already zero armor value.
    close(b.max - b.hp, 3 * raw + 2 * raw * 0.08)
    for (const [i, other] of others.entries()) {
      close(other.max - other.hp, i < 2 || augment ? 2 * raw * 1.08 * 0.3 : 0)
      assert.equal(other.rustStacks, undefined)
    }
  }
})

test('lethal spirit transfer checks Neural Regenesis before Rebirth, even after the dash itself was survived', () => {
  for (const protectedByZinx of [false, true]) {
    const a = fighter(0)
    const b = fighter(100, { items: ['rebirth'] })
    a.spirits = new Map([[b, { hp: 200, until: 4 }]])
    if (protectedByZinx) b.revival = { until: 4, health: 600, mana: 300, source: a }
    b.hp = 160
    fire(a, b, 'secondary', 1)
    close(b.hp, 0)
    assert.equal(b.reviveAt, protectedByZinx ? undefined : 4)
    assert.equal(b.revivalAt, protectedByZinx ? 3.5 : undefined)
  }
})
