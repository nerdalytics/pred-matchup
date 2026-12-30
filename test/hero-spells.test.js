import { strict as assert } from 'node:assert'
import test from 'node:test'
import { basic, heal } from '../combat-effects.js'
import { assassinMovement } from '../hero-events.js'
import { abilities, eventideReach } from '../hero-spells.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

const noCrit = () => 0.999
function opponent(i = 5, x = 250) {
  const b = fighter(i, x, 'murdock')
  b.stats.physicalArmor = 0
  b.rng = noCrit
  return b
}
function pair(hero, options = {}) {
  const a = fighter(0, 0, hero, options)
  const b = opponent()
  a.rng = noCrit
  a.foes = [b]
  a.allies = [a]
  b.foes = [a]
  b.allies = [b]
  return [a, b]
}

test('every dedicated spell can run or miss and leaves the shared formulas intact', () => {
  for (const id of Object.keys(abilities))
    for (const slot of ['primary', 'secondary', 'alternative', 'ultimate'])
      for (const rng of [() => 0, noCrit]) {
        const [a, b] = pair(id)
        const skill = spell(a, slot)
        assert.ok(skill, `${id} ${slot}`)
        const before = structuredClone(a.spells)
        fire(a, b, slot, 0, [a], [b], rng)
        advance(a, 0, 6)
        for (const v of [a.damage, a.hp, a.mana, a.x, a.healing, b.hp, b.x, b.ccUntil])
          assert.ok(Number.isFinite(v), `${id} ${slot}`)
        assert.deepEqual(a.spells, before, `${id} ${slot}`)
      }
})

test('Adele roots and dashes on Lash, then loses the Iron Rose tether if a victim leaves', () => {
  const [a, b] = pair('adele')
  fire(a, b, 'alternative', 0)
  close(a.x, b.x)
  close(b.rootUntil, 0.75)
  const near = opponent(6, b.x + 800)
  const outside = opponent(7, b.x + 801)
  fire(a, b, 'secondary', 1, [a], [b, near, outside])
  advance(a, 1, 1.5)
  assert.ok(near.hp < near.max)
  const after = near.hp
  near.x = a.x + 1001
  advance(a, 1.5, 2)
  near.x = a.x
  outside.x = a.x
  advance(a, 2, 5.5)
  close(near.hp, after)
  close(outside.hp, outside.max)
  assert.ok(a.interactions.has('Vine held through a pulse'))
})

test('Akeron stacks a capped slow, heals on close bites and executes a wounded enemy after the pull', () => {
  const [a, b] = pair('akeron')
  fire(a, b, 'primary', 0)
  advance(a, 0, 1.875)
  assert.ok(a.interactions.has('Fireballs reached maximum slow'))
  close(b.slow, 0.35)
  a.hp -= 500
  fire(a, b, 'alternative', 2)
  assert.ok(a.healing > 0)
  b.hp = 250
  fire(a, b, 'ultimate', 3)
  advance(a, 3, 3.625)
  assert.ok(a.interactions.has('Pull reached a bite'))
  assert.ok(b.x < 250)
  close(b.hp, 0)
})

test('Consume checks post-bite HP against both power terms and excludes base physical power', () => {
  for (const [items, threshold] of [
    [[], 1000],
    [['greatsword'], 1090], // 30 bonus physical power
    [['prophecy'], 1150], // 75 magical power
    [['greatsword', 'prophecy'], 1240],
  ])
    for (const delta of [0, -1]) {
      const [a, b] = pair('akeron', { items })
      const [pull, bite] = spell(a, 'ultimate').rows
      b.x = 100
      b.max = 10000
      b.hp = threshold + delta + pull.value + bite.value
      fire(a, b, 'ultimate', 0)
      advance(a, 0, 0.25)
      close(b.hp, delta ? 0 : threshold)
      assert.equal(a.interactions.has('Consume execution increased maximum health'), delta < 0)
    }
})

test('Argus stops firing when mana runs out or the target leaves range', () => {
  const [a, b] = pair('argus')
  const cost = spell(a, 'alternative').cost
  assert.ok(cost > 0)
  a.mana = 2 * cost
  fire(a, b, 'alternative', 0)
  advance(a, 0, 0.5)
  close(a.mana, 0)
  const after = b.hp
  advance(a, 0.5, 1.5)
  close(b.hp, after)
  const [c, d] = pair('argus')
  fire(c, d, 'alternative', 0)
  advance(c, 0, 0.25)
  const first = d.hp
  d.x = 1551
  advance(c, 0.25, 1.5)
  assert.ok(first < d.max)
  close(d.hp, first)
})

test('Bayle needs three connected slashes for the bleed, but the third hit still stuns after a miss', () => {
  for (const miss of [false, true]) {
    const [a, b] = pair('bayle')
    let index = 0
    fire(a, b, 'primary', 0, [a], [b], () => (miss && ++index === 2 ? 1 : 0))
    advance(a, 0, 1.125)
    assert.ok(b.ccUntil > 2)
    assert.equal(
      b.burns.some((x) => x.key === 'bayle'),
      !miss,
    )
  }
})

test('Boris triggers on-hit effects twice with Chrono Swipe and fears only heroes still near the roar', () => {
  const [a, b] = pair('boris', { eternal: 'vermis' })
  a.combo = []
  a.procs = 0
  fire(a, b, 'alternative', 0)
  assert.equal(a.combo.length, 2)
  basic(a, b, 0.125, noCrit, [b])
  assert.equal(a.procs, 1)
  const escaped = opponent(6, a.x)
  fire(a, b, 'secondary', 0.25, [a], [b, escaped])
  advance(a, 0.25, 2.625)
  close(b.ccUntil, 0)
  escaped.x = a.x + 600
  advance(a, 2.625, 2.75)
  assert.ok(b.ccUntil > 2.75)
  close(escaped.ccUntil, 0)
})

test('Countess suppresses before Feast deals damage. A previous Haemorrhage increases damage and restores health', () => {
  const drained = []
  for (const marked of [false, true]) {
    const [a, b] = pair('countess')
    a.hp -= 900
    if (marked) a.hemorrhage = new Map([[b, 2]])
    fire(a, b, 'ultimate', 0)
    close(b.ccUntil, 0.75)
    close(a.x, b.x)
    advance(a, 0, 0.625)
    close(b.hp, b.max)
    advance(a, 0.625, 0.75)
    const damage = b.max - b.hp
    assert.ok(damage > 0)
    close(a.healing, marked ? damage : 0)
    drained.push(damage)
  }
  close(drained[1], 1.5 * drained[0])
})

test('Countess stacks separate four-second bleeds and speed bonuses without refreshing the first', () => {
  const [a, b] = pair('countess')
  b.hp = b.max = 10000
  fire(a, b, 'primary', 0)
  fire(a, b, 'alternative', 0.75)
  close(assassinMovement(a, 0.75), 1.05)
  fire(a, b, 'ultimate', 1.5)
  advance(a, 1.5, 2.25)
  assert.deepEqual(
    b.burns.map((burn) => [burn.key, burn.dps, burn.until]),
    [
      ['haemorrhage', 100, 4.75],
      ['haemorrhage', 100, 6.25],
    ],
  )
  close(assassinMovement(a, 2.25), 1.1)
  close(assassinMovement(a, 4.75), 1.05)
  close(assassinMovement(a, 6.25), 1)
  const before = b.hp
  advance(b, 2.25, 6.25)
  close(before - b.hp, 650)
})

test('Eventide passes through heroes along its original line at 2,500 units per second', () => {
  const [a, b] = pair('countess')
  b.x = 1000
  const near = Object.assign(opponent(6, 250), { y: 62.5 })
  const wide = Object.assign(opponent(7, 250), { y: 63 })
  const edge = opponent(8, eventideReach)
  const far = opponent(9, eventideReach + 1)
  fire(a, b, 'secondary', 0, [a], [b, near, wide, edge, far])
  a.y = 500
  advance(a, 0, 0.125)
  close(near.max - near.hp, 270)
  close(b.hp, b.max)
  advance(a, 0.125, 0.5)
  for (const x of [near, b, edge]) close(x.max - x.hp, 270)
  for (const x of [wide, far]) close(x.hp, x.max)
})

test('Feast adds one bleed when its damage also completes a pair of ability hits', () => {
  const [a, b] = pair('countess')
  fire(a, b, 'alternative', 0)
  fire(a, b, 'ultimate', 0.75)
  advance(a, 0.75, 1.5)
  assert.equal(b.burns.length, 1)
  close(assassinMovement(a, 1.5), 1.05)
})

test('Blood Well spends its 18 charges only near the defeat, restoring health and mana', () => {
  const [a, b] = pair('countess', { augment: 'blood-well' })
  a.hp = a.max / 2
  a.mana = 0
  b.hp = 1
  basic(a, b, 0, noCrit)
  b.x += 251
  a.x = b.x
  advance(a, 0, 0.5)
  close(a.healing, 0)
  close(a.mana, 0)
  a.x--
  advance(a, 0.5, 0.75)
  close(a.healing, a.max * 0.02)
  close(a.mana, a.stats.mana * 0.025)
  advance(a, 0.75, 6)
  close(a.healing, a.max * 0.36)
  close(a.mana, a.stats.mana * 0.45)
})

test('Blood Well triggers on a damage assist but unused charges expire after 120 seconds', () => {
  const [a, b] = pair('countess', { augment: 'blood-well' })
  a.hp /= 2
  basic(a, b, 0, noCrit)
  b.hp = 1
  basic(fighter(1, 0, 'grux'), b, 1, noCrit)
  advance(a, 1, 1.25)
  close(a.healing, a.max * 0.02)
  a.x = -1
  advance(a, 1.25, 121)
  a.x = b.x
  advance(a, 121, 122)
  close(a.healing, a.max * 0.02)
})

test('Crunch repeats the last punch and spends Turbo on his third cast', () => {
  const [a, b] = pair('crunch')
  fire(a, b, 'primary', 0)
  fire(a, b, 'secondary', 0.5)
  assert.equal(a.turbo, 2)
  close(b.ccUntil, 0)
  fire(a, b, 'ultimate', 1)
  assert.ok(a.interactions.has('Re-Crunch repeated an ability'))
  assert.ok(a.interactions.has('Turbo empowered a cast'))
  close(a.turbo, 0)
  close(b.ccUntil, 2)
})

test('Gag Grenade reaches 375 on impact while the lingering gas uses its own boundary', () => {
  const [a, b] = pair('drongo')
  const edge = opponent(6, b.x + 375)
  const outside = opponent(7, b.x + 376)
  fire(a, b, 'primary', 0, [a], [b, edge, outside])
  close(edge.max - edge.hp, spell(a, 'primary').rows[0].value)
  close(outside.hp, outside.max)
  advance(a, 0, 0.5)
  // Both impacts apply the passive, only gas contact refreshes it.
  assert.ok(b.burns.find((burn) => burn.key === 'drongo').until > 3)
  close(edge.burns.find((burn) => burn.key === 'drongo').until, 3)
})

test('Drongo can connect twice with Old Rusty but the return pass misses a hidden enemy', () => {
  for (const escaped of [false, true]) {
    const [a, b] = pair('drongo')
    fire(a, b, 'alternative', 0)
    const after = b.hp
    if (escaped) b.hidden = 1
    advance(a, 0, 0.625)
    assert.equal(b.hp < after, !escaped)
    assert.equal(a.interactions.has('Boomerang hit on return'), !escaped)
  }
})

test('Faith gives Kindred Light completion healing and speed to the chosen ally only after a full channel', () => {
  for (const interrupted of [false, true]) {
    const [a, b] = pair('faith')
    const ally = opponent(1, 150)
    ally.hp -= 500
    a.aidFocus = 1
    fire(a, b, 'secondary', 0, [a, ally])
    advance(a, 0, 0.875)
    const partial = ally.hp
    assert.ok(partial > ally.max - 500)
    if (interrupted) a.silenceUntil = 1.5
    advance(a, 0.875, 1.5)
    if (interrupted) {
      close(ally.hp, partial)
      assert.ok(!ally.stride)
    } else {
      const [channel, final] = spell(a, 'secondary').rows
      close(ally.hp, ally.max - 500 + channel.value + final.value)
      close(a.stride, 0.4)
      close(ally.stride, 0.4)
    }
  }
})

test('Feng Mao gains isolated Hamstring damage, executes below threshold and can recast without mana', () => {
  const [a, b] = pair('feng-mao')
  const [c, d] = pair('feng-mao')
  const nearby = opponent(6, 200)
  fire(a, b, 'secondary', 0)
  fire(c, d, 'secondary', 0, [c], [d, nearby])
  assert.ok(b.hp < d.hp)
  close(b.slowUntil, 1.25)
  close(nearby.hp, d.hp)
  b.hp = 100
  fire(a, b, 'ultimate', 0.5)
  close(b.hp, 0)
  close(a.shatterUntil, 14.5)
  close(a.cd.ultimate, 0.5 + spell(a, 'ultimate').cooldown)
  const mp = a.mana
  fire(a, d, 'ultimate', 1)
  close(a.mana, mp)
  close(a.shatterUntil, 0)
})

test('Feng Mao blinks to the Reaping Dash endpoint and hits each enemy on the path or landing once', () => {
  const [a, b] = pair('feng-mao')
  b.x = 800
  const path = Object.assign(opponent(6, 400), { y: 100 })
  const wide = Object.assign(opponent(7, 400), { y: 101 })
  const landing = opponent(8, 950)
  const far = opponent(9, 951)
  fire(a, b, 'alternative', 0, [a], [b, path, wide, landing, far])
  close(a.x, 800)
  for (const x of [b, path, landing]) close(x.max - x.hp, 135 + 0.06 * x.max)
  for (const x of [wide, far]) close(x.hp, x.max)
})

test('an automatic exit hits each enemy on the extended path exactly once, keeping the execute in reach', () => {
  for (const execute of [true, false]) {
    const [a, b] = pair('feng-mao')
    a.style = 'auto'
    fire(a, b, 'secondary', 0)
    if (execute) b.hp = 400
    const other = opponent(6, 700)
    const hp = b.hp
    fire(a, b, 'alternative', 0.75, [a], [b, other])
    close(a.x, execute ? 250 : 900)
    close(hp - b.hp, 135 + 0.06 * hp)
    close(other.max - other.hp, execute ? 0 : 135 + 0.06 * other.max)
    assert.equal(a.dashExitUntil, execute ? undefined : 1.5)
  }
})

test('Safeguard doubles passive movement for five seconds only after blocking an ability', () => {
  const [a, b] = pair('feng-mao')
  const c = fighter(6, 200, 'countess')
  fire(a, b, 'primary', 0)
  close(assassinMovement(a, 0), 1.06)
  fire(c, a, 'alternative', 0.5)
  close(a.hp, a.max)
  close(assassinMovement(a, 0.5), 1.12)
  close(assassinMovement(a, 5.5), 1.06)
})

test('Ichorous Glaive heals on ordinary kills only, while Reaping Dash also refunds on assists', () => {
  for (const assist of [false, true]) {
    const [a, b] = pair('feng-mao', { augment: 'ichorous-glaive' })
    a.hp -= 1000
    a.cd.alternative = 11
    basic(a, b, 0, noCrit)
    b.hp = 1
    basic(assist ? fighter(1, 0, 'grux') : a, b, 1, noCrit)
    close(a.healing, assist ? 0 : 40)
    close(a.cd.alternative, 3)
    assert.equal(a.shatterUntil, undefined)
  }
})

test('Earth Shatter requires health below threshold and a confirmed defeat for the execution reward', () => {
  const [a, b] = pair('feng-mao')
  b.hp = 480
  fire(a, b, 'ultimate', 0)
  close(b.hp, 80)
  assert.equal(a.shatterUntil, undefined)
  const [c, d] = pair('feng-mao', { augment: 'ichorous-glaive' })
  c.hp -= 1000
  d.hp = 100
  const z = fighter(6, 300, 'zinx')
  fire(z, c, 'ultimate', 0.5, [z, d])
  fire(c, d, 'ultimate', 1)
  close(d.revivalAt, 3.5)
  assert.equal(c.shatterUntil, undefined)
  close(c.healing, 0)
})

test('two Earth Shatter executions refund the dash and heal from each remaining deficit in sequence', () => {
  const [a, b] = pair('feng-mao', { augment: 'ichorous-glaive' })
  const c = opponent(6, 400)
  a.hp -= 1000
  a.cd.alternative = 11
  b.hp = c.hp = 100
  fire(a, b, 'ultimate', 1, [a], [b, c])
  assert.equal(a.earnedTakedowns, 2)
  close(a.healing, 350 + 0.35 * 650)
  close(a.cd.alternative, 1 + 10 * 0.2 ** 2)
  close(a.shatterUntil, 15)
})

test('Hamstring checks isolation after each swing’s misses, blocks and kills', () => {
  for (const mode of ['miss', 'block', 'kill']) {
    const [a, b] = pair('feng-mao')
    const other = opponent(6)
    const rolls = [0, mode === 'miss' ? 1 : 0, 0, 0]
    if (mode === 'block') other.fengWard = 1
    if (mode === 'kill') other.hp = 1
    fire(a, b, 'secondary', 0, [a], [b, other], () => rolls.shift())
    close(b.max - b.hp, 2 * 110 + (mode === 'block' ? 2 : 1) * 65)
    close(other.hp, mode === 'kill' ? 0 : mode === 'miss' ? other.max - 110 : other.max)
  }
})

test('Earth Shatter hits a 200-unit forward strip up to its estimated reach', () => {
  const [a, b] = pair('feng-mao')
  b.x = 0
  b.y = 500
  const at = (i, x, y) => Object.assign(opponent(i, x), { y })
  const edge = at(6, -100, 100)
  const beside = at(7, 101, 500)
  const behind = at(8, 0, -1)
  const beyond = at(9, 0, 551)
  fire(a, b, 'ultimate', 0, [a], [b, edge, beside, behind, beyond])
  assert.ok(b.hp < b.max)
  close(edge.hp, b.hp)
  for (const x of [beside, behind, beyond]) close(x.hp, x.max)
})

test('Gadget empowers a delayed mine by shooting its target. Tesla Dome expands to catch a more distant enemy', () => {
  const [a, b] = pair('gadget')
  fire(a, b, 'primary', 0)
  advance(a, 0, 1)
  close(b.hp, b.max)
  basic(a, b, 1, noCrit, [b])
  const after = b.hp
  advance(a, 1, 2.625)
  close(b.hp, after)
  advance(a, 2.625, 2.75)
  assert.ok(after - b.hp > spell(a, 'primary').rows[0].value)
  const edge = opponent(6, b.x + 700)
  fire(a, b, 'ultimate', 3, [a], [b, edge])
  advance(a, 3, 4)
  close(edge.hp, edge.max)
  close(b.tesla, 2)
  advance(a, 4, 8)
  close(b.tesla, 10)
  assert.ok(edge.tesla > 0 && edge.tesla < b.tesla)
})

test('Gideon pulls during Black Hole. Early interruption cancels later pulses but immunity only prevents travel', () => {
  const [a, b] = pair('gideon')
  const immune = opponent(6, b.x)
  immune.immuneUntil = 4
  fire(a, b, 'ultimate', 0, [a], [b, immune])
  advance(a, 0, 0.5)
  assert.ok(b.x < immune.x)
  close(immune.x, 250)
  close(immune.hp, b.hp)
  const after = b.hp
  a.ccUntil = 1.25
  advance(a, 0.5, 3.5)
  close(b.hp, after)
})

test('Greystone stops stacking the armor debuff at four and recovers after 2.5 seconds of stone form', () => {
  const [a, b] = pair('greystone')
  fire(a, b, 'primary', 0)
  advance(a, 0, 4)
  close(b.whirl, 4)
  a.hp = a.max / 2
  fire(a, b, 'ultimate', 4)
  const hp = a.hp
  const victim = b.hp
  advance(a, 4, 6.375)
  close(a.hp, hp)
  close(b.hp, victim)
  advance(a, 6.375, 6.5)
  assert.ok(a.hp > hp)
  assert.ok(b.hp < victim)
})

test('Stone Forged Soul cleanses anti-heal on cast and keeps healing bonuses under Tainted Charm', () => {
  const [a, b] = pair('greystone', { items: ['void-helm'] })
  b.p.items = ['tainted-charm']
  a.hp = a.max / 4
  Object.assign(a, { blight: 3, smallBlight: 3, oathUntil: 4.5, nullifiedUntil: 4, nullified: 0.45 })
  fire(a, b, 'ultimate', 0)
  for (const key of ['blight', 'smallBlight', 'oathUntil', 'nullifiedUntil']) assert.ok(!(a[key] > 0), key)
  advance(a, 0, 2.5)
  assert.ok(a.charmed && a.blight > 2.5)
  const recovery = a.max * 0.18 * (1 + 1.5 * 0.75) * 1.2
  close(a.healing, recovery)
  heal(a, 100, 2.5, a)
  close(a.healing, recovery + 100 * 1.2 * 0.55)
})

test('Stone Forged Soul ignores newly applied anti-heal only for its own recovery', () => {
  for (const [debuff, factor] of [
    [{ oathUntil: 4.5 }, 0.5],
    [{ smallBlight: 3 }, 0.65],
    [{ nullifiedUntil: 4, nullified: 0.45 }, 0.55],
  ]) {
    const [a, b] = pair('greystone')
    a.hp = a.max / 4
    fire(a, b, 'ultimate', 0)
    Object.assign(a, debuff)
    advance(a, 0, 2.5)
    const recovery = a.max * 0.18 * (1 + 1.5 * 0.75)
    close(a.healing, recovery)
    heal(a, 100, 2.5, a)
    close(a.healing, recovery + 100 * factor)
  }
})

test('Iggy and Scorch ignite an oil pool once and stop damaging enemies who escape it', () => {
  const [a, b] = pair('iggy-scorch')
  fire(a, b, 'secondary', 0)
  fire(a, b, 'alternative', 0.125)
  assert.ok(a.oil.burning)
  const after = b.hp
  advance(a, 0.125, 0.625)
  assert.ok(b.hp < after)
  const inside = b.hp
  b.x += 900
  advance(a, 0.625, 2.75)
  close(b.hp, inside)
  b.x -= 900
  advance(a, 2.75, 4.75)
  assert.ok(b.hp < inside)
})

test('Iggy and Scorch replace their oldest turret and redirect the remaining turrets with a basic hit', () => {
  const [a, b] = pair('iggy-scorch')
  const other = opponent(6, 350)
  for (let i = 0; i < 4; i++) fire(a, b, 'primary', 0, [a], [b, other])
  close(a.turrets.length, 3)
  basic(a, other, 0.125, noCrit, [b, other])
  const after = other.hp
  advance(a, 0, 1.125)
  close(b.hp, b.max)
  assert.ok(other.hp < after)
  assert.ok(a.interactions.has('Fire ignited Slick'))
})

test('Adele’s garden counts 35 units once and ignores travel when the target is outside', () => {
  const [a, b] = pair('adele')
  fire(a, b, 'ultimate', 0)
  const initial = b.hp
  b.x += 34
  advance(a, 0, 0.125)
  close(b.hp, initial)
  b.x += 1
  advance(a, 0.125, 0.25)
  close(b.hp, initial - 10)
  b.x += 700
  advance(a, 0.25, 1)
  close(b.hp, initial - 10)
})

test('Consume grants the maximum health reward only for a successful execution', () => {
  const [a, b] = pair('akeron')
  const start = a.max
  a.hp -= 800
  b.hp = 250
  const other = opponent(6)
  fire(a, b, 'ultimate', 0, [a], [b, other])
  advance(a, 0, 3)
  close(a.max, start + 150)
  close(b.hp, 0)
  assert.ok(other.hp > 0)
  assert.ok(a.healing > 0)
})

test('Particle Shredder can continue beyond 3.5 seconds at max rank. Ether Crystal pulls remaining targets to its origin', () => {
  for (const r of [4, 5]) {
    const [a, b] = pair('argus', { ranks: { alternative: r } })
    fire(a, b, 'alternative', 0)
    advance(a, 0, 3.5)
    const hp = b.hp
    advance(a, 3.5, 4)
    assert.equal(b.hp < hp, r === 5)
  }
  const [a, b] = pair('argus')
  const start = b.x
  fire(a, b, 'secondary', 0)
  b.x += 200
  advance(a, 0, 1.875)
  close(b.x, start + 200)
  advance(a, 1.875, 2)
  close(b.x, start)
})

test('Irradiation detonates immediately on Old Rusty and Shrapnel Cannon without a second delayed detonation', () => {
  for (const slot of ['alternative', 'ultimate']) {
    const [a, b] = pair('drongo')
    fire(a, b, 'secondary', 0)
    basic(a, b, 0.125, noCrit, [b])
    basic(a, b, 0.5, noCrit, [b])
    assert.equal(a.rads.get(b).count, 2)
    fire(a, b, slot, 0.75)
    assert.equal(a.rads.size, 0)
    const irradiation = b.burns.filter((x) => x.key === 'irradiated')
    assert.equal(irradiation.length, 1)
    close(irradiation[0].dps, (2 * 0.0225 * b.max) / 3)
    advance(a, 0.75, 1.5)
    const hp = b.hp
    advance(a, 1.5, 2.25)
    close(b.hp, hp)
  }
})

test('Faith weakens the impact target and an enemy entering the growing area', () => {
  const [a, b] = pair('faith')
  const edge = opponent(6, b.x + 349)
  fire(a, b, 'alternative', 0, [a], [b, edge])
  close(b.slow, 0.45)
  close(b.tome, 0.1)
  advance(a, 0, 2)
  close(edge.hp, edge.max)
  advance(a, 2, 2.5)
  assert.ok(edge.hp < edge.max)
  close(edge.tomeUntil, 3.5)
})

test('Gideon receives portal bonus mana scaling but only real damage primes the tether', () => {
  const [a, b] = pair('gideon')
  b.x = 1300
  fire(a, b, 'secondary', 0)
  close(a.x, 1100)
  assert.ok(!a.tetherUntil)
  fire(a, b, 'primary', 0.125, [a], [b], noCrit)
  assert.ok(!a.tetherUntil)
  fire(a, b, 'primary', 0.25)
  close(b.max - b.hp, spell(a, 'primary').rows[0].value + 150 * 0.05)
  assert.ok(a.tetherUntil > 0.25)
  basic(a, b, 0.5, noCrit, [b])
  advance(a, 0.5, 2.75)
  assert.ok(b.rootUntil > 2.75)
})

test('Refreshing Slick does not postpone every tick during a continuous ignition', () => {
  const [a, b] = pair('iggy-scorch')
  basic(a, b, 0, noCrit, [b])
  fire(a, b, 'alternative', 0.125)
  const initial = b.hp
  advance(a, 0.125, 1.125)
  const burn = spell(a, 'alternative').rows[1].value
  close(initial - b.hp, (2 * burn) / 5 + a.passive.value)
  advance(a, 1.125, 6)
  assert.equal(a.ignitions.size, 0)
})

test('Court of Roses protects the nearest living ally and extends the vine origin. Seeds refunds a landed Lash', () => {
  const [a, b] = pair('adele', { augment: 'court-of-roses' })
  const ally = opponent(1, 400),
    far = opponent(2, 450)
  b.x = 1050
  fire(a, b, 'secondary', 0, [a, far, ally])
  close(ally.vineUntil, 5)
  close(ally.vineDefense, 0.2)
  assert.equal(far.vineUntil, undefined)
  advance(a, 0, 0.5)
  close(b.max - b.hp, spell(a, 'secondary').rows[0].value * 0.75)
  const [c, d] = pair('adele', { augment: 'seeds-of-dominion' })
  fire(c, d, 'alternative', 0)
  close(c.cd.alternative, spell(c, 'alternative').cooldown * 0.9)
})

test('Roar of Torment pushes without biting and Infinite Obliteration lengthens the slow', () => {
  const [a, b] = pair('akeron', { augment: 'roar-of-torment' })
  fire(a, b, 'ultimate', 0)
  advance(a, 0, 0.25)
  close(b.x, 340)
  close(b.max - b.hp, spell(a, 'ultimate').rows[0].value * 3.75)
  advance(a, 0.25, 3)
  assert.ok(!a.interactions.has('Pull reached a bite'))
  const [c, d] = pair('argus', { augment: 'infinite-obliteration' })
  fire(c, d, 'ultimate', 0)
  advance(c, 0, 0.75)
  close(d.slowUntil, 2.25)
})

test('Apex Hunter checks health on each swipe and Sanguine Slash applies each multiplier once', () => {
  const [a, b] = pair('boris', { augment: 'apex-hunter' })
  b.hp = b.max * 0.21
  const start = b.hp
  fire(a, b, 'alternative', 0)
  close(start - b.hp, spell(a, 'alternative').rows[0].value * 2.7)
  for (const flag of [0, 1]) {
    const [c, d] = pair('countess', {
      augment: 'sanguine-slash',
      conditions: { 'augment-countess-sanguine-slash-active': flag },
    })
    c.hp -= 500
    fire(c, d, 'alternative', 0)
    close(c.healing, 12 * 5.5 * 1.5)
    close(d.max - d.hp, 210 * 1.2)
  }
})

test('Lunge Crunch extends Forward Crunch and Falcon Crunch increases the empowered jab', () => {
  const [a, b] = pair('crunch', { augment: 'lunge-crunch' })
  b.x = 1100
  fire(a, b, 'alternative', 0)
  close(a.x, 0)
  advance(a, 0, 0.25)
  close(a.x, 1035)
  for (const airborne of [0, 1]) {
    const [c, d] = pair('crunch', { augment: 'falcon-crunch' })
    c.turbo = 2
    c.turboUntil = 10
    c.airborne = airborne
    fire(c, d, 'secondary', 0)
    close(d.max - d.hp, spell(c, 'secondary').rows[0].value * 1.2)
    close(c.cd.secondary, spell(c, 'secondary').cooldown * (airborne ? 1.25 : 1))
  }
})

test('Smog Therapy stops healing an ally leaving the cloud. Ichorous Glaive restores 35% on an execution', () => {
  const [a, b] = pair('drongo', { augment: 'smog-therapy' })
  const ally = opponent(1, 220)
  ally.hp -= 500
  a.hp -= 500
  fire(a, b, 'primary', 0, [a, ally])
  advance(a, 0, 1.5)
  ally.x = 2000
  advance(a, 1.5, 3)
  close(a.healing, spell(a, 'primary').rows[1].value)
  close(ally.healing, a.healing / 2)
  const [c, d] = pair('feng-mao', { augment: 'ichorous-glaive' })
  c.hp -= 1000
  d.hp = 50
  fire(c, d, 'ultimate', 0)
  close(c.healing, 350)
})

test('Blast Zone increases mine radius. Event Horizon adds health damage to the central target and Mantle shields on cast', () => {
  const [a, b] = pair('gadget', { augment: 'blast-zone' })
  const edge = opponent(6, b.x + 470),
    outside = opponent(7, b.x + 473)
  fire(a, b, 'primary', 0, [a], [b, edge, outside])
  advance(a, 0, 2.75)
  close(b.hp, edge.hp)
  assert.ok(edge.hp < edge.max)
  close(outside.hp, outside.max)
  const [c, d] = pair('gideon', { augment: 'event-horizon' })
  const e = opponent(6, d.x + 250)
  fire(c, d, 'primary', 0, [c], [d, e])
  close(e.hp - d.hp, d.max * 0.04)
  const [f, g] = pair('gideon', { augment: 'abyssal-mantle' })
  fire(f, g, 'ultimate', 0)
  close(f.shields[0].amount, 50)
  close(f.shields[0].until, 4)
})

test('Close Cut retargets the nearest enemy every pulse and Imperial Soul scales the crash only once', () => {
  const [a, b] = pair('greystone', { augment: 'close-cut' })
  const c = opponent(6, 450)
  fire(a, b, 'primary', 0, [a], [b, c])
  advance(a, 0, 0.5)
  close(b.max - b.hp, 1.2 * (c.max - c.hp))
  c.x = 100
  advance(a, 0.5, 1)
  close(b.hp, c.hp)
  const [d, e] = pair('greystone', { augment: 'imperial-soul' })
  e.x = 650
  fire(d, e, 'ultimate', 0)
  advance(d, 0, 2.5)
  close(e.max - e.hp, 550 * 1.12)
})

test('Turret Maniac permits four turrets, Hold This stacks on impact and Badlands Belch uses missing health', () => {
  const [a, b] = pair('iggy-scorch', { augment: 'turret-maniac' })
  for (let i = 0; i < 5; i++) fire(a, b, 'primary', 0)
  close(a.turrets.length, 4)
  const [c, d] = pair('iggy-scorch', { augment: 'hold-this' })
  fire(c, d, 'alternative', 0)
  const first = d.max - d.hp
  fire(c, d, 'alternative', 0.125)
  close(d.max - d.hp, 2 * first + 5)
  const [e, f] = pair('iggy-scorch', { augment: 'badlands-belch' })
  fire(e, f, 'ultimate', 0)
  advance(e, 0, 3)
  close(f.max - f.hp, 825 * 1.1 + 265)
})

test('Shadow Slip waits for a low-health return and Shadow Echo damages only the departure area once', () => {
  for (const echo of [false, true]) {
    const [a, b] = pair('countess', echo ? { augment: 'shadow-echo' } : {})
    const home = opponent(6, 0)
    b.x = 800
    fire(a, b, 'primary', 0, [a], [b, home])
    const after = b.hp
    advance(a, 0, 1)
    close(a.x, 800)
    a.hp = a.max * 0.35
    a.rootUntil = 2
    advance(a, 1, 1.875)
    close(a.x, 800)
    advance(a, 1.875, 3.5)
    close(a.x, 0)
    close(after - b.hp, echo ? spell(a, 'primary').rows[0].value : 0)
    close(home.hp, home.max)
    close(b.slowUntil, 1.5)
  }
})

test('Shadow Slip cannot swap after control outlasts the return window', () => {
  const [a, b] = pair('countess', { augment: 'shadow-echo' })
  fire(a, b, 'primary', 0)
  a.hp = a.max * 0.25
  a.ccUntil = 3.5
  const after = b.hp
  advance(a, 0, 4)
  close(a.x, b.x)
  close(b.hp, after)
})

test('Book Buddy produces a single field after impact or delayed contact and cannot duplicate an impact', () => {
  for (const hit of [false, true]) {
    const [a, b] = pair('faith', { augment: 'book-buddy' })
    fire(a, b, 'alternative', 0, [a], [b], hit ? () => 0 : noCrit)
    const [impact, pulse] = spell(a, 'alternative').rows
    const direct = hit ? impact.value : 0
    advance(a, 0, hit ? 0.375 : 0.875)
    close(b.max - b.hp, direct)
    advance(a, hit ? 0.375 : 0.875, 16)
    close(b.max - b.hp, direct + 5 * pulse.value)
    close(b.tomeUntil, hit ? 3.5 : 4)
  }
})

test('Book Buddy keeps an idle missed tome for its rank duration and checks the 300-unit detection radius', () => {
  for (const [i, lifetime] of [6, 7, 8, 10, 15].entries()) {
    for (const expired of [false, true]) {
      const [a, b] = pair('faith', { augment: 'book-buddy' })
      spell(a, 'alternative').rank = i + 1
      fire(a, b, 'alternative', 0, [a], [b], noCrit)
      b.y = 301
      b.x = 550
      const wait = expired ? lifetime : lifetime - 0.25
      advance(a, 0, wait)
      close(b.hp, b.max)
      b.y = 300
      advance(a, wait, wait + 4)
      close(b.max - b.hp, expired ? 0 : 5 * spell(a, 'alternative').rows[1].value)
    }
  }
})

test('Book Buddy chases a moving target, then expands at the last book position after 2.5 seconds', () => {
  const [a, b] = pair('faith', { augment: 'book-buddy' })
  const edge = opponent(6, -1200)
  fire(a, b, 'alternative', 0, [a], [b, edge], noCrit)
  advance(a, 0, 0.125)
  b.x = -3000
  advance(a, 0.125, 3)
  close(edge.hp, edge.max)
  advance(a, 3, 6)
  close(edge.max - edge.hp, 5 * spell(a, 'alternative').rows[1].value)
  close(b.hp, b.max)
})

test('Seek and Destroy can lag behind a dash, Auto-Lock Amp reaches sooner and the droid can reacquire', () => {
  for (const amp of [false, true]) {
    const [a, b] = pair('gadget', { augment: amp ? 'auto-lock-amp' : '' })
    const c = opponent(6, b.x + 1800)
    fire(a, b, 'alternative', 0, [a], [b, c])
    b.x += 660
    advance(a, 0, 0.5)
    assert.equal(b.hp < b.max, amp)
    advance(a, 0.5, 1)
    close(b.slowUntil, 2)
    close(b.max - b.hp, amp ? 136 : 68)
    c.x = b.x
    b.hp = 0
    advance(a, 1, 1.5)
    close(c.max - c.hp, 68)
    close(a.fda, 5)
  }
})
test('Blast Zone grants FDA once per empowered mine, damage once per cast, and takedowns carry the stack remainder', () => {
  const [a, b] = pair('gadget', { augment: 'blast-zone', conditions: { fda: 9 } })
  const c = opponent(6, b.x + 200)
  fire(a, b, 'primary', 0, [a], [b, c])
  advance(a, 0, 0.25)
  basic(a, b, 0.25, noCrit, [b, c])
  basic(a, b, 0.75, noCrit, [b, c])
  close(a.fda, 12)
  close(a.heroMagic, 1)
  c.hp = 1
  advance(a, 0.75, 2.75)
  close(a.fda, 37)
  advance(a, 2.75, 3)
  close(a.heroMagic, 5)
  close(a.p.conditions.fda, 9)
})
