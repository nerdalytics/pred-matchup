import assert from 'node:assert/strict'
import test from 'node:test'
import { basic } from '../combat-effects.js'
import { basicHit } from '../fight-profile.js'
import { close, fighter, fire } from '../qa/fight-fixture.js'

// Keep the physical hit unmitigated and halve only the magical component.
function checkBasic(a, magic) {
  const b = fighter(5, 100, 'murdock')
  b.stats.physicalArmor = 0
  b.stats.magicalArmor = 100
  for (const crit of [false, true]) {
    a.stats.critChance = crit ? 100 : 0
    const before = b.hp
    basic(a, b, a.shots, () => 0.5, [b])
    close(before - b.hp, basicHit(a, b) * (crit ? 1.5 : 1) + magic / 2)
  }
  assert.equal(a.shots, 2)
  assert.equal(a.combatCritHits, 1)
}

test('The Nephilim applies magic from total physical power even without Heresy', () => {
  const a = fighter(0, 0, 'serath', { items: ['greatsword'] })
  a.heroPower = 20
  checkBasic(a, 0.1 * (a.base.physicalPower + 30 + 20))
})

test('a finishing Nephilim on-hit refunds the displayed Fallen Grace share of remaining basic cooldowns', () => {
  const a = fighter(0, 0, 'serath')
  const b = fighter(5, 100, 'murdock')
  b.stats.physicalArmor = 0
  b.hp = basicHit(a, b) + 1
  a.cd = { primary: 11, alternative: 21, secondary: 0, ultimate: 31 }
  basic(a, b, 1, () => 0.5, [b])
  assert.equal(b.hp, 0)
  assert.equal(a.passive.value, 65)
  assert.deepEqual(a.cd, { primary: 4.5, alternative: 8, secondary: 0, ultimate: 31 })
})

test('magical armor mitigates Serath’s Chastise even with physical power scaling', () => {
  const a = fighter(0, 0, 'serath', { items: ['greatsword'] })
  const b = fighter(5, 100, 'murdock')
  b.stats.physicalArmor = 0
  b.stats.magicalArmor = 100
  fire(a, b, 'alternative', 1)
  close(a.damage, (190 + 0.5 * 30) / 2)
})

test('Pulsefire Rounds applies its two ratios at 36% per bullet of a full burst', () => {
  const items = ['greatsword', 'codex']
  checkBasic(fighter(0, 0, 'lt-belica', { items }), 0)
  const a = fighter(0, 0, 'lt-belica', { items, augment: 'pulsefire-rounds' })
  a.heroMagic = 8
  checkBasic(a, 3 * 0.36 * (0.1 * (12 + 8) + 0.12 * 30))
})

test('Shatter still grants one Frost Storm stack for a mixed damage attack', () => {
  const a = fighter(0, 0, 'aurora', { items: ['codex'] })
  checkBasic(a, 0.25 * 12)
  assert.equal(a.frost.hits, 2)
})

test('Shatter and The Nephilim have complete ratio-only on-hit formulas', () => {
  for (const hero of ['aurora', 'serath']) {
    const row = fighter(0, 0, hero).basics.find((r) => r.label === 'On-hit bonus')
    assert.equal(row.start, 0)
    assert.equal(row.partial, false)
  }
})
