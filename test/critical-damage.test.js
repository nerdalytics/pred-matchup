import assert from 'node:assert/strict'
import test from 'node:test'
import { basic } from '../combat-effects.js'
import { abilityCritEffect, basicCritRate, critChance, critMultiplier, expectedCrit } from '../critical.js'
import { basicHit } from '../fight-profile.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'
import { format } from '../stats-view.js'

const target = (items = [], index = 5) => {
  const b = fighter(index, 100, 'murdock', { items })
  b.stats.physicalArmor = 0
  b.hp = b.max = 12000
  return b
}

test('Precision stacks with other crit items, with separate chance and damage in the preview', () => {
  const solo = fighter(0, 0, 'murdock', { items: ['imperator'] })
  const pair = fighter(0, 0, 'murdock', { items: ['imperator', 'ashbringer'] })
  const regular = fighter(0, 0, 'murdock', { items: ['solaris', 'ashbringer'] })
  assert.equal(regular.stats.critDamage, 150)
  assert.equal(pair.base.critDamage, 150)
  assert.equal(format('critDamage', pair.stats.critDamage), '180%')
  close(expectedCrit(solo.p, critChance(solo)), 1.16)
  close(expectedCrit(pair.p, critChance(pair)), 1.32)
  close(expectedCrit(regular.p, critChance(regular)), 1.2)
  const b = target()
  const raw = basicHit(pair, b)
  basic(pair, b, 0, () => 0.39)
  basic(pair, b, 1, () => 0.4)
  close(pair.damage, raw * 2.8)
  close(pair.imperatorBonus, raw * 0.3)
  assert.equal(pair.combatCritHits, 1)
  assert.equal(pair.combatCritAttempts, 2)
})

test('Rolls cap at 100% without discarding excess crit used by other formulas', () => {
  const items = ['imperator', 'ashbringer', 'solaris', 'terminus', 'demolisher', 'plasma-blade']
  const a = fighter(0, 0, 'revenant', { items })
  assert.equal(a.stats.critChance, 120)
  assert.equal(critChance(a), 1)
  close(expectedCrit(a.p, 1.2), 1.8)
  close(basicCritRate(a.p, 1.2), 1)
  const q = fighter(0, 0, 'kallari', { items: ['onixian-quiver', 'plasma-blade'] })
  close(critChance(q), 0.5)
  basic(q, target(), 1, () => 0.8)
  close(critChance(q, 2), 0.55)
  close(critChance(q, 4), 0.5)
  const cursed = fighter(0, 0, 'murdock', {
    items: ['plasma-blade', 'imperator'],
    eternal: 'demiurge',
    minors: ['construct', 'cursed-corrupted'],
  })
  assert.equal(cursed.stats.critChance, 0)
  basic(cursed, target(), 1, () => 0)
  assert.equal(critChance(cursed, 2), 0)
  assert.equal(cursed.combatCritHits ?? 0, 0)
})

test('Hellfire Blast ignores bonus armor on the fourth round even if an earlier shot missed', () => {
  function damage(attempts, landed) {
    const a = fighter(0, 0, 'revenant', { augment: 'hellfire-blast' })
    const b = fighter(5, 100, 'murdock')
    b.stats.physicalArmor += 100
    a.attempts = attempts
    a.shots = landed
    basic(a, b, 0, () => 1)
    return a.damage
  }
  close(damage(4, 2), damage(4, 3))
  close(damage(5, 3), damage(5, 4))
  assert.ok(damage(4, 2) > damage(5, 3))
})

test('Revenant uses the chosen Hellfire rank and a guaranteed fourth round', () => {
  const a = fighter(0, 0, 'revenant', { items: ['imperator'], ranks: { alternative: 1 } })
  assert.equal(a.base.critDamage, 142)
  assert.equal(a.stats.critDamage, 172)
  close(basicCritRate(a.p, critChance(a)), 0.4)
  for (let n = 1; n <= 4; n++) basic(a, target(), n, () => 0.99)
  const raw = basicHit(a, target())
  close(a.damage, raw * 4.72)
  close(a.imperatorBonus, raw * 0.3)
  assert.equal(a.combatCritHits, 1)
  assert.equal(a.combatCritAttempts, 4)
})

test('Deflection, stasis and Hypercharge beam ticks cannot inflate Precision counters', () => {
  const a = fighter(0, 0, 'murdock', { items: ['imperator'] })
  const b = fighter(5, 100, 'greystone')
  basic(a, b, 0, () => 0)
  b.buff.stasis = true
  basic(a, b, 1, () => 0)
  assert.equal(a.combatCritAttempts ?? 0, 0)
  assert.equal(a.imperatorBonus ?? 0, 0)
  b.buff.stasis = false
  basic(a, b, 2, () => 0)
  assert.equal(a.combatCritHits, 1)
  assert.equal(a.combatCritAttempts, 1)
  const beam = fighter(0, 0, 'skylar', { items: ['imperator'] })
  fire(beam, b, 'alternative', 3)
  basic(beam, b, 3.2, () => 0)
  assert.equal(beam.combatCritAttempts ?? 0, 0)
  assert.equal(beam.imperatorBonus ?? 0, 0)
})

test('Mercy uses only 65% of the bonus, Solarblade shares its roll at full strength', () => {
  const a = fighter(0, 0, 'kira', { items: ['imperator', 'ashbringer', 'solaris'] })
  a.ravenAt = 10
  a.hp -= 500
  const b = target()
  fire(a, b, 'alternative', 1)
  const mercy = spell(a, 'alternative').rows[0].value
  const solar = (45 + 0.35 * 160) * 1.8 * (1 + 3 * 0.0075)
  close(a.damage, mercy * 1.52 + solar)
  close(a.healing, solar / 2)
  assert.equal(a.imperatorBonus ?? 0, 0)
  assert.equal(a.combatCritAttempts ?? 0, 0)
})

test('Critical skills use hero and augment rules, including reduced and multi-hit crits', () => {
  for (const [hero, augment, slot, expected] of [
    ['kallari', 'critical-override', 'alternative', 1.45],
    ['kallari', '', 'alternative', 1],
    ['kaelen', 'relentless-hunt', 'primary', 1.8],
    ['kaelen', '', 'primary', 1],
    ['twinblast', '', 'ultimate', 1.6],
    ['scarlett', '', 'alternative', 1.32],
  ]) {
    const damage = [0, 100].map((crit) => {
      const a = fighter(0, 0, hero, { items: ['imperator'], augment })
      close(critMultiplier(a.p, abilityCritEffect(a.p, slot)), expected)
      a.stats.critChance = crit
      a.stats.lifesteal = 25
      a.hp = 200
      const b = target()
      // Isolate Razorstorm from its separate Frostbite field, and stop before Death Mark.
      b.frostTick = 10
      fire(a, b, slot, 0)
      advance(a, 0, hero === 'kallari' ? 0.25 : 3.5)
      assert.ok(a.damage > 0, hero)
      if (hero === 'scarlett') close(a.healing, a.damage * 0.25)
      return a.damage
    })
    close(damage[1], damage[0] * expected)
  }
})

test('Only critical ability hits trigger Warden’s Faith and Demolisher bonus penetration', () => {
  for (const crit of [0, 100]) {
    const a = fighter(0, 0, 'kira', { items: ['imperator', 'demolisher'] })
    a.stats.critChance = crit
    a.ravenAt = 10
    const b = target(['wardens-faith'])
    b.base.physicalArmor = 50
    b.stats.physicalArmor = 150
    fire(a, b, 'alternative', 0)
    // 25% penetration always. 30% bonus armor penetration on critical abilities.
    const expected = spell(a, 'alternative').rows[0].value * (crit ? 1.52 * 0.8 : 1)
    close(a.damage, (expected * 100) / (100 + 0.75 * (crit ? 120 : 150)))
  }
})

test('Warden’s Faith checks each basic separately, including the first noncrit after a crit', () => {
  const a = fighter(0, 0, 'murdock', { items: ['imperator'] })
  const b = target(['wardens-faith'])
  const raw = basicHit(a, b)
  basic(a, b, 0, () => 0)
  close(a.damage, raw * 1.8 * 0.8)
  basic(a, b, 1, () => 0.99)
  close(a.damage, raw * 1.8 * 0.8 + raw)
})

test('Scattershot shares the critical roll without counting extra basic attacks', () => {
  const a = fighter(0, 0, 'murdock', { items: ['imperator', 'scattershot'] })
  const b = target()
  const c = target(['wardens-faith'], 6)
  basic(a, b, 0, () => 0, [b, c])
  close(c.max - c.hp, a.stats.physicalPower * 0.4 * 1.8 * 0.8)
  assert.equal(a.combatCritHits, 1)
  close(a.imperatorBonus, basicHit(a, b) * 0.3)
})
