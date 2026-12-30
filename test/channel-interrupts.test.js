import assert from 'node:assert/strict'
import test from 'node:test'
import { applyControl, cleanse } from '../cc.js'
import { ccBuffered } from '../cc-buffering.js'
import { basic } from '../combat-effects.js'
import { skirmish } from '../fight.js'
import { itemCrit } from '../item-stats-combat.js'
import { fightSettings } from '../match.js'
import { advance, close, db, fighter, fire, spell } from '../qa/fight-fixture.js'

const disable = (caster, target, time, kind = 'stun') =>
  applyControl(caster, target, { rank: 1, control: { kind, duration: [1] } }, time)

test('1.19 buffering follows the named skills, including Phase and the correct Eden forms', () => {
  const casts = []
  for (const hero of Object.keys(db.combat)) {
    for (const melee of hero === 'eden' ? [false, true] : [false]) {
      const a = { p: { hero }, melee }
      for (const slot of Object.keys(db.combat[hero])) if (ccBuffered(a, slot)) casts.push([hero, slot])
    }
  }
  assert.equal(casts.length, 72)
  assert.equal(new Set(casts.map(([hero]) => hero)).size, 41)
  assert.deepEqual(
    casts.filter(([hero]) => hero === 'phase'),
    [['phase', 'primary']],
  )
  for (const melee of [true, false]) {
    const eden = { p: { hero: 'eden' }, melee }
    assert.equal(ccBuffered(eden, 'primary'), !melee)
    assert.equal(ccBuffered(eden, 'alternative'), melee)
  }
})

test('Forward Crunch completes through CC during windup without cleansing the caster', () => {
  const a = fighter(0, 0, 'crunch')
  const b = fighter(5, 850, 'murdock')
  fire(a, b, 'alternative', 0)
  advance(a, 0, 0.125)
  close(a.x, 0)
  disable(b, a, 0.125)
  assert.ok(a.ccUntil > 1)
  advance(a, 0.125, 0.25)
  close(a.x, 850)
  assert.ok(a.ccUntil > 1 && b.ccUntil > 0.25 && a.damage > 0)
})

test('stun, silence and mesmerize stop Black Hole even with a same-tick cleanse', () => {
  for (const [hero, slot] of [
    ['argus', 'primary'],
    ['riktor', 'primary'],
    ['adele', 'primary'],
  ]) {
    const a = fighter(0, 0, 'gideon')
    const b = fighter(5, 300, hero)
    fire(a, b, 'ultimate', 0)
    advance(a, 0, 0.25)
    const dealt = a.damage
    assert.ok(dealt > 0)
    fire(b, a, slot, 0.25)
    close(a.channelUntil, 0.25)
    cleanse(a, 0.25)
    advance(a, 0.25, 4)
    close(a.damage, dealt)
    assert.ok(b.interactions.has('Interrupted an enemy channel'))
  }
})

test('roots, immunity, active Reprisal and spell wards preserve a channel. Late stuns cannot cancel released ticks', () => {
  for (const guard of ['root', 'immune', 'reprisal', 'ward', 'released']) {
    const a = fighter(0, 0, 'gideon', { items: guard === 'ward' ? ['mesmer'] : [] })
    const b = fighter(5, 300, 'argus')
    fire(a, b, 'ultimate', 0)
    const time = guard === 'released' ? 2.875 : 0.25
    advance(a, 0, time)
    const dealt = a.damage
    if (guard === 'immune') a.immuneUntil = 1
    if (guard === 'reprisal') {
      a.reprisal = { until: 1, amount: 2000 }
      a.shields.push(a.reprisal)
    }
    if (guard === 'root') disable(b, a, time, 'root')
    else fire(b, a, 'primary', time)
    advance(a, time, 3.5)
    assert.ok(a.damage > dealt, guard)
    assert.ok(!a.interactions.has('Channel interrupted'), guard)
  }
})

test('Envy and very short control stop outstanding windups before their next tick', () => {
  for (const hero of ['murdock', 'grim-exe', 'eden', 'kwang', 'howitzer', 'yurei', 'renna']) {
    const a = fighter(0, 0, hero)
    const b = fighter(5, 200, 'murdock')
    if (hero === 'eden') a.heat = 300
    fire(a, b, 'ultimate', 0)
    assert.ok(a.channel, hero)
    if (hero === 'yurei') {
      b.envyUntil = 1
      itemCrit(b, a, 0.05, false)
    } else applyControl(b, a, { stun: 0.01 }, 0.05)
    close(a.channelUntil, 0.05)
    advance(a, 0, 4)
    close(a.damage, 0)
  }
})

test('a spell cast before a stopped channel keeps its own projectile and cooldown', () => {
  const a = fighter(0, 0, 'howitzer')
  const b = fighter(5, 1400, 'murdock')
  fire(a, b, 'primary', 0)
  advance(a, 0, 0.625)
  assert.ok(a.rocket)
  fire(a, b, 'ultimate', 0.75)
  const cd = a.cd.ultimate
  disable(b, a, 0.875, 'silence')
  advance(a, 0.875, 1)
  assert.ok(a.damage > 0)
  const dealt = a.damage
  advance(a, 1, 5)
  close(a.damage, dealt)
  close(a.cd.ultimate, cd)
})

test('Kingslayer and Ursine Burst stop at the first hero and stay damageable through their protected cast', () => {
  for (const hero of ['bayle', 'boris']) {
    const a = fighter(0, 0, hero)
    const far = fighter(5, 850, 'murdock')
    const front = fighter(6, 250, 'steel')
    fire(a, far, 'ultimate', 0, [a], [far, front])
    disable(far, a, 0.125, 'silence')
    disable(far, a, 0.25)
    advance(a, 0, 0.25)
    close(a.x, 250)
    assert.ok(front.ccUntil > 0.25)
    disable(far, a, 0.375, 'mesmerize')
    basic(far, a, 0.5, () => 1)
    assert.ok(a.hp < a.max)
    close(a.ccUntil, 0)
    close(a.silenceUntil, 0)
    advance(a, 0.25, 1.5)
    assert.ok(front.hp < front.max)
    close(far.hp, far.max)
    disable(far, a, 1.5)
    assert.ok(a.ccUntil > 1.5)
  }
})

test('Bayle’s ordinary Cursed Edge can still be interrupted between slashes', () => {
  const a = fighter(0, 0, 'bayle')
  const b = fighter(5, 250, 'murdock')
  fire(a, b, 'primary', 0)
  advance(a, 0, 0.375)
  const dealt = a.damage
  assert.ok(dealt > 0)
  disable(b, a, 0.375)
  advance(a, 0.375, 1.5)
  close(a.damage, dealt)
  close(b.ccUntil, 0)
})

test('Muriel buffers charged Serenity but can lose Reversal before takeoff without losing the shield', () => {
  const a = fighter(0, 0, 'muriel')
  const ally = fighter(1, 2500, 'steel')
  const b = fighter(5, 900, 'murdock')
  fire(a, b, 'alternative', 0)
  disable(b, a, 0.5, 'silence')
  advance(a, 0, 1.125)
  assert.ok(a.silenceUntil > 1.125 && b.ccUntil > 1.125)
  fire(a, b, 'ultimate', 2, [a, ally])
  disable(b, a, 2.5, 'mesmerize')
  advance(a, 2, 4)
  close(a.x, 0)
  assert.ok(ally.shields[0].amount > 0)
  assert.ok(!a.flightUntil)
})

test('Muriel can take off to shield an ally with the closest enemy outside her spell range', () => {
  const a = fighter(0, 0, 'muriel')
  const ally = fighter(1, 0, 'steel', { hp: 50 })
  const b = fighter(5, 0, 'murdock')
  a.spells = [spell(a, 'ultimate')]
  b.spells = ally.spells = []
  for (const actor of [a, ally, b]) actor.stats.movementSpeed = 0
  const profiles = [a, ally]
  profiles[5] = b
  const side = { aim: 100, blink: 'off' }
  const settings = { ...fightSettings({ sides: [side, side] }), seconds: 2 }
  // Seed 13 starts the only enemy 1,484 units from Muriel.
  const { fighters } = skirmish(profiles, settings, 13, {
    seats: [0, 1, 5],
    plans: { 0: { style: 'protect' } },
  })
  assert.ok(fighters[0].interactions.includes('Reversal of Fortune · out of reach'))
  assert.ok(fighters[0].interactions.includes('Reversal of Fortune · arrival'))
})

test('Reversal leaves the reach of a sniper and an incoming hook until Muriel lands', () => {
  const a = fighter(0, 0, 'muriel')
  const ally = fighter(1, 2500, 'steel')
  const b = fighter(5, 1400, 'murdock')
  const hook = fighter(6, 1700, 'riktor')
  fire(a, b, 'ultimate', 0, [a, ally])
  fire(b, a, 'ultimate', 0)
  fire(hook, a, 'alternative', 0.375)
  advance(a, 0, 0.625)
  assert.ok(a.flightUntil > 1)
  advance(b, 0, 0.75)
  advance(hook, 0.375, 1)
  basic(b, a, 1, () => 1)
  disable(b, a, 1)
  close(a.ccUntil, 0)
  close(a.hp, a.max)
  close(a.x, 0)
  // Damage already attached to Muriel does not need to reach her again.
  a.burns.push({ owner: b, dps: 80, kind: 'true', until: 0.75 })
  advance(a, 0.625, 1.625)
  close(a.hp, a.max - 10)
  close(a.x, 2500)
  const sniper = fighter(8, 1500, 'murdock')
  fire(sniper, a, 'ultimate', 1.625)
  advance(sniper, 1.625, 2.375)
  assert.ok(a.hp < a.max - 10)
})

test('Drongo chooses Gag Grenade against an interruptible channel and keeps his normal opener against protected casts', () => {
  for (const [hero, seed] of [
    ['gideon', 12],
    ['skylar', 11],
    ['bayle', 12],
    ['kaelen', 13],
  ]) {
    const a = fighter(0, 0, 'drongo')
    const b = fighter(5, 0, hero)
    b.spells = [spell(b, hero === 'kaelen' ? 'primary' : 'ultimate')]
    a.stats.movementSpeed = b.stats.movementSpeed = 0
    const profiles = [a]
    profiles[5] = b
    const side = { aim: 100, blink: 'off' }
    const settings = { ...fightSettings({ sides: [side, side] }), seconds: 0.75 }
    const {
      fighters: [actor, target],
    } = skirmish(profiles, settings, seed, { seats: [0, 5], plans: {} })
    assert.ok(target.openingCasts[0].time < actor.openingCasts[0].time)
    assert.equal(actor.openingCasts[0].slot, hero === 'gideon' ? 'primary' : 'secondary')
    assert.equal(target.interactions.includes('Channel interrupted'), hero === 'gideon')
  }
})
