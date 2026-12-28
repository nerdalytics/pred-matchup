import test from 'node:test'
import { candidateRotation } from '../rotation-estimate.js'
import assert from 'node:assert/strict'
import { attackInterval } from '../combat-effects.js'
import { basicHit, profileFor } from '../fight-profile.js'
import { itemGoal } from '../item-goals.js'
import { newMatch, player } from '../match.js'
import { close, db, fighter } from '../qa/fight-fixture.js'

const untrained = { primary: 0, alternative: 0, secondary: 0, ultimate: 0 }
function estimate(hero, options = {}) {
  const match = newMatch()
  const p = { ...player(hero), level: 18, ranks: untrained, ...options }
  match.players[0] = p
  return itemGoal(db, match, 0, 'burst').value(p)
}

test('Pulsefire Rounds adds three reduced magical hits per burst, outside crit damage', () => {
  const items = ['codex', 'greatsword', 'imperator']
  const a = fighter(0, 0, 'lt-belica', { items })
  const magic = 0.1 * 12 + 0.12 * (a.stats.physicalPower - a.base.physicalPower)
  const extra = estimate('lt-belica', { items, augment: 'pulsefire-rounds' }) - estimate('lt-belica', { items })
  close(extra, 3 * a.stats.attackRate * 3 * 0.36 * magic)
})

test('a short Zinx rotation includes partial burns and both Bad Medicine impacts', () => {
  const a = fighter(0, 0, 'zinx')
  const perShot = basicHit(a, {}) + 42.6 / 2
  close(estimate('zinx'), 3 * a.stats.attackRate * perShot)
  const ranks = { ...untrained, secondary: 5 }
  close(estimate('zinx', { ranks }), 125 + 175 + (3 - 0.4) * a.stats.attackRate * perShot)
})

// Isolate the attack while keeping the real level, stance, items and augments.
// Candidate builds use a one-second window or a four-second trade weighted by durability.
function attacks(hero, options = {}, target = {}, trade = false) {
  const p = { ...player(hero), level: 18, ...options }
  const subset = { ...db, scaling: { [hero]: { basic: db.scaling[hero].basic } } }
  const a = profileFor(db, p)
  const { health, physicalArmor, magicalArmor } = a.stats
  const attackRate = 1 / attackInterval({ ...a, buff: {} }, 0)
  const factor = trade ? (4 * health) / (50 / (100 + physicalArmor) + 50 / (100 + magicalArmor)) : 1
  const opponent = { physicalArmor: 0, magicalArmor: 0, ...target }
  return candidateRotation(subset, p, [opponent], trade) / (factor * attackRate)
}

test('build challengers weight a full attack cycle instead of selecting the largest individual hit', () => {
  for (const [hero, options, length] of [
    ['lt-belica', {}, 1],
    ['twinblast', {}, 1],
    ['steel', {}, 2],
    ['legion', { augment: 'heavy-caliber' }, 1],
    ['eden', { conditions: { melee: 0 } }, 1],
    ['eden', { conditions: { melee: 1 } }, 5],
  ]) {
    const a = fighter(0, 0, hero, options)
    let sum = 0
    for (a.shots = 1; a.shots <= length; a.shots++) sum += basicHit(a, {})
    close(attacks(hero, options), sum / length)
  }
})

test('short and long estimates give Zinx only the burn that fits inside the window', () => {
  const first = attacks('zinx')
  close(first, 103.8 + 42.6 / 6)
  close(attacks('zinx', {}, {}, true), 103.8 + 42.6 * 0.625)
  const spells = { ...db, scaling: { zinx: { secondary: db.scaling.zinx.secondary } } }
  const p = { ...player('zinx'), level: 18 }
  close(candidateRotation(spells, p, [{ magicalArmor: 100 }], false), (125 + 175) / 2)
})

test('a candidate keeps extra magic outside the crit base and checks the right armor', () => {
  for (const [hero, options, bonus] of [
    ['serath', {}, 11.11],
    ['aurora', { items: ['codex'] }, 3],
    ['lt-belica', { items: ['codex'], augment: 'pulsefire-rounds' }, 3 * 0.36 * 1.2],
  ]) {
    const a = fighter(0, 0, hero, options)
    a.shots = 1
    close(attacks(hero, options, { magicalArmor: 100 }), basicHit(a, {}) + bonus / 2)
  }
  const crit = { items: ['imperator'] }
  const a = fighter(0, 0, 'serath', crit)
  const power = a.stats.physicalPower
  close(attacks('serath', crit), basicHit(a, {}) * (1 + 0.8 * a.stats.critChance / 100) + 0.1 * power)
})

test('a candidate needs a damaging cast before a tome or bolt can land', () => {
  for (const [hero, augment] of [['kwang', 'slayer-of-the-heavens'], ['faith', 'libellus']]) {
    const p = { ...player(hero), level: 18, augment }
    const a = fighter(0, 0, hero, p)
    const target = { magicalArmor: 0, physicalArmor: 0 }
    const kit = { basic: db.scaling[hero].basic, passive: db.scaling[hero].passive }
    const subset = { ...db, scaling: { [hero]: kit } }
    const noCast = candidateRotation(subset, p, [target], false)
    close(noCast, basicHit(a, {}) * a.stats.attackRate)
    kit.primary = [{ kind: 'true', base: 50, terms: {}, label: 'Test strike' }]
    const bonus = hero === 'faith' ? 76 : a.passive.value
    close(candidateRotation(subset, p, [target], false) - noCast, 50 + bonus)
  }
})

test('Acacia carries the same separate true damage into both build estimates', () => {
  const options = { items: ['imperator'] }
  const a = fighter(0, 0, 'adele', options)
  const physical = basicHit(a, {}) * (1 + 0.8 * a.stats.critChance / 100)
  const extra = 22 + 0.3 * (a.stats.physicalPower - a.base.physicalPower)
  close(attacks('adele', options, { physicalArmor: 100 }), physical / 2 + extra)
  close(estimate('adele', options), (physical + extra) * a.stats.attackRate * 3)
})

test('all hero and augment combinations return usable scores against armor in both search windows', () => {
  const targets = [{ physicalArmor: 90, magicalArmor: 45 }]
  for (const [hero, entries] of Object.entries(db.augments)) {
    for (const { id } of [{ id: '' }, ...entries]) {
      const match = newMatch()
      const p = { ...player(hero), level: 18, augment: id, items: ['ashbringer', 'imperator'] }
      if (hero === 'eden') p.conditions.melee = 1
      match.players[0] = p
      for (const trade of [false, true]) {
        const candidate = candidateRotation(db, p, targets, trade)
        const quick = itemGoal(db, match, 0, trade ? 'overpower' : 'burst').value(p)
        for (const value of [candidate, quick])
          assert.ok(Number.isFinite(value) && value > 0, `${hero} ${id} trade=${trade}: ${value}`)
      }
    }
  }
})

test('Acacia counts for basic lifesteal once, including its noncritical true portion', () => {
  const match = newMatch()
  const p = { ...player('adele'), level: 18, hp: 50, ranks: untrained, items: ['crimson-edge'] }
  match.players[0] = p
  const { stats } = profileFor(db, p)
  const expected = stats.healthRegen + (105.3 + 26.5) * 0.05 * stats.attackRate
  close(itemGoal(db, match, 0, 'sustain').value(p), expected)
})

test('Terminal Treatment at low target health amplifies only the burn in each window', () => {
  const options = { augment: 'terminal-treatment', targetHp: 20 }
  const burn = 42.6 * 1.2
  close(estimate('zinx', options), (103.8 + burn / 2) * 3 * 0.88)
  close(attacks('zinx', options), 103.8 + burn / 6)
  close(attacks('zinx', options, {}, true), 103.8 + burn * 0.625)
})
