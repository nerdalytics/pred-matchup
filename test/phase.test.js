import { strict as assert } from 'node:assert'
import test from 'node:test'
import { attackInterval, canDirectAid, upkeep } from '../combat-effects.js'
import { skirmish } from '../fight.js'
import { basicHit, hitValue } from '../fight-profile.js'
import { fightSettings } from '../match.js'
import { fluxMovement, phaseBlink, phaseReady, tryPhasePull } from '../phase.js'
import { gap } from '../position.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

test('link uses the requested seat even at full health, shares both powers and breaks after a range grace period', () => {
  const a = fighter(0, 0, 'phase', { items: ['codex'] })
  const b = fighter(5, 500, 'murdock')
  const carry = fighter(1, 10, 'murdock', { role: 'Carry' })
  const ally = fighter(2, 1566, 'murdock')
  const team = [a, carry, ally]
  const before = basicHit(ally, b)
  assert.ok(canDirectAid(a.p))
  assert.equal(phaseReady(a, spell(a, 'alternative'), b, 0, [a]), false)
  a.aidFocus = 2
  fire(a, b, 'alternative', 0, team)
  assert.equal(a.casts, 0)
  assert.equal(a.mana, a.stats.mana)
  ally.x = 1565
  fire(a, b, 'alternative', 0, team)
  assert.equal(a.phaseLink.ally, ally)
  assert.equal(carry.linkPower, undefined)
  assert.equal(a.targets[5], 0)
  close(basicHit(ally, b), before + ally.stats.physicalPower * 0.07 * 0.9)
  close(hitValue(spell(a, 'primary').rows[0], a, b), 215 + 12 * 1.07 * 0.8)
  ally.x = 1701
  upkeep(ally, 0.125, 0.125)
  upkeep(a, 1, 0.125)
  assert.equal(a.phaseLink.ally, ally)
  ally.x = 1700
  upkeep(a, 1.125, 0.125)
  ally.x = 1701
  upkeep(a, 1.25, 0.125)
  upkeep(a, 2.25, 0.125)
  assert.equal(a.phaseLink, null)
  close(basicHit(ally, b), before)
  assert.equal(a.linkPower, 0)
})

test('automatic Link prefers the carry and drops instantly on separation or death', () => {
  const a = fighter(0, 0, 'phase')
  const b = fighter(5, 1000, 'murdock')
  const ally = fighter(1, 200, 'steel')
  const carry = fighter(2, 300, 'murdock', { role: 'Carry' })
  fire(a, b, 'alternative', 0, [a, ally, carry])
  assert.equal(a.phaseLink.ally, carry)
  carry.x = 2100
  upkeep(a, 0.125, 0.125)
  assert.equal(carry.linkPower, 0)
  fire(a, b, 'alternative', 16, [a, ally])
  a.hp = 0
  upkeep(ally, 16.125, 0.125)
  assert.equal(ally.linkPower, 0)
})

test('Protect brings a wounded partner away from the attacker over 0.7s and credits the landing once', () => {
  const a = fighter(0, 0, 'phase')
  const ally = fighter(1, 900, 'murdock')
  const b = fighter(5, 900, 'steel')
  ally.y = 1200
  b.y = 1100
  a.style = 'protect'
  fire(a, b, 'alternative', 0, [a, ally])
  ally.hp = ally.max * 0.45
  const mana = a.mana
  const before = gap(ally, b)
  assert.ok(tryPhasePull(a, b, 1, [b]))
  close(ally.airborne, 1.7)
  close(gap(ally, b), before)
  close(a.cd.alternative, 1 + spell(a, 'alternative').cooldown)
  close(a.mana, mana)
  assert.equal(a.casts, 1)
  assert.equal(ally.catalyst.length, 1)
  advance(ally, 1, 1.25)
  close(gap(ally, a), 1500 * (1 - 0.25 / 0.7))
  assert.ok(!a.given?.[ally.index]?.rescue)
  a.x = -100
  advance(ally, 1.25, 1.75)
  close(ally.x, 0)
  close(ally.y, 0)
  assert.ok(gap(ally, b) > before + 1000)
  assert.equal(a.given[ally.index].rescue, 1)
  assert.equal(a.phaseLink.ally, ally)
  ally.x = 900
  ally.y = 1200
  assert.equal(tryPhasePull(a, b, 2, [b]), false)
  assert.ok(tryPhasePull(a, b, a.cd.alternative, [b]))
})

test('Phase refuses a rescue through immobilization, unsafe landings or an inactive link', () => {
  const a = fighter(0, 0, 'phase')
  const b = fighter(5, 950, 'steel')
  const ally = fighter(1, 800, 'murdock')
  const other = fighter(6, 100, 'khaimera')
  fire(a, b, 'alternative', 0, [a, ally])
  ally.hp = ally.max * 0.25
  for (const change of [
    { rootUntil: 2 },
    { ccUntil: 2 },
    { channelUntil: 2 },
    { airborne: 2 },
    { immuneUntil: 2 },
    { buff: { stasis: true } },
  ]) {
    const saved = { ...ally }
    Object.assign(ally, change)
    assert.equal(tryPhasePull(a, b, 1, [b]), false)
    for (const key of Object.keys(change)) ally[key] = saved[key]
  }
  a.silenceUntil = 2
  assert.equal(tryPhasePull(a, b, 1, [b]), false)
  a.silenceUntil = 0
  assert.equal(tryPhasePull(a, b, 1, [b, other]), false)
  a.side = 0
  a.tower = { side: 1, x: -1200, y: 0 }
  assert.equal(tryPhasePull(a, b, 1, [b]), false)
  a.tower = null
  b.x = 450
  assert.equal(tryPhasePull(a, b, 1, [b]), false)
  b.x = 2000
  assert.equal(tryPhasePull(a, b, 1, [b]), false)
  ally.x = 2100
  assert.equal(tryPhasePull(a, b, 1, [b]), false)
  assert.equal(a.phaseLink, null)
  assert.ok(!a.given)
})

test('an interrupted flight leaves the partner in place and does not report a rescue', () => {
  for (const cause of ['root', 'ground', 'death']) {
    const a = fighter(0, 0, 'phase')
    const ally = fighter(1, 1200, 'murdock')
    const b = fighter(5, 1300, 'steel')
    fire(a, b, 'alternative', 0, [a, ally])
    ally.hp = ally.max * 0.25
    assert.ok(tryPhasePull(a, b, 1, [b]))
    advance(ally, 1, 1.25)
    const at = ally.x
    if (cause === 'root') ally.rootUntil = 2
    else if (cause === 'ground') ally.debuff.ground = true
    else a.hp = 0
    advance(ally, 1.25, 2)
    close(ally.x, at)
    assert.ok(ally.airborne <= 1.375)
    assert.ok(!a.given?.[ally.index]?.rescue)
  }
})

test('Pressure closes a healthy priority teammate’s attack gap only for an isolated, compatible target', () => {
  const a = fighter(0, 0, 'phase')
  const ally = fighter(1, -900, 'steel')
  const carry = fighter(2, 0, 'murdock', { role: 'Carry' })
  const b = fighter(5, 200, 'murdock')
  const other = fighter(6, 250, 'khaimera')
  a.aidFocus = ally.index
  fire(a, b, 'alternative', 0, [a, carry, ally])
  assert.ok(gap(ally, b) > ally.range)
  a.style = 'protect'
  assert.equal(tryPhasePull(a, b, 1, [b]), false)
  a.style = 'auto'
  assert.equal(tryPhasePull(a, b, 1, [b]), false)
  a.style = 'pressure'
  assert.equal(tryPhasePull(a, b, 1, [b, other]), false)
  ally.focus = other.index
  assert.equal(tryPhasePull(a, b, 1, [b]), false)
  ally.focus = b.index
  ally.hp *= 0.6
  assert.equal(tryPhasePull(a, b, 1, [b]), false)
  ally.hp = ally.max
  assert.ok(tryPhasePull(a, b, 1, [b]))
  advance(ally, 1, 1.75)
  assert.ok(gap(ally, b) <= ally.range)
  assert.ok(a.interactions.has('Telekinetic Link · engage'))
  assert.ok(!a.given?.[ally.index]?.rescue)
  assert.ok(!carry.airborne)
})

test('a hostile hook during flight cannot be undone by the scheduled Link landing', () => {
  const a = fighter(0, 0, 'phase')
  const ally = fighter(1, 1200, 'murdock')
  const b = fighter(5, 1300, 'riktor')
  ally.hp *= 0.25
  fire(a, b, 'alternative', 0, [a, ally])
  advance(ally, 0, 0.125)
  assert.ok(ally.x < 1200 && ally.airborne > 0.125)
  fire(b, ally, 'alternative', 0.125, [b], [ally, a])
  advance(b, 0.125, 0.25)
  close(gap(b, ally), 0)
  advance(ally, 0.125, 1)
  close(gap(b, ally), 0)
  assert.ok(!a.given?.[ally.index]?.rescue)
})

test('automatic Link reactivation follows the selected plan and teammate in a group fight', () => {
  for (const [style, seed, event] of [
    ['protect', 1, 'rescue'],
    ['pressure', 62, 'engage'],
  ]) {
    const engage = style === 'pressure'
    const side = { aim: 100, blink: 'off', kite: !engage }
    const settings = fightSettings({ seconds: 5, sides: [side, side] })
    const ally = fighter(1, 0, engage ? 'grux' : 'murdock', { hp: engage ? 100 : 50 })
    const enemy = fighter(5, 0, engage ? 'murdock' : 'grux')
    ally.spells = []
    if (engage) enemy.spells = []
    const profiles = [fighter(0, 0, 'phase'), ally]
    profiles[5] = enemy
    const group = { seats: [0, 1, 5], plans: { 0: { style, aid: 1, target: 5 } } }
    // The enemy closes after linking, so the rescue requires a later reactivation.
    if (!engage) group.plans[5] = { target: 1 }
    const [phase] = skirmish(profiles, settings, seed, group).fighters
    assert.ok(phase.interactions.includes(`Telekinetic Link · ${event}`))
    assert.equal(
      phase.aid.some((x) => x.seat === 1 && x.rescue),
      !engage,
    )
  }
})

test('Essence Catalyst stacks even on a missed cast, with mana and actual healing credited to the link', () => {
  const a = fighter(0, 0, 'phase', { augment: 'psychic-support' })
  const ally = fighter(1, 200, 'murdock')
  const b = fighter(5, 100, 'steel')
  a.hp -= 200
  ally.hp -= 200
  ally.mana -= 200
  fire(a, b, 'alternative', 0, [a, ally])
  fire(a, b, 'primary', 0, [a, ally], [b], () => 1)
  assert.equal(a.damage, 0)
  advance(ally, 0, 1.5)
  close(ally.healing, 61)
  close(ally.mana, ally.stats.mana - 176)
  advance(ally, 1.5, 4)
  advance(a, 0, 4)
  close(a.healing, 122)
  close(ally.healing, 122)
  close(ally.mana, ally.stats.mana - 152)
  close(a.given[1].healing, 122)
  assert.equal(a.given[0], undefined)
  assert.equal(a.catalyst, null)
})

test('overlapping flares deal 140% with one trigger, while a distant ally can deliver the only hit', () => {
  const a = fighter(0, 0, 'phase', { eternal: 'knell' })
  const ally = fighter(1, 650, 'murdock')
  const b = fighter(5, 350, 'steel')
  const c = fighter(6, 1050, 'steel')
  const d = fighter(7, 1051, 'steel')
  fire(a, b, 'alternative', 0, [a, ally])
  assert.ok(phaseReady(a, spell(a, 'primary'), c, 1, [a, ally]))
  assert.equal(phaseReady(a, spell(a, 'primary'), d, 1, [a, ally]), false)
  const mana = a.mana
  phaseBlink(a, 1)
  assert.equal(a.mana, mana - 40)
  assert.equal(a.phaseBlinkReady, 61)
  fire(a, b, 'primary', 2, [a, ally], [b, c, d])
  close(b.max - b.hp, 215 * 1.4 * 1.15)
  close(c.max - c.hp, 215 * 1.15)
  assert.equal(d.hp, d.max)
  assert.equal(b.rustStacks, 1)
  assert.equal(a.phaseBlinkReady, 4.5)
  assert.ok(a.interactions.has('Flare hit twice'))
})

test('Hyperflux shares eight seconds of speed, Kindred healing and basic ability haste without advancing ultimates', () => {
  const a = fighter(0, 0, 'phase', { augment: 'kindred-surge' })
  const ally = fighter(1, 200, 'murdock')
  const b = fighter(5, 1400, 'steel')
  const baseInterval = attackInterval(ally, 0)
  fire(a, b, 'alternative', 0, [a, ally])
  assert.ok(phaseReady(a, spell(a, 'ultimate'), b, 0, [a, ally]))
  advance(ally, 0, 3)
  ally.hp -= 400
  ally.cd = { primary: 20, ultimate: 55 }
  ally.stats.abilityHaste = 60
  fire(a, b, 'ultimate', 3, [a, ally])
  assert.equal(a.flux.speed, 75)
  assert.equal(ally.flux.haste, 80)
  assert.ok(attackInterval(ally, 3) < baseInterval)
  close(fluxMovement(ally, 7), 1.225)
  advance(ally, 3, 12)
  close(ally.cd.primary, 16)
  assert.equal(ally.cd.ultimate, 55)
  close(ally.healing, 61 + ally.max * 0.012 * 8)
  assert.equal(ally.flux, null)
  assert.equal(attackInterval(ally, 12), baseInterval)
  assert.equal(fluxMovement(ally, 12), 1)
})

test('Energy Lance must sustain eight hits to root, resets stacks on a miss streak and stops on a stun', () => {
  const a = fighter(0, 0, 'phase', { augment: 'final-flash' })
  const b = fighter(5, 1611, 'steel')
  assert.equal(phaseReady(a, spell(a, 'secondary'), b, 0, [a]), false)
  b.x = 1610
  fire(a, b, 'secondary', 0)
  advance(a, 0, 1.875)
  assert.equal(b.rootUntil, undefined)
  close(fluxMovement(b, 1.875), 0.79)
  advance(a, 1.875, 2.5)
  close(b.rootUntil, 3.4)
  assert.ok(a.interactions.has('Lance rooted a hero'))
  close(a.damage, 240 * 1.7)
  const c = fighter(0, 0, 'phase')
  const d = fighter(5, 2200, 'steel')
  const rolls = [0, 0, 1, 1]
  fire(c, d, 'secondary', 0, [c], [d], () => rolls.shift() ?? 0)
  advance(c, 0, 2.25)
  c.ccUntil = 4
  advance(c, 2.25, 3)
  assert.equal(d.rootUntil, undefined)
  close(c.damage, 240 * 0.7)
  assert.equal(c.lance, null)
  close(c.channelUntil, 2.375)
})

test('Lance ends early on silence or stasis while a root alone permits all ten pulses', () => {
  for (const condition of ['silence', 'stasis', 'root']) {
    const a = fighter(0, 0, 'phase')
    const b = fighter(5, 1200, 'steel')
    fire(a, b, 'secondary', 0)
    close(a.channelUntil, 2.5)
    advance(a, 0, 0.5)
    if (condition === 'silence') a.silenceUntil = 1
    if (condition === 'stasis') a.buff.stasis = true
    if (condition === 'root') a.rootUntil = 1
    advance(a, 0.5, 2.5)
    close(a.damage, condition === 'root' ? 240 : 48)
    close(a.channelUntil, condition === 'root' ? 2.5 : 0.625)
    assert.equal(a.lance, null)
  }
})

test('Riplash interrupts Lance immediately, without needing a stun or silence', () => {
  const a = fighter(0, 0, 'phase')
  const b = fighter(5, 350, 'riktor')
  fire(a, b, 'secondary', 0)
  advance(a, 0, 0.5)
  fire(b, a, 'alternative', 0.5)
  advance(b, 0.5, 0.625)
  close(gap(a, b), 0)
  assert.equal(a.lance, null)
  close(a.channelUntil, 0.625)
  advance(a, 0.5, 2.5)
  close(a.damage, 48)
})
