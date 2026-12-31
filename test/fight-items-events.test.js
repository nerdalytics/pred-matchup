import assert from 'node:assert/strict'
import test from 'node:test'
import { itemCoverage } from '../item-coverage.js'
import { basic, cast, heal, upkeep } from '../combat-effects.js'
import {
  itemArmor,
  itemControl,
  itemImpact,
  itemJump,
  itemMovement,
  itemRebirth,
  itemSpeed,
} from '../fight-items.js'
import { fightSettings, newMatch, player } from '../match.js'
import { close, db, fighter, fire as castAbility } from '../qa/fight-fixture.js'
import { decodeMatch, encodeMatch } from '../share.js'

// Isolate the shop rules from character-specific spells. Use the same
// stat build, cast and basic attack pipelines as the full simulator.
const damage = { kind: 'magical', label: 'Spell', raw: 50, terms: [], factor: 1 }
const attack = { ...damage, kind: 'physical', raw: 20 }
function unit(index, ...items) {
  const a = fighter(index, index * 10, 'gadget', { items })
  a.p = { ...a.p, hero: 'test-fighter' }
  a.basics = [attack]
  a.stats.physicalArmor = 0
  a.max = a.hp = 5000
  a.melee = false
  return a
}
function pair(...items) {
  const a = unit(0, ...items)
  const b = unit(5)
  a.allies = b.foes = [a]
  b.allies = a.foes = [b]
  return { a, b }
}
const strike = (a, b, t, crit = false) => basic(a, b, t, () => (crit ? 0 : 0.999), a.foes)
const fire = (a, b, slot, t, type) =>
  cast(
    a,
    b,
    { slot, type, cost: 0, cooldown: 10, rows: [damage, damage] },
    t,
    () => 0,
    1,
    a.allies,
    0,
    a.foes,
  )
const tick = (a, t) => upkeep(a, t, 0.125, a.foes)

test('each non-crest catalogue entry has one explicit combat scope', () => {
  const ids = [...db.items.values()].filter((item) => item.tier !== 'crest').map((item) => item.id)
  assert.deepEqual(Object.keys(itemCoverage).sort(), ids.sort())
  for (const id of ids) {
    const { status, note } = itemCoverage[id]
    assert.ok(['stats', 'modeled', 'partial', 'outside', 'unmodeled'].includes(status), id)
    assert.ok(note.length > 10, id)
  }
})

test('Noxia needs a different spell, fires once per cast and observes cooldown', () => {
  const { a, b } = pair('noxia')
  fire(a, b, 'primary', 0)
  fire(a, b, 'primary', 1)
  close(a.damage, 200)
  fire(a, b, 'secondary', 2)
  close(a.damage, 600)
  fire(a, b, 'primary', 3)
  fire(a, b, 'secondary', 4)
  close(a.damage, 800)
  assert.equal(a.darkReady, 10)
})

test('a spell shield blocks both damage rows and their item triggers, then recharges', () => {
  const { a, b } = pair('mesmer')
  b.p.items = ['noxia', 'mutilator']
  fire(b, a, 'primary', 0)
  close(a.hp, a.max)
  assert.equal(b.eyes, undefined)
  fire(b, a, 'secondary', 1)
  close(a.hp, a.max - 100 - 0.035 * a.max)
  fire(b, a, 'primary', 60)
  close(a.hp, a.max - 100 - 0.035 * a.max)
})

test('casting primes a single Spellblade attack and the window can expire', () => {
  const { a, b } = pair('spell-slasher')
  fire(a, b, 'primary', 0)
  strike(a, b, 1)
  strike(a, b, 1.25)
  close(a.damage, 185)
  fire(a, b, 'primary', 2)
  strike(a, b, 2.25)
  close(a.damage, 305)
  fire(a, b, 'primary', 3)
  strike(a, b, 7)
  close(a.damage, 425)
})

test('Ashbringer critical and regular refunds only touch the remaining non-ultimate cooldowns', () => {
  const { a, b } = pair('ashbringer')
  a.stats.critChance = 25
  a.cd = { primary: 11, secondary: 1, ultimate: 23 }
  strike(a, b, 1)
  close(a.cd.primary, 10.2)
  strike(a, b, 2, true)
  close(a.cd.primary, 2 + 8.2 * 0.88)
  assert.equal(a.cd.ultimate, 23)
  assert.equal(a.cd.secondary, 1)
})

test('three-hit charges are per attacker. Splash excludes the primary cleave target', () => {
  const { a, b } = pair('spectra', 'barbaric-cleaver')
  const c = unit(6)
  a.foes.push(c)
  strike(a, b, 0)
  strike(a, b, 1)
  close(a.damage, 40 + 0.5 * a.stats.physicalPower * (1 - 10 / 700))
  close(b.hp, b.max - 40)
  strike(a, b, 2)
  close(b.hp, b.max - 60 - 114 * (1 + (0.75 * 60) / b.max))
  assert.equal(a.prisma, 0)
})

test('Momentum charges from successful attacks and spends on the next hit', () => {
  const { a, b } = pair('rapid-rapier')
  a.momentum = 0
  for (let i = 0; i < 9; i++) strike(a, b, i)
  assert.equal(a.momentum, 100)
  close(a.damage, 180)
  strike(a, b, 9)
  close(a.damage, 230)
  assert.equal(a.momentum, 12)
})

test('on-hit mana drain cannot remove more mana than remains', () => {
  const { a, b } = pair('claw-of-hermes')
  b.mana = 3
  strike(a, b, 0)
  assert.equal(b.mana, 0)
  close(a.damage, 22.25)
  strike(a, b, 0.75)
  close(a.damage, 42.25)
})

test('Marshal and Vanguardian auras include nearby allies, then end out of range', () => {
  const { a, b } = pair()
  const caster = unit(1, 'marshal', 'vanguardian')
  caster.x = 850
  a.allies.push(caster)
  tick(a, 0)
  close(itemSpeed(a, 0, 0), 15)
  close(itemArmor(b, a, 0, 'physical', 0, 'basic'), 15)
  strike(a, b, 0)
  close(a.damage, 20 + 10 + a.p.level)
  for (const [t, distance] of [
    [0.25, 851],
    [0.5, 1100],
  ]) {
    caster.x = distance
    tick(a, t)
    close(itemSpeed(a, t, 0), 15)
    close(itemArmor(b, a, t, 'physical', 0, 'basic'), 0)
  }
  caster.x = 1101
  tick(a, 1)
  close(itemSpeed(a, 1, 0), 0)
  close(itemArmor(b, a, 1, 'physical', 0, 'basic'), 0)
  strike(a, b, 1)
  close(a.damage, 40 + 10 + a.p.level)
})

test('Void Conduit shares its aura in both directions up to 1,100 units', () => {
  const { a } = pair('void-conduit')
  const ally = unit(1)
  ally.foes = a.foes
  ally.allies = a.allies
  a.allies.push(ally)
  for (const distance of [1100, 1101]) {
    ally.x = distance
    for (const target of [a, ally]) {
      tick(target, distance - 1100)
      assert.equal(target.conduit, distance === 1100)
    }
  }
})

test('Tainted Charm and Frostguard use separate ranges even before any basic hits', () => {
  for (const distance of [750, 751, 850, 851]) {
    const { a, b } = pair('tainted-charm', 'frostguard')
    b.x = distance
    tick(a, 0)
    tick(b, 0)
    assert.equal(b.charmed, distance <= 750)
    assert.equal(b.blight > 0, distance <= 750)
    close(itemSpeed(b, 0, 0), distance <= 850 ? -3.5 : 0)
  }
})

test('Frostwave hits through 650 units and shields for damage dealt to heroes in range', () => {
  const { a, b } = pair('frosted-lure')
  const other = unit(6)
  b.x = 650
  other.x = 651
  a.foes.push(other)
  tick(a, 0)
  tick(a, 4)
  const dealt = 80 + 0.04 * a.max
  close(b.max - b.hp, dealt)
  close(b.slowUntil, 5.5)
  close(other.hp, other.max)
  close(a.shields[0].amount, 1.5 * dealt)
})

test('Lunaria stores dealt damage then shares healing, speed and blight once', () => {
  const { a, b } = pair('lunaria', 'windcaller', 'tainted-totem')
  const ally = unit(1)
  ally.hp -= 200
  strike(a, b, 0)
  heal(ally, 80, 0.5, a)
  close(ally.hp, ally.max - 115)
  close(a.incandescence, 0)
  close(itemMovement(ally, 1), 1.08)
  strike(ally, b, 3)
  b.hp -= 100
  const hp = b.hp
  heal(b, 100, 4)
  close(b.hp, hp + 55)
  close(itemMovement(ally, 4), 1)
})

test('Truesilver only explodes once when the shield ends', () => {
  const { a, b } = pair('truesilver-bracelet')
  fire(a, b, 'ultimate', 0)
  const shield = a.reprisal
  assert.ok(a.shields.includes(shield))
  tick(a, 4)
  close(a.damage, 100 + shield.initial * 0.4)
  assert.equal(a.reprisal, null)
  tick(a, 4.125)
  close(a.damage, 100 + shield.initial * 0.4)
})

test('Shadebinder splashes 250 units from the target with equipment haste only', () => {
  const a = fighter(0, 0, 'wraith', {
    items: ['shadebinder'],
    crest: 'winters-fury',
    conditions: { drone: 1 },
  })
  const b = unit(5)
  const edge = unit(6)
  const outside = unit(7)
  b.x = 500
  edge.x = 750
  outside.x = 751
  a.foes = [b, edge, outside]
  // Shadebinder and the crest grant 15 and 8 haste. The drone's 10 only shortens cooldowns.
  close(a.stats.abilityHaste, 33)
  for (const t of [0, 1]) strike(a, b, t)
  close(edge.max - edge.hp, 0)
  strike(a, b, 2)
  close(edge.max - edge.hp, 25 + 0.25 * a.stats.magicalPower + 15 + 8)
  close(outside.max - outside.hp, 0)
})

test('Vortex and Enra protection activate on control with independent cooldowns', () => {
  const { a, b } = pair('vortex-stone', 'dawnstar')
  a.cd = { primary: 12, ultimate: 25 }
  const wearer = unit(6, 'enras-blessing')
  wearer.max = 4000
  wearer.hp = 1500
  b.allies.push(wearer)
  const protect = (target, amount, until) => target.shields.push({ amount, until })
  for (const t of [2, 3]) itemControl(a, b, t, { protect })
  close(a.cd.primary, 10)
  close(a.cd.ultimate, 25)
  assert.equal(a.shields.length, 1)
  assert.equal(b.shields.length, 1)
  close(b.shields[0].amount, 50 + 0.3 * wearer.stats.magicalPower + 0.08 * wearer.max)
  close(a.shields[0].amount, a.max * 0.05)
  close(itemSpeed(a, 3, 0), 30)
  close(itemImpact(b, a, 3, 'magical', 'primary', 100), 95)
})

test('takedowns refund basic and ultimate cooldowns separately. Rebirth waits three seconds', () => {
  const { a, b } = pair('amulet-of-chaos', 'astral-catalyst', 'overlord')
  a.cd = { primary: 12, ultimate: 22 }
  a.p.conditions.devourerUnits = 96
  b.p.items = ['rebirth']
  b.hp = 1
  strike(a, b, 2)
  close(a.cd.primary, 5.5)
  close(a.cd.ultimate, 17)
  close(a.max, 5130)
  itemRebirth(b, 4.875)
  close(b.hp, 0)
  itemRebirth(b, 5)
  close(b.hp, b.base.health / 2)
  b.hp = 1
  strike(a, b, 6)
  itemRebirth(b, 9)
  close(b.hp, 0)
})

test('all shop items can enter combat, take and deal damage, cast and expire without invalid values', () => {
  for (const id of Object.keys(itemCoverage)) {
    const { a, b } = pair(id)
    const ally = unit(1),
      foe = unit(6)
    a.allies.push(ally)
    b.allies.push(foe)
    const protect = (target, amount, until) => target.shields.push({ amount, until })
    a.hp *= 0.35
    b.hp *= 0.35
    ally.hp *= 0.5
    for (const t of [0, 0.75, 1, 2, 3, 4, 5, 6, 8, 10]) {
      tick(a, t)
      tick(b, t)
      if (t === 0) fire(a, b, 'primary', t, 'MOBILITY')
      if (t === 1) fire(a, b, 'ultimate', t)
      if (t === 2) fire(b, a, 'primary', t)
      if (t === 3) itemControl(a, b, t, { protect })
      if (a.hp && b.hp) strike(a, b, t)
      if (a.hp && b.hp) strike(b, a, t)
      heal(ally, 20, t, a)
      for (const n of [
        a.damage,
        a.hp,
        a.max,
        a.mana,
        a.healing,
        b.hp,
        ally.hp,
        foe.hp,
        itemSpeed(a, t, 0),
        itemMovement(a, t),
      ])
        assert.ok(Number.isFinite(n), id)
    }
  }
})

test('shared terrain and starting item charges survive a bookmarked match', async () => {
  const m = newMatch()
  m.fight = fightSettings({ terrain: 'jungle' })
  m.players[0] = {
    ...player('grux'),
    items: ['gaia-greaves', 'omen', 'galaxy-greaves', 'tainted-scepter', 'solstice', ''],
    conditions: { tremor: 80, momentum: 92, zeroG: 32, malice: 0, pendulum: 97 },
  }
  const decoded = await decodeMatch(db, await encodeMatch(m))
  assert.equal(decoded.fight.terrain, 'jungle')
  assert.deepEqual(decoded.players[0].conditions, {
    tremor: 80,
    momentum: 92,
    zeroG: 32,
    malice: 0,
    pendulum: 97,
  })
  assert.equal(fightSettings({ terrain: 'unknown' }).terrain, 'open')
})

test('Tremor charges provide movement, decay under control and are spent once', () => {
  const { a, b } = pair('gaia-greaves')
  a.p.conditions.tremor = 100
  tick(a, 0)
  close(itemMovement(a, 0), 1 + 40 / a.stats.movementSpeed)
  a.ccUntil = 1.5
  for (let i = 1; i <= 8; i++) tick(a, i / 8)
  close(a.tremor, 50)
  strike(a, b, 1.5)
  close(a.damage, 20 + 0.5 * (40 + 0.6 * a.base.physicalPower + 0.04 * (a.max - a.base.health)))
  close(itemMovement(a, 1.5), 1)
  close(a.tremor, 0)
  close(a.p.conditions.tremor, 100)
})

test('Gaussian Greaves waits for landing and cannot fire twice in the cooldown', () => {
  const { a, b } = pair('gaussian-greaves')
  const other = unit(6)
  b.x = 350
  other.x = 351
  a.foes.push(other)
  a.airborne = 1
  itemJump(a, 0)
  tick(a, 0.5)
  close(a.damage, 0)
  tick(a, 1)
  close(a.damage, 120 + 0.7 * (a.stats.magicalPower ?? 0))
  close(b.slowUntil, 2.75)
  close(other.hp, other.max)
  itemJump(a, 4)
  tick(a, 4.125)
  close(a.damage, 120 + 0.7 * (a.stats.magicalPower ?? 0))
})

test('Spirit of Amir switches between jungle lifesteal and lane power', () => {
  const { a, b } = pair('spirit-of-amir')
  a.terrain = 'jungle'
  a.hp -= 100
  tick(a, 0)
  fire(a, b, 'primary', 0)
  close(a.healing, 8)
  close(a.itemMagic, 0)
  a.terrain = 'open'
  tick(a, 1)
  close(a.itemMagic, 0.08 * a.stats.magicalPower)
  fire(a, b, 'primary', 1)
  close(a.healing, 8)
})

test('Stigmata ticks four times per spell with no early or extra tick', () => {
  const { a, b } = pair('stigmata')
  fire(a, b, 'primary', 0)
  tick(b, 0.625)
  close(a.damage, 100)
  tick(b, 0.75)
  close(a.damage, 105)
  tick(b, 3)
  tick(b, 3.75)
  close(a.damage, 120)
})

test('Farseer rewards ranged casts only once per cooldown', () => {
  const { a, b } = pair('soulbinder')
  b.x = 1450
  fire(a, b, 'primary', 0)
  fire(a, b, 'secondary', 1)
  close(a.damage, 216)
  tick(a, 1)
  close(a.itemMagic, 1)
  fire(a, b, 'secondary', 8)
  tick(a, 8)
  close(a.itemMagic, 2)
})

test('Malady reserves its cooldown before nested damage and recharges on takedown', () => {
  const { a, b } = pair('malady')
  b.hp = 1600
  strike(a, b, 0)
  close(a.demise, 1)
  strike(a, b, 1)
  close(a.demise, 1)
  b.hp = 1
  strike(a, b, 2)
  close(a.demiseReady, 2)
})

test('outside-combat speed ends on first damage. Camouflage boost persists briefly after a spell', () => {
  const { a, b } = pair('galaxy-greaves', 'echelon-cloak')
  close(itemMovement(a, 0), 1.07)
  tick(a, 0)
  tick(a, 2)
  fire(a, b, 'primary', 2)
  close(a.damage, 108)
  close(itemMovement(a, 2), 1)
  fire(a, b, 'primary', 5)
  close(a.damage, 208)
})

test('Scattershot copies half of eligible item hits to two nearby targets without firing recursively', () => {
  const { a, b } = pair('scattershot', 'composite-bow', 'mutilator')
  const nearby = unit(6),
    second = unit(7),
    far = unit(8)
  a.foes.push(far, second, nearby)
  strike(a, b, 0)
  const rider = 15 + 0.01 * b.max
  close(b.max - b.hp, 20 + rider)
  for (const target of [nearby, second])
    close(target.max - target.hp, 0.4 * a.stats.physicalPower + 0.5 * rider)
  close(far.hp, far.max)
  const previous = nearby.hp
  strike(a, b, 0.5)
  close(nearby.hp, previous)
})

test('Storm Breaker charges are consumed once and its damage uses active hero, crest and item power', () => {
  const { a, b } = pair('storm-breaker', 'prophecy')
  const nearby = unit(6),
    far = unit(7)
  far.x = 1600
  a.foes.push(nearby, far)
  a.p.conditions.momentum = 100
  a.heroPower = 10
  a.ortusPower = 6
  a.heroMagic = 11
  a.obeliskPower = 2
  a.itemMagic = 7
  strike(a, b, 0)
  const chain = 70 + 0.2 * (a.stats.physicalPower + 10 + 6)
  const rider = 20 + 0.15 * ((a.stats.magicalPower ?? 0) + 11 + 2 + 7)
  close(b.max - b.hp, 20 + chain + 2 * rider)
  close(nearby.max - nearby.hp, chain + rider)
  close(far.hp, far.max)
  close(a.momentum, 12)
})

test('Storm Breaker bounces to the closest new hero within 500 units of the last impact', () => {
  const { a, b } = pair('storm-breaker')
  const near = unit(6),
    next = unit(7),
    other = unit(8)
  b.x = 0
  near.x = 499
  next.x = 999
  other.x = -500
  a.foes.push(other, next, near)
  strike(a, b, 0)
  const bolt = 70 + 0.2 * a.stats.physicalPower
  close(near.max - near.hp, bolt)
  close(next.max - next.hp, bolt)
  close(other.hp, other.max)
})

test('charged hits use magic armor but scale with bonus (Hawk) or total (Storm) physical power', () => {
  const { a, b } = pair('lightning-hawk', 'storm-breaker')
  b.stats.magicalArmor = 100
  b.stats.physicalArmor = 300
  const hawk = 40 + 0.2 * (a.stats.physicalPower - a.base.physicalPower)
  const storm = 70 + 0.2 * a.stats.physicalPower
  strike(a, b, 0)
  close(a.damage, 20 / 4 + (hawk + storm) / 2)
})

test('Curse of Pain uses each hero’s own armor and stops self-damage at 35% health', () => {
  const { a, b } = pair('cursed-scroll')
  a.stats.physicalArmor = 100
  a.buff.armor = 0.5
  a.stats.physicalPenetration = 10
  b.stats.physicalArmor = 310
  const pain = 20 + 0.02 * a.max
  strike(a, b, 0)
  close(a.max - a.hp, pain / 2.5)
  close(b.max - b.hp, (20 + pain) / 4)
  a.hp = a.max * 0.35 + 1
  strike(a, b, 1)
  close(a.hp, a.max * 0.35)
  a.hp -= 10
  strike(a, b, 2)
  close(a.hp, a.max * 0.35 - 10)
})

test('Blighted Thorns scales with bonus physical armor and deals magical damage over three seconds', () => {
  const { a, b } = pair()
  b.p.items = ['tainted-guard']
  b.stats.physicalArmor = b.base.physicalArmor + 55
  b.buff.armor = 0.2
  b.itemFactor = 1.1
  a.stats.magicalArmor = 100
  strike(a, b, 0)
  assert.equal(a.blight, 3)
  for (let t = 1; t <= 3; t++) {
    upkeep(a, t, 1)
    const bonus = 1.2 * b.stats.physicalArmor - b.base.physicalArmor
    close(b.damage, ((30 + 0.3 * bonus) * 1.1 * t) / 3 / 2)
  }
})

test('Shield damage uses magic defenses, does not repeat and cannot exceed the active shield', () => {
  for (const [id, rate] of [
    ['demon-edge', 0.45],
    ['astral-catalyst', 0.4],
  ]) {
    for (const shield of [0, 1, 200]) {
      const { a, b } = pair(id)
      b.stats.magicalArmor = 100
      b.shields.push({ amount: shield, until: 1 })
      strike(a, b, 0)
      const consumed = shield - b.shields[0].amount
      close(consumed + a.damage, 20 + Math.min(shield, (20 * rate) / 2))
      assert.equal(a.demonicUntil, id === 'demon-edge' && shield ? 2 : undefined)
    }
  }
})

test('Only the critical basic takes the Warden’s Faith penalty, not noncritical physical procs', () => {
  const { a, b } = pair('sky-splitter', 'resolution')
  a.stats.critChance = 100
  b.p.items = ['wardens-faith']
  b.stats.physicalArmor = 100 + a.stats.physicalPenetration
  strike(a, b, 0, true)
  close(a.damage, (20 * 1.5 * 0.8 + 0.025 * a.stats.mana + 0.035 * b.max) / 2)
})

test('physical on-hit effects stay separate from the basic attack’s lifesteal', () => {
  const { a, b } = pair('sky-splitter', 'resolution')
  a.stats.lifesteal = 25
  a.hp = a.max / 2
  strike(a, b, 0)
  close(a.damage, 20 + 0.025 * a.stats.mana + 0.035 * b.max)
  close(a.healing, 20 * 0.25)
})

test('melee Onixian Quiver scales Tainted Rounds and Nuclear Rounds with total crit chance', () => {
  const { a, b } = pair('onixian-quiver', 'tainted-rounds', 'nuclear-rounds')
  a.melee = true
  b.stats.magicalArmor = 100
  const points = a.stats.critChance * 1.25
  const magic = 0.1 * (a.stats.physicalPower - a.base.physicalPower) + 0.2 * points
  strike(a, b, 0)
  close(a.damage, 20 + (magic * (1 + 20 / b.max)) / 2)
  close(itemImpact(a, b, 0, 'physical', 'primary', 100), 110 + points / 10)
})

test('Bandit’s Toll adds true damage per cooling basic ability and excludes the ultimate', () => {
  const { a, b } = pair('bandits-toll')
  a.cd = { primary: 2, secondary: 3, alternative: 1, ultimate: 4 }
  b.stats.physicalArmor = b.stats.magicalArmor = 300
  strike(a, b, 1)
  close(a.damage, 20 / 4 + 15 + 0.04 * a.stats.physicalPower * 2)
})

test('Grim’s Inverter converts his basic attack, leaving Eviscerator physical', () => {
  const a = fighter(0, 0, 'grim-exe', { level: 1 })
  const b = unit(5)
  b.stats.magicalArmor = 100
  b.stats.physicalArmor = 300
  a.buff.onHit = 20
  strike(a, b, 0)
  close(a.damage, a.basics[0].value / 2 + 20 / 4)
})

test('Vyzar counts one Scorn for Double Pain despite two on-hits and releases physical damage', () => {
  const a = fighter(0, 0, 'grux', { items: ['vyzar-carapace'] })
  const b = unit(5)
  b.stats.physicalArmor = 100
  castAbility(a, b, 'alternative', 0)
  assert.equal(a.scorn.get(b), 1)
  strike(a, b, 1)
  assert.equal(a.scorn.get(b), 2)
  const before = a.damage
  strike(a, b, 2)
  close(a.damage - before, (a.basics[0].value + 170) / 2)
  assert.equal(a.scorn.size, 0)
})

test('Arcane Might and Mindflare amplify magical abilities only', () => {
  const { a, b } = pair('caustica', 'claw-of-hermes')
  b.stats.magicalArmor = b.base.magicalArmor + 100
  b.mana = b.stats.mana / 2
  close(itemImpact(a, b, 0, 'magical', 'primary', 100), 100 * 1.2 * 1.06)
  close(itemImpact(a, b, 0, 'physical', 'primary', 100), 100)
  close(itemImpact(a, b, 0, 'magical', 'basic', 100), 100)
  b.hp = b.max / 2
  close(itemImpact(a, b, 0, 'magical', 'primary', 100), 106)
})

test('Lumos counts previously recorded progress once and obeys the cap across new takedowns', () => {
  const { a, b } = pair('luxforge-lantern')
  a.p.conditions.lanternTakedowns = 14
  for (const target of [b, unit(6)]) {
    target.hp = 1
    strike(a, target, 1)
  }
  tick(a, 1)
  close(a.itemPower, 2)
})

test('a defensive ward absorbs a hostile cast before it can apply a burn or slow', () => {
  const { a, b } = pair('spellbreaker')
  b.p.items = ['stigmata', 'dreambinder']
  tick(a, 0)
  close(a.itemMagic, 0.15 * a.stats.magicalPower)
  fire(b, a, 'primary', 1)
  assert.equal(a.hexfire, undefined)
  assert.equal(a.slowUntil, undefined)
  tick(a, 1.125)
  close(a.itemMagic, 0)
  fire(b, a, 'primary', 2)
  assert.equal(a.hexfire.size, 1)
  close(a.slowUntil, 3)
})

test('Giant’s Ring refunds are rate limited and double during the ultimate window', () => {
  const { a, b } = pair('giants-ring')
  a.cd.primary = 10
  strike(b, a, 0)
  strike(b, a, 0.25)
  close(a.cd.primary, 9.75)
  fire(a, b, 'ultimate', 1)
  strike(b, a, 1.125)
  close(a.cd.primary, 9.25)
  close(itemImpact(b, a, 1.25, 'magical', 'primary', 100), 92)
  close(itemImpact(b, a, 7, 'magical', 'primary', 100), 100)
})
