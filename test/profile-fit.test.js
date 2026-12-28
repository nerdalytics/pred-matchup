import assert from 'node:assert/strict'
import test from 'node:test'
import { goalLabels } from '../item-goals.js'
import { player, roles } from '../match.js'
import { profileFits } from '../profile-fit.js'
import { db } from '../qa/fight-fixture.js'

const fits = (hero, role, augment) => profileFits(db, { ...player(hero), augment }, role)
const good = (grades) =>
  Object.keys(grades)
    .filter((id) => grades[id].fit === 'good')
    .sort()

test('Murdock can break tanks without being a frontline carry', () => {
  const grades = fits('murdock', 'Carry')
  assert.deepEqual(good(grades), ['overpower', 'tank'])
  assert.equal(grades.frontline.fit, 'poor')
  assert.match(grades.frontline.reason, /defensive scaling/)
  assert.equal(grades.support.fit, 'poor')
  assert.equal(grades.defend.fit, 'neutral')
  assert.equal(grades.burst.fit, 'neutral')
})

test('role changes can shift a damage dealer toward utility, without granting ally heals', () => {
  const argus = { ...player('argus'), role: 'Midlane' }
  assert.equal(profileFits(db, argus).burst.fit, 'good')
  const support = profileFits(db, argus, 'Support')
  assert.equal(support.utility.fit, 'good')
  assert.equal(support.burst.fit, 'neutral')
  assert.equal(support.support.fit, 'neutral')
  assert.equal(fits('adele', 'Offlane').utility.fit, 'neutral')
  assert.equal(fits('adele', 'Support').utility.fit, 'good')
  assert.equal(argus.role, 'Midlane')
})

test('ally protection differs from personal shields, healing and attack lifesteal', () => {
  assert.deepEqual(good(fits('faith', 'Support')), ['support', 'utility'])
  assert.equal(fits('muriel', 'Support').support.fit, 'good')
  assert.equal(fits('khaimera', 'Jungle').sustain.fit, 'good')
  assert.equal(fits('khaimera', 'Jungle').support.fit, 'poor')
  const restore = fits('grim-exe', 'Carry', 'system-restore')
  assert.equal(restore.sustain.fit, 'good')
  assert.equal(restore.support.fit, 'poor')
  assert.equal(fits('gideon', 'Midlane', 'abyssal-mantle').defend.fit, 'good')
  assert.equal(fits('gideon', 'Midlane', 'abyssal-mantle').support.fit, 'poor')
  assert.equal(fits('drongo', 'Carry', 'smog-therapy').support.fit, 'neutral')
  assert.equal(fits('drongo', 'Support', 'smog-therapy').support.fit, 'good')
})

test('the equipped augment can add an ally shield or shared mitigation', () => {
  for (const [id, augment, name] of [
    ['adele', 'court-of-roses', 'Court of Roses'],
    ['dekker', 'polarity-strike', 'Polarity Strike'],
  ]) {
    assert.equal(fits(id, 'Support').support.fit, 'neutral')
    const withAid = fits(id, 'Support', augment)
    assert.equal(withAid.support.fit, 'good')
    assert.ok(withAid.support.reason.includes(name))
  }
})

test('Tank checks useful owner scaling and Anti-tank checks enemy health separately', () => {
  assert.match(fits('terra', 'Offlane').frontline.reason, /armor/)
  assert.equal(fits('terra', 'Offlane').frontline.fit, 'good')
  assert.equal(fits('gideon', 'Midlane').tank.fit, 'poor')
  assert.equal(fits('gideon', 'Midlane', 'event-horizon').tank.fit, 'neutral')
  assert.equal(fits('kallari', 'Jungle').tank.fit, 'poor')
  // Same melee mage and shield. A tiny health term remains tiny even
  // with several alternative rows for the same ability.
  assert.equal(fits('kwang', 'Offlane').frontline.fit, 'good')
  const kwang = structuredClone(db.scaling.kwang)
  const shield = kwang.alternative.find((row) => row.kind === 'shield')
  shield.terms.bonusHealth = 1
  kwang.alternative.push(...Array(10).fill(shield))
  const changed = { ...db, scaling: { ...db.scaling, kwang } }
  assert.equal(profileFits(changed, player('kwang'), 'Offlane').frontline.fit, 'neutral')
})

test('purchases and saved levels cannot turn a prior profile into its own endorsement', () => {
  const p = {
    ...player('murdock'),
    role: 'Carry',
    level: 18,
    items: ['stonewall', 'xenia', 'raiment-of-renewal', 'overlord', 'fire-blossom', 'frostguard'],
    crest: 'sanctification',
  }
  const before = structuredClone(p)
  assert.deepEqual(profileFits(db, p), fits('murdock', 'Carry'))
  assert.deepEqual(p, before)
  assert.deepEqual(profileFits(db, player()), {})
  assert.deepEqual(profileFits({ ...db, combat: {} }, p), {})
})

test('all hero and role combinations have short reasons and at most two specialties', () => {
  for (const [id, hero] of db.heroes) {
    for (const lane of roles) {
      const grades = fits(id, lane)
      assert.deepEqual(Object.keys(grades).sort(), Object.keys(goalLabels).sort())
      const count = good(grades).length
      assert.ok(count <= 2, id)
      if (hero.roles.includes(lane)) assert.ok(count > 0, id)
      for (const { fit, reason } of Object.values(grades)) {
        assert.ok(['good', 'neutral', 'poor'].includes(fit))
        assert.ok(reason && reason.length <= 55, reason)
      }
    }
  }
})
