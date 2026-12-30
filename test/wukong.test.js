import assert from 'node:assert/strict'
import test from 'node:test'
import { kit } from '../ability-view.js'
import { trackControl } from '../cc.js'
import { basic, cast } from '../combat-effects.js'
import { skirmish } from '../fight.js'
import { fightSettings } from '../match.js'
import { gap } from '../position.js'
import { advance, close, db, fighter, fire, spell } from '../qa/fight-fixture.js'
import { chooseWukong, wukongEngageDistance, wukongReady } from '../wukong.js'

const monkey = (options = {}) => fighter(0, 0, 'wukong', options)
const spirit = () => monkey({ conditions: { spirit: 1 } })
const target = (x = 400) => fighter(5, x, 'murdock')

function pick(a, b, t) {
  const d = gap(a, b)
  return chooseWukong(
    a,
    b,
    t,
    d,
    (s) => !(a.cd[s.slot] > t) && a.mana >= s.cost && wukongReady(a, s, b, t, d),
  )
}

function commit(a, b, t) {
  assert.equal(a.swapWukong.slot, 'ultimate')
  cast(a, b, a.swapWukong, t, () => 0, 1, [a], 0, [b])
  a.swapWukong = null
}

test('Body and Spirit honor the same manually entered ranks and expose accurate cooldown and mana previews', () => {
  const a = monkey({ ranks: { primary: 4, secondary: 3, alternative: 2 } })
  const b = monkey({ ranks: a.p.ranks, conditions: { spirit: 1 } })
  assert.equal(a.spells.length, 3)
  assert.equal(a.wukongOther.length, 3)
  for (const s of b.spells)
    assert.deepEqual(
      s,
      a.wukongOther.find((x) => x.slot === s.slot),
    )
  close(spell(a, 'primary').rows[0].raw, 32)
  close(spell(a, 'secondary').rows[0].raw, 140)
  close(spell(a, 'alternative').rows[0].raw, 85)
  close(spell(b, 'primary').rows[0].raw, 9)
  close(spell(b, 'secondary').rows[0].raw, 100)
  close(spell(b, 'alternative').rows[0].raw, 85)
  const html = kit(db, a.p)
  for (const [actor, name] of [
    [a, 'Body'],
    [b, 'Spirit'],
  ]) {
    for (const s of actor.spells) {
      assert.ok(html.includes(`${name} · ${s.cooldown}s · ${s.cost} mana`))
    }
  }
  assert.doesNotMatch(html, /Deflect projectiles/)
  const eden = kit(db, fighter(0, 0, 'eden').p)
  assert.match(eden, /Ranged · 5s.*Melee · 8s/)
  assert.match(eden, /Ranged · 20s.*Melee · 14s/)
})

test('A stance lock keeps its own spells. Auto can switch at level one but never learns a second slot for free', () => {
  const b = target(600)
  const body = monkey({ conditions: { spirit: 0 } })
  const guard = spirit()
  assert.equal(pick(body, b, 0).slot, 'primary')
  assert.equal(pick(guard, b, 0).slot, 'alternative')
  for (const a of [body, guard]) {
    assert.equal(a.wukongOther, undefined)
    assert.equal(a.swapWukong, undefined)
  }
  const a = monkey({ level: 1, ranks: { secondary: 1 } })
  assert.equal(a.spells.length, 1)
  assert.equal(a.wukongOther.length, 1)
  assert.equal(pick(a, b, 0).slot, 'secondary')
  assert.equal(a.swapWukong.slot, 'ultimate')
  commit(a, b, 0)
  fire(a, b, 'secondary', 0)
  close(a.cd.secondary, 21)
  assert.equal(pick(a, b, 1.25), undefined)
  b.x = 150
  assert.equal(pick(a, b, 1.25).spirit, false)
  commit(a, b, 1.25)
  fire(a, b, 'secondary', 1.25)
  close(a.cd.secondary, 15.25)
  close(a.wukongReserve.secondary, 21)
  assert.equal(pick(a, b, 2), undefined)
  assert.equal(a.swapWukong, null)
  close(a.mana, a.stats.mana - 75 - 40)
  a.haltedUntil = 3
  trackControl(a, 2, 0.125)
  close(a.cd.secondary, 15.375)
  close(a.wukongReserve.secondary, 21.125)
})

test('No empty switches or free item triggers while controlled, channeling, on cooldown or out of mana', () => {
  const a = monkey()
  const b = target(700)
  for (const key of ['silenceUntil', 'ccUntil', 'channelUntil', 'castReady']) {
    a[key] = 2
    assert.equal(pick(a, b, 1), undefined)
    a[key] = 0
  }
  a.buff.stasis = true
  assert.equal(pick(a, b, 1), undefined)
  a.buff.stasis = false
  close(wukongEngageDistance(a, 1), 850)
  a.wukongReserve = { alternative: 4 }
  close(wukongEngageDistance(a, 1), 750)
  a.cd.primary = 4
  close(wukongEngageDistance(a, 1), a.range)
  a.mana = 0
  assert.equal(pick(a, b, 1), undefined)
  close(wukongEngageDistance(a, 5), a.range)
  assert.equal(a.swapWukong, undefined)
  close(a.casts, 0)
})

test('The switch is one real zero-cost cast. Volcanica refunds only the active set, without damaging the target', () => {
  const a = monkey({ items: ['volcanica', 'spear-of-desolation'], eternal: 'aion' })
  const b = target(650)
  a.cd.primary = 8
  a.wukongReserve = { primary: 10 }
  const choice = pick(a, b, 1)
  assert.equal(choice.slot, 'alternative')
  commit(a, b, 1)
  close(a.mana, a.stats.mana)
  close(a.damage, 0)
  close(a.targets[b.index], 0)
  close(a.casts, 1)
  close(a.cd.primary, 9.4)
  close(a.wukongReserve.primary, 8)
  close(a.spearUntil, 7)
  assert.deepEqual(a.aion, [9])
  fire(a, b, 'alternative', 1)
  close(a.mana, a.stats.mana - choice.cost)
  close(a.cd.primary, 9.2)
  close(a.wukongReserve.primary, 8)
  close(a.spearUntil, 7)
  close(a.casts, 2)
  assert.deepEqual(a.aion, [9, 9])
})

test('Cyclebreaker guards during windup, then throws a stun without destroying projectiles', () => {
  const a = spirit()
  const b = target()
  const reference = spirit()
  basic(target(), reference, 0.5, () => 1, [reference])
  fire(a, b, 'secondary', 0)
  close(a.cycleGuard, 0.25)
  basic(b, a, 0.5, () => 1, [a])
  close(a.max - a.hp, 0.75 * (reference.max - reference.hp))
  advance(a, 0, 1)
  close(b.ccUntil, 0)
  close(a.damage, 0)
  advance(a, 1, 1.125)
  close(b.ccUntil, 1.125 + 1.25)
  close(a.damage, 160)
  const before = a.hp
  basic(target(), a, 1.5, () => 1, [a])
  close(before - a.hp, reference.max - reference.hp)
})

test('An interrupted, blocked, missed or out-of-range staff cannot stun', () => {
  for (const key of ['ccUntil', 'silenceUntil', 'wall', 'range', 'miss', 'dead', 'late']) {
    const a = spirit()
    const b = target()
    const steel = fighter(6, 250, 'steel')
    fire(a, b, 'secondary', 0, [a], [b, steel], () => (key === 'miss' ? 1 : 0))
    if (key === 'wall') steel.forceWall = { x: 200, y: 0, dir: { x: 1, y: 0 }, until: 1.5, halfWidth: 100 }
    if (key === 'ccUntil' || key === 'silenceUntil') a[key] = 0.5
    if (key === 'range') b.x = 1201
    if (key === 'dead') b.hp = 0
    advance(a, 0, 1)
    if (key === 'late') a.ccUntil = 1.5
    advance(a, 1, 1.5)
    close(a.damage, 0)
    close(b.ccUntil, 0)
  }
})

test('Windsurge crosses a target, Pole Vault grants attack speed, Force Push can knock back toward allies', () => {
  const a = monkey({ items: ['envy'] })
  const b = target(500)
  assert.equal(pick(a, b, 0).slot, 'alternative')
  commit(a, b, 0)
  fire(a, b, 'alternative', 0)
  close(a.x, 620)
  close(b.slowUntil, 0.5)
  close(b.slow, 0.4)
  close(b.ccUntil, 0)
  close(a.envyUntil, 2.5)
  a.cd.secondary = 4
  assert.equal(pick(a, b, 1).slot, 'primary')
  commit(a, b, 1)
  fire(a, b, 'primary', 1)
  close(a.haste, 40 + 0.7 * (a.stats.physicalPenetration ?? 0))
  close(a.hasteUntil, 5)
  close(a.envyUntil, 3.5)
  assert.equal(pick(a, b, 2).slot, 'secondary')
  fire(a, b, 'secondary', 2)
  close(b.slowUntil, 2.75)
  assert.equal(pick(a, b, 3), undefined)
  a.allies = [a, fighter(1, -500, 'steel')]
  assert.equal(pick(a, b, 3).slot, 'alternative')
  fire(a, b, 'alternative', 3)
  close(b.x, -500)
  close(b.ccUntil, 3.75)
  close(b.slow, 0.3)
  close(a.envyUntil, 3.5)
})

test('Control immunity prevents displacement. Spirit speed does not trigger a leap item', () => {
  const a = monkey({ conditions: { spirit: 0 } })
  const b = target(500)
  b.immuneUntil = 2
  fire(a, b, 'primary', 0)
  assert.ok(a.x > 0)
  fire(a, b, 'alternative', 1)
  close(b.x, 500)
  close(b.ccUntil, 0)
  assert.ok(a.damage > 0)
  const c = monkey({ conditions: { spirit: 1 }, items: ['envy'] })
  b.x = 1300
  assert.equal(pick(c, b, 2).slot, 'primary')
  fire(c, b, 'primary', 2)
  close(c.stride, 0.11)
  close(c.strideUntil, 6)
  assert.equal(c.envyUntil, undefined)
})

test('A real Auto trial can chain both forms without modifying the next trial or a locked build', () => {
  const a = monkey()
  const b = target()
  b.max = b.hp = b.stats.health = 12000
  b.spells = []
  const profiles = [a]
  profiles[5] = b
  const side = { aim: 100, blink: 'off' }
  const settings = fightSettings({ sides: [side, side] })
  const run = () => skirmish(profiles, { ...settings, seconds: 10 }, 1, { seats: [0, 5], plans: {} })
  const result = run()
  const lead = result.fighters[0]
  assert.deepEqual(
    lead.openingCasts.map((e) => e.slot),
    ['ultimate', 'alternative', 'secondary', 'ultimate'],
  )
  assert.deepEqual(
    lead.openingCasts.map((e) => e.form),
    ['Spirit', 'Spirit', 'Spirit', 'Body'],
  )
  assert.ok(lead.interactions.includes('84000 Hairs · Spirit'))
  assert.ok(lead.interactions.includes('84000 Hairs · Body'))
  assert.ok(lead.interactions.includes('Spawned a clone'))
  // Windsurge was the only alternative cast. No solo shove out of melee.
  assert.equal(lead.gear.casts.alternative, 1)
  assert.ok(result.theirs.disabled > 1)
  assert.deepEqual(result, run())
  assert.equal(a.wukongReserve, undefined)
  for (const form of [0, 1]) {
    profiles[0] = monkey({ conditions: { spirit: form } })
    assert.ok(!run().fighters[0].openingCasts.some((e) => e.slot === 'ultimate'))
  }
})

test('Guard a channel or at low health, but prioritize a push when protecting an ally in close combat', () => {
  const b = target(500)
  const hurt = monkey()
  hurt.hp = hurt.max * 0.4
  assert.equal(pick(hurt, b, 0).slot, 'secondary')
  b.channelUntil = 2
  assert.equal(pick(monkey(), b, 0).slot, 'secondary')
  const peeler = monkey()
  peeler.support = true
  const push = pick(peeler, b, 0)
  assert.equal(push.slot, 'alternative')
  assert.equal(push.spirit, false)
  assert.equal(peeler.swapWukong, undefined)
})

test('Auto saves Force Push for an interrupt or a finish, accounting for armor and shields', () => {
  const a = monkey()
  const b = target(175)
  a.cd = { primary: 20, secondary: 20 }
  a.wukongReserve = { primary: 20, secondary: 20, alternative: 20 }
  assert.equal(pick(a, b, 0), undefined)
  b.channelUntil = 1
  assert.equal(pick(a, b, 0).slot, 'alternative')
  b.hp = 120
  assert.equal(pick(a, b, 1), undefined)
  b.hp = 50
  b.shields = [{ amount: 50, until: 2 }]
  assert.equal(pick(a, b, 1), undefined)
  advance(b, 1, 2)
  assert.equal(pick(a, b, 2).slot, 'alternative')
  fire(a, b, 'alternative', 2)
  close(b.hp, 0)
  const body = monkey({ conditions: { spirit: 0 } })
  body.cd = { primary: 20, secondary: 20 }
  assert.equal(pick(body, target(175), 0).slot, 'alternative')
})

test('Existing level 18 clones each hit for 15% of live total power starting on the following swing', () => {
  for (const [augment, cap] of [
    ['', 5],
    ['masterful-mimicry', 6],
  ]) {
    const a = monkey({ augment })
    const b = fighter(5, 100, 'riktor', { augment: 'wanton-warden' })
    b.stats.physicalArmor = 0
    b.hp = b.max = 100000
    close(a.stats.physicalPower, 141.6)
    for (let i = 1; i <= 35; i++) {
      const before = a.damage
      const hits = b.recoveries?.length ?? 0
      const existing = Math.min(cap, Math.floor((i - 1) / 5))
      a.itemPower = i > 10 ? 20 : 0
      basic(a, b, i, () => 1, [b])
      const swing = 141.6 + 0.825 * a.itemPower
      close(a.damage - before, swing + existing * 0.15 * (141.6 + a.itemPower))
      assert.equal(b.recoveries.length - hits, 1 + existing)
      assert.equal(a.cloneHits, i % 5)
      assert.equal(a.clones?.length ?? 0, Math.min(cap, Math.floor(i / 5)))
    }
  }
})

test('Hair counts damaging strikes and the Mimicry timer, skipping buffs and fully shielded hits', () => {
  const a = monkey({ augment: 'masterful-mimicry', conditions: { spirit: 1 } })
  const b = target()
  a.arrival = 3
  fire(a, b, 'primary', 3)
  advance(a, 3, 3.75)
  fire(a, b, 'alternative', 3.75)
  close(a.cloneHits, 1)
  advance(a, 3.75, 4.5)
  fire(a, b, 'secondary', 4.5)
  advance(a, 4.5, 5.5)
  close(a.cloneHits, 1)
  advance(a, 5.5, 5.625)
  close(a.cloneHits, 2)
  b.shields = [{ amount: 1000, until: 7 }]
  basic(a, b, 6, () => 1, [b])
  close(a.cloneHits, 2)
  advance(b, 6, 7)
  for (const t of [7, 8]) basic(a, b, t, () => 1, [b])
  advance(a, 5.625, 8.375)
  close(a.cloneHits, 4)
  advance(a, 8.375, 8.5)
  close(a.cloneHits, 0)
  close(a.clones.length, 1)
})

test('clones trail Wukong around turns and catch up in order after Windsurge', () => {
  const a = spirit()
  const b = target(100)
  b.stats.physicalArmor = 0
  b.hp = b.max = 100000
  for (let i = 0; i < 15; i++) basic(a, b, i, () => 1, [b])
  assert.equal(a.clones.length, 3)
  a.x = 100
  advance(a, 14, 14.125)
  a.y = 100
  advance(a, 14.125, 14.25)
  assert.deepEqual(a.clones, [
    { x: 100, y: 100 },
    { x: 100, y: 0 },
    { x: 0, y: 0 },
  ])
  b.x = 700
  b.y = 100
  fire(a, b, 'alternative', 14.25)
  close(a.x, 820)
  for (let i = 0; i <= 3; i++) {
    const t = 14.25 + i / 8
    if (i) advance(a, t - 0.125, t)
    const before = a.damage
    basic(a, b, t, () => 1, [b])
    close(a.damage - before, 141.6 * (1 + 0.15 * i))
  }
  assert.equal(spirit().clones, undefined)
})

test('Prosperous Path heals the killer in the current Spirit stance, excluding Body kills and assists', () => {
  const a = monkey({ augment: 'prosperous-path' })
  a.hp = a.max - 1000
  const b = target(500)
  b.hp = 1
  assert.equal(pick(a, b, 0).spirit, true)
  commit(a, b, 0)
  fire(a, b, 'alternative', 0)
  close(a.healing, 25)
  close(a.hp, a.max - 975)
  const other = target(500)
  basic(a, other, 1, () => 1, [other])
  other.hp = 1
  basic(fighter(1, 500, 'steel'), other, 2, () => 1, [other])
  close(a.healing, 25)
  a.cd.secondary = 10
  const last = target(500)
  assert.equal(pick(a, last, 3).spirit, false)
  commit(a, last, 3)
  last.hp = 1
  basic(a, last, 3, () => 1, [last])
  close(a.healing, 25)
})
