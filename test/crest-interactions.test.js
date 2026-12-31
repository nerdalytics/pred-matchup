import { strict as assert } from 'node:assert'
import test from 'node:test'
import { applyControl } from '../cc.js'
import { attackInterval, basic, crest, upkeep } from '../combat-effects.js'
import { crestAction } from '../crest-combat.js'
import { crestCoverage } from '../crest-coverage.js'
import paths from '../data/crest-paths.json' with { type: 'json' }
import { basicHit } from '../fight-profile.js'
import { advance, close, fighter, fire } from '../qa/fight-fixture.js'

const actor = (id, x = 0) => fighter(0, x, 'murdock', { crest: id })
const strike = (a, b, t) => basic(a, b, t, () => 0.999)
function foe(x = 250, i = 5) {
  const b = fighter(i, x, 'riktor')
  b.stats.physicalArmor = 0
  return b
}

test('every one of the 48 path entries has a documented combat scope', () => {
  const keys = paths.flatMap((p) => [p.start, p.middle, ...p.finals])
  assert.equal(keys.length, 48)
  assert.deepEqual(Object.keys(crestCoverage).sort(), keys.sort())
  for (const entry of Object.values(crestCoverage)) {
    assert.ok(['partial', 'modeled'].includes(entry.status))
    assert.ok(entry.note.length > 10)
  }
})

test('both stages of each quest restore the resource attached to its own trigger', () => {
  for (const { start, middle } of paths) {
    for (const id of [start, middle]) {
      const a = actor(id)
      a.stats.lifesteal = 0
      a.stats.omnivamp = 0
      a.stats.magicalLifesteal = 0
      const b = foe()
      a.allies = [a, actor('')]
      a.hp -= 500
      a.mana -= 100
      const hp = a.hp
      const mana = a.mana
      if (start === 'marksman-crest') {
        strike(a, b, 0)
        close(a.hp - hp, 1)
      } else if (start === 'rogue-crest' || start === 'occult-crest') {
        fire(a, b, 'alternative', 0)
        close(a.hp - hp, 3)
      } else if (start === 'magician-crest') {
        fire(a, b, 'alternative', 0)
        close(a.mana, mana - a.spells.find((s) => s.slot === 'alternative').cost + 4)
      } else if (start === 'titan-crest') {
        strike(b, a, 0)
        const wounded = a.hp
        advance(a, 0, 11)
        close(a.hp - wounded, 0.01 * a.max)
      } else if (start === 'warrior-crest') {
        strike(a, b, 0)
        advance(a, 0, 11)
        close(a.hp - hp, 0.08 * a.stats.physicalPower)
      } else if (start === 'consort-crest') {
        strike(a, b, 0)
        close(a.damage, basicHit(a, b) + (id === start ? 10 : 15))
        assert.equal(a.crestCharges, 2)
      } else {
        strike(a, b, 0)
        close(a.hp - hp, id === start ? 20 : 30)
      }
    }
  }
})

test('Warrior recovery and Typhoon stacks use active power bonuses', () => {
  const a = actor('warrior-crest')
  a.hp -= 500
  strike(a, foe(), 0)
  a.linkPower = 0.1
  const hp = a.hp
  upkeep(a, 1, 1)
  close(a.hp - hp, 0.008 * a.stats.physicalPower * 1.1)

  const b = actor('typhoon')
  b.stats.magicalPower = 100
  b.linkPower = 0.1
  b.heroMagic = 20
  strike(b, foe(), 0)
  close(b.cycloneSpeed, 3 + 0.03 * 130)
})

test('support charges require a living ally nearby and replenish once per 30 seconds', () => {
  const a = actor('guardian-crest')
  const b = foe()
  const ally = actor('', 1300)
  a.allies = [a, ally]
  a.hp -= 500
  strike(a, b, 0)
  assert.equal(a.healing, 0)
  ally.x = 1
  for (let i = 1; i <= 4; i++) strike(a, b, i)
  assert.equal(a.healing, 60)
  strike(a, b, 30)
  assert.equal(a.healing, 60)
  strike(a, b, 31)
  assert.equal(a.healing, 80)
})

test('Pacifier arms a physical hit for three seconds and grants a six-second kill recast', () => {
  const a = actor('pacifier')
  const b = foe(700),
    c = foe(700, 6)
  crest(a, b, 3, [a])
  assert.equal(a.damage, 0)
  assert.equal(a.x, 400)
  const bonus = crestAction(actor('pacifier'), b, 3).damage
  strike(a, b, 3.2)
  close(a.damage, basicHit(a, b) + bonus)
  b.hp = 1
  strike(a, b, 4)
  assert.equal(a.crestReady, 4)
  crest(a, c, 4.5, [a])
  assert.equal(a.activations, 2)
  assert.equal(a.crestReady, 138)
  strike(a, c, 7.5)
  close(c.max - c.hp, basicHit(a, c))
  const d = actor('pacifier')
  const target = foe()
  target.hp = 1
  crest(d, target, 1, [d])
  strike(d, target, 1)
  crest(d, c, 7, [d])
  assert.equal(d.activations, 1)
})

test('Obelisk waits for a successful basic, collects a soul on a timely ally kill, and scales the next activation', () => {
  const a = actor('obelisk')
  const b = foe()
  const before = crestAction(a, b, 0).damage
  crest(a, b, 0, [a])
  assert.equal(a.damage, 0)
  strike(a, b, 1)
  close(a.damage, basicHit(a, b) + before)
  b.hp = 1
  strike(actor(''), b, 3)
  assert.equal(a.obeliskPower, 1)
  close(crestAction(a, foe(), 12).damage, before + 6.15)
  const stale = foe()
  crest(a, stale, 12, [a])
  strike(a, stale, 12)
  stale.hp = 1
  strike(actor(''), stale, 15)
  assert.equal(a.souls, 1)
})

test('Ortus refreshes on a timely assist and keeps permanent power after the speed expires', () => {
  const a = actor('ortus')
  const b = foe()
  crest(a, b, 0, [a])
  strike(a, b, 2)
  b.hp = 1
  strike(actor(''), b, 6)
  assert.equal(a.ortusPower, 3)
  upkeep(a, 7, 0.125)
  assert.equal(a.buff.crestMove, 0.2)
  upkeep(a, 13, 0.125)
  assert.equal(a.buff.crestMove, undefined)
  assert.equal(a.ortusPower, 3)
})

test('Nex stores recent hits, applies the area rate to Buckshot and spends Sow only once', () => {
  const a = actor('nex')
  const b = foe(450)
  crest(a, b, 0, [a])
  assert.equal(a.activations, 0)
  strike(a, b, 0)
  const first = a.damage
  fire(a, b, 'alternative', 0.5)
  const second = a.damage - first
  const base = a.stats.physicalPower - a.base.physicalPower
  const expected = base + first * 0.18 + second * 0.08
  close(crestAction(a, b, 1).damage, expected)
  close(crestAction(a, b, 4.5).damage, base)
  const c = foe(500, 6)
  crest(a, b, 1, [a], [b, c])
  close(c.max - c.hp, expected)
  assert.equal(c.slow, 0.2)
  assert.deepEqual(a.sow, [])
})

test('Witchstalker cleanses first and heals for actual damage only on a subsequent hit', () => {
  const a = actor('witchstalker')
  const b = foe()
  a.hp -= 500
  a.rootUntil = 3
  crest(a, b, 1, [a])
  assert.equal(a.damage, 0)
  assert.equal(a.healing, 0)
  assert.equal(a.rootUntil, 0)
  strike(a, b, 2)
  close(a.healing, b.max * 0.08)
  strike(a, b, 3)
  close(a.healing, b.max * 0.08)
})

test('Abyssal Dart waits for travel and delays the teleport only while impaired', () => {
  const a = actor('abyssal-dart')
  const b = foe(2100)
  crest(a, b, 0, [a])
  a.rootUntil = 1
  advance(a, 0, 0.375)
  assert.equal(a.damage, 0)
  advance(a, 0.375, 0.5)
  assert.equal(a.damage, 10)
  assert.equal(a.x, 0)
  advance(a, 0.5, 1)
  assert.equal(a.x, 2100)
  assert.equal(b.slowUntil, 2)
  assert.equal(b.slow, 0.7)
  const c = actor('abyssal-dart')
  crest(c, b, 0, [c])
  c.ccUntil = 4
  advance(c, 0, 5)
  assert.equal(c.damage, 10)
  assert.equal(c.x, 0)
})

test('Brutallax extends on basic hits only while tenacity is live', () => {
  const a = actor('brutallax'),
    b = foe()
  a.silenceUntil = 1
  crest(a, b, 0, [a])
  strike(a, b, 3)
  upkeep(a, 4, 0.125)
  assert.equal(a.buff.tenacity, 100)
  upkeep(a, 4.5, 0.125)
  assert.equal(a.buff.tenacity, undefined)
  strike(a, b, 5)
  assert.equal(a.buff.tenacity, undefined)
})

test('Typhoon requires four stacks to dash and loses attack speed on expiry', () => {
  const a = actor('typhoon'),
    b = foe()
  const before = attackInterval(a, 0)
  for (let i = 0; i < 3; i++) strike(a, b, i)
  crest(a, b, 2, [a])
  assert.equal(a.activations, 0)
  strike(a, b, 3)
  assert.ok(attackInterval(a, 3) < before)
  b.x = 1500
  a.hp = 0.3 * a.max
  crest(a, b, 3, [a])
  assert.equal(a.x, -400)
  upkeep(a, 6, 0.125)
  close(attackInterval(a, 6), before)
})

test('Sanctification reaches nearby living allies and loses tenacity as soon as the shield breaks', () => {
  const a = actor('sanctification')
  const b = foe()
  const ally = actor('', 100),
    distant = actor('', 1100),
    dead = actor('')
  dead.hp = 0
  ally.hp *= 0.5
  crest(a, b, 0, [a, ally, distant, dead])
  close(ally.shields[0].amount, 150 + 0.08 * a.max)
  assert.equal(distant.shields.length + dead.shields.length, 0)
  applyControl(b, ally, { stun: 1.5 }, 0)
  close(ally.ccUntil, 1)
  ally.shields[0].amount = 0
  applyControl(b, ally, { stun: 1.5 }, 1)
  close(ally.ccUntil, 2.5)
})

test('Rift Walkers pulls within 625 units of the dash endpoint and respects movement immunity', () => {
  const a = actor('rift-walkers'),
    b = foe(900),
    c = foe(1026, 6),
    d = foe(600, 7)
  d.immuneUntil = 1
  crest(a, b, 0, [a], [b, c, d])
  assert.equal(a.x, 400)
  assert.equal(b.x, 400)
  assert.equal(c.x, 1026)
  assert.equal(d.x, 600)
})

test('Leafsong prevents enemy crest slows until the movement buff expires', () => {
  const a = actor('leafsong'),
    ally = actor(''),
    enemy = actor('voidgazer')
  crest(a, enemy, 0, [a, ally])
  crest(enemy, ally, 1, [enemy])
  assert.equal(ally.slowUntil, undefined)
  assert.equal(ally.buff.crestMove, 0.3)
  upkeep(ally, 4, 0.125)
  assert.equal(ally.buff.slowImmune, undefined)
  const dust = actor('pygmy-dust')
  crest(dust, ally, 4, [dust])
  assert.equal(ally.slowUntil, 7.5)
  assert.equal(ally.debuff.weaken, 0.3)
})

test('Florescence bounce requires proximity, low health and a per-hero cooldown', () => {
  const a = actor('florescence'),
    b = foe()
  a.hp *= 0.25
  crest(a, b, 0, [a])
  assert.equal(a.airborne, 1)
  a.x = 0
  upkeep(a, 4.875, 0.125)
  assert.equal(a.airborne, 1)
  upkeep(a, 5, 0.125)
  assert.equal(a.airborne, 6)
  a.x = 0
  upkeep(a, 12, 0.125)
  assert.equal(a.airborne, 6)
})

test('Florescence uses 110 units on placement and checks later jumps separately', () => {
  const a = actor('florescence')
  const edge = foe(110)
  const outside = foe(111, 6)
  for (const hero of [a, edge, outside]) hero.hp *= 0.25
  crest(a, edge, 0, [a], [edge, outside])
  assert.equal(edge.airborne, 1)
  assert.ok(!outside.airborne)
  outside.x = 300
  upkeep(a, 1, 0.125)
  assert.equal(outside.airborne, 2)
})

test('Time-Flux Band remembers cast position and restores missing mana after four seconds', () => {
  const a = actor('time-flux-band'),
    b = foe()
  a.mana = 0
  crest(a, b, 0, [a])
  a.x = 600
  upkeep(a, 3.875, 0.125)
  assert.equal(a.x, 600)
  upkeep(a, 4, 0.125)
  assert.equal(a.x, 0)
  close(a.mana, a.stats.mana * 0.2)
})

test('Tempest pulses seven times, splitting strikes across three heroes or reducing repeated damage', () => {
  for (const size of [1, 2, 3, 4]) {
    const a = actor('tempest')
    a.hp *= 0.5
    const foes = Array.from({ length: size }, (_, i) => foe(i * 100, 5 + i))
    const pulse = crestAction(a, foes[0], 0).buff.pulse
    crest(a, foes[0], 0, [a], foes)
    advance(a, 0, 8)
    close(a.damage, 7 * (Math.min(size, 3) + Math.max(3 - size, 0) * 0.2) * pulse)
    close(a.healing, 0.35 * a.damage)
  }
})

test('Iceskorn Talons persist on the ground and allies retain buffs for three seconds after leaving', () => {
  const a = actor('iceskorn-talons'),
    b = foe(),
    ally = actor('', 1000)
  crest(a, b, 0, [a, ally])
  assert.equal(ally.buff.power, undefined)
  assert.equal(b.slow, 0.1)
  ally.x = 0
  advance(a, 0, 1)
  assert.equal(ally.buff.power, 0.12)
  assert.equal(ally.buffs.length, 1)
  ally.x = 900
  advance(a, 1, 5)
  upkeep(ally, 4, 0.125)
  assert.equal(ally.buff.power, undefined)
  advance(a, 5, 8)
  assert.equal(a.field, null)
})

test('Winter’s Fury hits each enemy once as the zone expands, then debuffs expire independently', () => {
  const a = actor('winters-fury'),
    b = foe(400),
    c = foe(800, 6),
    d = foe(801, 7)
  crest(a, b, 0, [a], [b, c, d])
  advance(a, 0, 1.375)
  assert.equal(a.damage, 0)
  advance(a, 1.375, 1.5)
  const hit = 100 + 0.2 * a.stats.magicalPower
  close(a.damage, hit)
  advance(a, 1.5, 2.875)
  close(a.damage, hit)
  advance(a, 2.875, 3)
  close(a.damage, 2 * hit)
  close(c.max - c.hp, hit)
  close(d.max - d.hp, 0)
  assert.equal(b.slowDuration, 2.5)
  assert.equal(b.debuff.magicExpose, 0.1)
  const gravity = actor('gravitum')
  crest(gravity, b, 3, [gravity])
  upkeep(b, 4.5, 0.125)
  upkeep(c, 4.5, 0.125)
  assert.equal(b.debuff.magicExpose, undefined)
  assert.equal(c.debuff.magicExpose, 0.1)
  assert.equal(b.debuff.ground, true)
  upkeep(b, 5, 0.125)
  assert.equal(b.debuff.ground, undefined)
})

test('Gamma Gloop grounds on landing and slows late entrants without a second impact', () => {
  const a = actor('gamma-gloop'),
    b = foe(400),
    c = foe(720, 6)
  a.airborne = 1
  crest(a, b, 0, [a], [b, c])
  assert.equal(a.damage, 0)
  advance(a, 0, 1)
  assert.equal(b.debuff.ground, true)
  assert.equal(c.debuff.ground, undefined)
  c.x = 0
  advance(a, 1, 6)
  assert.equal(c.slow, 0.3)
  assert.equal(c.hp, c.max)
  assert.equal(a.field, null)
})

test('Judgement halves subsequent heals and Saphir’s Mantle replaces temporary growth with damage-based growth', () => {
  const a = actor('judgement'),
    b = foe(),
    c = foe(500, 6),
    d = foe(600, 7)
  a.stats.omnivamp = 0
  a.hp /= 2
  const heal = crestAction(a, b, 0).heal
  crest(a, b, 0, [a], [b, c, d])
  close(a.healing, 1.5 * heal)
  assert.equal(d.hp, d.max)
  const s = actor('saphirs-mantle')
  const max = s.max
  crest(s, b, 0, [s], [b, c, d])
  close(s.max, 1.1 * max)
  advance(s, 0, 6)
  close(s.max, max + s.damage * 0.2)
})

test('Razorback reflects pre-mitigation damage even when the attacker has magical armor', () => {
  const a = actor('razorback'),
    b = actor('')
  b.stats.magicalArmor = 100
  crest(a, b, 0, [a])
  strike(b, a, 1)
  close(b.max - b.hp, basicHit(b, a) * 0.15)
})
