import assert from 'node:assert/strict'
import test from 'node:test'
import { trackControl } from '../cc.js'
import { attackInterval, basic, cast } from '../combat-effects.js'
import { prepareEden } from '../eden.js'
import { skirmish } from '../fight.js'
import { basicHit } from '../fight-profile.js'
import { loadout } from '../loadout-view.js'
import { fightSettings, newMatch, player } from '../match.js'
import { gap } from '../position.js'
import { advance, close, db, fighter, fire, spell } from '../qa/fight-fixture.js'
import { decodeMatch, encodeMatch } from '../share.js'

const eden = (options = {}) => fighter(0, 0, 'eden', options)
const opponent = () => fighter(5, 875, 'murdock')
const intent = (a, b, t) => prepareEden(a, b, t, gap(a, b))
function switchForm(a, b, t) {
  const skill = intent(a, b, t)
  assert.equal(skill?.slot, 'secondary')
  cast(a, b, skill, t, () => 0, 1, [a], 0, [b])
}

test('Both stance selectors distinguish Auto from a deliberate lock and survive sharing', async () => {
  for (const [hero, key, labels] of [
    ['eden', 'melee', ['Ranged', 'Melee']],
    ['wukong', 'spirit', ['Body', 'Spirit']],
  ]) {
    for (const choice of [undefined, 0, 1]) {
      const m = newMatch()
      const p = player(hero)
      m.players[0] = p
      if (choice != null) p.conditions[key] = choice
      const copy = await decodeMatch(db, await encodeMatch(m))
      const q = copy.players[0]
      assert.deepEqual(q.conditions, p.conditions)
      const html = loadout(db, q, 0)
      assert.match(html, new RegExp(`data-stance data-condition="${key}"`))
      assert.match(html, new RegExp(`aria-description="${labels[choice] ?? 'Auto'}"`))
    }
  }
  assert.doesNotMatch(loadout(db, player('murdock'), 0), /data-stance/)
})

test('Automatic Zero Shift requires a learned skill and cannot override either manual form', () => {
  const b = opponent()
  for (const options of [
    { level: 1, role: 'Carry' },
    { level: 18, ranks: { secondary: 0 } },
    { conditions: { melee: 0 } },
    { conditions: { melee: 1 } },
  ]) {
    const a = eden(options)
    a.cd = { primary: 20, alternative: 20 }
    assert.equal(intent(a, b, 0), null)
    assert.equal(a.melee, !!options.conditions?.melee)
  }
  const a = eden({ level: 6, ranks: { secondary: 1 } })
  assert.equal(intent(a, b, 0), null)
  a.cd.primary = 10
  assert.equal(intent(a, b, 0), null)
  a.cd.alternative = 10
  assert.ok(intent(a, b, 0))
})

test('Zero Shift is an action. It preserves Heat and both sets of cooldowns while changing stats, reach, and attack cadence', () => {
  const a = eden()
  const b = opponent()
  const original = a.p
  a.heat = 120
  a.shots = 4
  a.cd = { primary: 5, alternative: 20 }
  close(spell(a, 'primary').cooldown, 5)
  close(spell(a, 'alternative').cooldown, 20)
  close(attackInterval(a, 0), 0.125)
  const power = a.stats.physicalPower
  switchForm(a, b, 1)
  assert.equal(a.casts, 1)
  close(a.heat, 120)
  close(a.cd.secondary, 1.3)
  close(a.cd.primary, 0)
  close(a.cd.alternative, 0)
  close(a.range, 375)
  close(a.stats.physicalPower, power - 33)
  close(a.stats.movementSpeed, 695)
  close(spell(a, 'primary').cooldown, 8)
  close(spell(a, 'alternative').cooldown, 14)
  close(attackInterval(a, 1), 1)
  a.shots++
  close(basicHit(a, b), 0.35 * a.stats.physicalPower)
  a.shots += 4
  close(basicHit(a, b), a.stats.physicalPower)
  assert.equal(intent(a, b, 1.25), null)
  a.cd.primary = 11
  a.cd.alternative = 17
  switchForm(a, b, 4)
  assert.equal(a.p, original)
  close(a.cd.primary, 5)
  close(a.cd.alternative, 20)
  close(a.range, 1350)
  close(a.stats.physicalPower, power)
  assert.equal(intent(a, b, 4.75), null)
  b.x = 300
  a.cd.primary = 18
  switchForm(a, b, 12)
  close(a.cd.primary, 11)
  close(a.cd.alternative, 17)
  close(a.heat, 120)
})

test('Ability haste is applied once and a cooldown pause reaches active and parked skills', () => {
  const a = eden({ items: ['ashbringer'] })
  const b = opponent()
  close(a.stats.abilityHaste, 10)
  close(spell(a, 'primary').cooldown, 5 / 1.1)
  fire(a, b, 'primary', 0)
  a.cd.alternative = 20
  switchForm(a, b, 0.75)
  close(a.cd.secondary, 0.75 + 0.3 / 1.1)
  close(spell(a, 'primary').cooldown, 8 / 1.1)
  a.haltedUntil = 0.875
  trackControl(a, 0.75, 0.125)
  close(a.cd.secondary, 0.875 + 0.3 / 1.1)
  close(a.cd.primary, 0)
  b.x = 1500
  switchForm(a, b, 1.5)
  close(a.cd.primary, 5 / 1.1 + 0.125)
  close(a.cd.alternative, 20.125)
})

test('Ashbringer follows the active stance while the parked timer keeps its own deadline', () => {
  const a = eden({ items: ['ashbringer'] })
  const b = opponent()
  a.cd = { primary: 12, alternative: 18, ultimate: 30 }
  switchForm(a, b, 1)
  a.cd.primary = 12
  a.cd.alternative = 18
  b.x = 200
  basic(a, b, 2, () => 0, [b])
  close(a.itemRefunds.primary, 10 * 0.12 * 0.32)
  close(a.itemRefunds.alternative, 16 * 0.12 * 0.32)
  close(a.cd.primary, 12 - a.itemRefunds.primary)
  switchForm(a, b, 3)
  close(a.cd.primary, 12)
  close(a.cd.alternative, 18)
  close(a.edenRest.primary, 12 - a.itemRefunds.primary)
  close(a.edenRest.alternative, 18 - a.itemRefunds.alternative)
  close(a.cd.ultimate, 30)
})

test('Echo only refreshes current form skills and never creates a second free ultimate', () => {
  const a = eden({ augment: 'limit-break-echo' })
  const b = opponent()
  a.cd = { primary: 5, alternative: 20 }
  switchForm(a, b, 0)
  a.cd.primary = 8
  a.cd.alternative = 14
  a.heat = 300
  fire(a, b, 'ultimate', 1)
  close(a.heat, 0)
  close(a.cd.primary, 1)
  close(a.cd.alternative, 1)
  assert.equal(a.resets, 1)
  b.x = 1500
  switchForm(a, b, 3.5)
  close(a.cd.primary, 5)
  close(a.cd.alternative, 20)
  const before = a.casts
  fire(a, b, 'ultimate', 4.5)
  assert.equal(a.casts, before)
})

test('Control, unready spells and distance prevent an invalid dive', () => {
  const a = eden()
  const b = opponent()
  a.cd = { primary: 5, alternative: 20 }
  for (const field of ['ccUntil', 'silenceUntil', 'castReady', 'channelUntil', 'rootUntil']) {
    a[field] = 2
    assert.equal(intent(a, b, 1), null)
    a[field] = 0
  }
  b.hoverUntil = 2
  assert.equal(intent(a, b, 1), null)
  b.hoverUntil = 0
  b.x = 1301
  assert.equal(intent(a, b, 1), null)
  b.x = 1300
  a.heat = 300
  assert.equal(intent(a, b, 1), null)
  a.heat = 100
  a.hp = 0.25 * a.max
  assert.equal(intent(a, b, 1), null)
  a.hp = a.max
  switchForm(a, b, 1)
  assert.equal(intent(a, b, 2), null)
  fire(a, b, 'alternative', 2)
  close(gap(a, b), 0)
  close(b.slow, 0.4)
  close(b.slowUntil, 3)
  fire(a, b, 'primary', 2.75)
  close(b.slow, 0.5)
  close(b.slowUntil, 4)
  close(a.heat, 100 + (20 + 5 * 6) * 1.65)
  a.heat = 300
  assert.equal(intent(a, b, 3.5), null)
  fire(a, b, 'ultimate', 3.5)
  advance(a, 3.5, 3.75)
  close(a.heat, 0)
  close(b.slow, 0.15)
})

test('An automatic fight uses one action per cast and leaves both source profiles unchanged across trials', () => {
  const a = eden()
  const b = fighter(5, 0, 'steel')
  b.spells = []
  b.stats.health = 12000
  b.stats.physicalArmor = 300
  const side = { aim: 100, blink: 'off' }
  const settings = { ...fightSettings({ sides: [side, side] }), seconds: 10 }
  const profiles = [a]
  profiles[5] = b
  const before = structuredClone(a)
  const run = () => skirmish(profiles, settings, 1, { seats: [0, 5], plans: {} }).fighters[0]
  const first = run()
  assert.deepEqual(first, run())
  assert.deepEqual(a, before)
  assert.deepEqual(
    first.openingCasts.map((e) => e.slot),
    ['primary', 'alternative', 'secondary', 'primary'],
  )
  for (let i = 1; i < 4; i++) assert.ok(first.openingCasts[i].time - first.openingCasts[i - 1].time >= 0.75)
  assert.ok(first.interactions.includes('Zero Shift to melee'))
  assert.ok(first.interactions.includes('Zero Shift to ranged'))
})
