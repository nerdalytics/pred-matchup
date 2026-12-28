import assert from 'node:assert/strict'
import test from 'node:test'
import { interactions } from '../build-combinations.js'
import { basic, upkeep } from '../combat-effects.js'
import { gearMeans, skirmish } from '../fight.js'
import { gearReport } from '../gear-view.js'
import { itemImpact } from '../item-impact.js'
import { fightSettings, player } from '../match.js'
import { close, db, fighter, fire } from '../qa/fight-fixture.js'

test('Natural Infusion changes the next wait and a basic hit refunds a fraction of that wait', () => {
  const a = fighter(0, 0, 'the-fey', { items: ['ashbringer'], augment: 'natural-infusion' })
  const b = fighter(5, 400, 'steel')
  fire(a, b, 'secondary', 0)
  close(a.cd.secondary, 300 / 110)
  fire(a, b, 'secondary', 3)
  close(a.cd.secondary, 3 + 300 / 120)
  assert.equal(a.infusionStacks, 2)
  basic(a, b, 3.5, () => 0, [b])
  close(a.cd.secondary, 3.5 + 2 * 0.88)
  close(a.itemRefunds.secondary, 2 * 0.12)
  a.tearBuffUntil = 5
  upkeep(a, 3.625, 0.125)
  close(a.cd.secondary, 3.5 + 2 * 0.88 - (0.125 * 15) / 120)
})

test('the quick planner values crit chance more with Precision and respects the cap', () => {
  const p = { ...player('kira'), level: 18 }
  const score = (items, id) =>
    itemImpact(db, { ...p, items: [...items, ''] }, () => ({ count: 0 })).impact(db.items.get(id)).score
  const other = ['equinox', 'lightning-hawk', 'ashbringer', 'solaris']
  const withPrecision = score(['imperator'], 'vanquisher')
  const without = score(['lightning-hawk'], 'vanquisher')
  assert.ok(withPrecision > without)
  assert.ok(score(other, 'imperator') > score([], 'imperator'))
  assert.ok(score([...other, 'imperator'], 'vanquisher') < withPrecision)
})

test('plan explanations derive the expected Precision bonus and refund from the equipped set', () => {
  const p = { ...player('kira'), items: ['ashbringer', 'solaris', 'imperator', '', '', ''] }
  const reasons = interactions(db, p).join(' ')
  assert.match(reasons, /150% to 180%.*60%.*18%/)
  assert.match(reasons, /8%.*12%.*10.4%/)
  assert.match(reasons, /Mercy.*Solaris/)
  p.items[2] = ''
  assert.doesNotMatch(interactions(db, p).join(' '), /Imperator/)
  assert.match(interactions(db, p).join(' '), /9.6%/)
})

test('average time saved uses every trial and counts casts even if an item never triggered', () => {
  const trials = [
    {
      eligible: true,
      hits: 3,
      crits: 2,
      bonus: 90,
      refunds: { alternative: 1.6 },
      casts: { alternative: 2 },
    },
    { eligible: true, hits: 0, crits: 0, bonus: 0, refunds: {}, casts: { alternative: 1 } },
  ]
  assert.equal(gearMeans([]), undefined)
  assert.equal(gearMeans([trials[1]]), undefined)
  const mean = gearMeans(trials)
  assert.deepEqual(mean, {
    hits: 1.5,
    crits: 1,
    bonus: 45,
    refunds: { alternative: 0.8 },
    casts: { alternative: 1.5 },
  })
  const report = gearReport(db, 'kira', mean, true)
  assert.match(report, /5v5.*Crits & cooldowns.*Imperator.*\+45.*Mercy.*0.8s · 1.5 casts/s)
  for (const entry of [db.abilities.kira.basic, db.items.get('imperator'), db.abilities.kira.alternative])
    assert.ok(report.includes(`src="${entry.image}"`), entry.name)
  const duel = gearReport(db, 'kira', mean)
  assert.doesNotMatch(duel, /5v5/)
  assert.match(duel, /<p class="tip">Seconds removed/)
  assert.match(duel, /<p class="tip">Imperator/)
  assert.equal(gearReport(db, '', mean, true), '')
})

test('build search records the same hits, casts and timers as the selected fight on either side', () => {
  const a = fighter(0, 0, 'kira', { items: ['ashbringer', 'solaris', 'imperator'] })
  const b = fighter(5, 400, 'steel')
  const side = { aim: 100, blink: 'off' }
  const settings = fightSettings({ seconds: 10, sides: [side, side] })
  const profiles = [a]
  profiles[5] = b
  for (const reverse of [false, true]) {
    const selected = skirmish(profiles, settings, 1, { seats: [0, 5], plans: {} }, { reverse })
    for (const seat of [0, 1]) {
      const duel = seat ? [b, a] : [a, b]
      const { gear } = skirmish(duel, settings, 1, undefined, {
        reverse: seat ? !reverse : reverse,
        track: seat,
      })
      assert.ok(gear.hits > 0)
      assert.ok(gear.refunds.alternative > 0)
      assert.equal(gear.refunds.ultimate, undefined)
      assert.deepEqual(gear, selected.fighters[0].gear)
    }
  }
})
